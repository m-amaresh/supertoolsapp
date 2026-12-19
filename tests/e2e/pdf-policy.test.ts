import type { Browser, Page } from "playwright-core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { launchBrowser } from "./browser";
import { makePdf } from "./make-pdf";
import { encryptPdf } from "./pdf-helpers";
import { type RunningServer, startProductionServer } from "./server";

/**
 * Policies the PDF tools promise, checked in a real browser rather than
 * through the argument builders that normally keep them true:
 *
 * - the shared transform worker refuses any argument list a builder would
 *   not produce, when messaged directly;
 * - every PDF-input tool refuses an encrypted file — with a user password, or
 *   with only an owner password, which pdf.js opens without asking — before
 *   any page is drawn or any output offered.
 */

const TIMEOUT = 60_000;

describe("pdf policy", () => {
  let server: RunningServer;
  let browser: Browser;
  let page: Page;

  beforeAll(async () => {
    server = await startProductionServer();
    browser = await launchBrowser();
    page = await browser.newPage({ viewport: { width: 1280, height: 1000 } });
  }, 120_000);

  afterAll(async () => {
    await browser?.close();
    await server?.stop();
  });

  /** A stamp update that adds nothing: valid, so only the flags can fail. */
  const EMPTY_UPDATE = JSON.stringify({ qpdf: [{ jsonversion: 2 }, {}] });

  interface Extra {
    /** JSON update text sent as the request's `update` buffer. */
    update?: string;
    /** Any other request field, sent as is. */
    fields?: Record<string, unknown>;
    /** Argument indexes to delete, leaving holes in the array. */
    holes?: number[];
  }

  /**
   * Message the worker directly. The reply's stage, exit code and output,
   * plus the first bytes of any file it returned: qpdf failing also answers
   * at the "run" stage, so a stage alone proves nothing ran.
   */
  async function askWorker(op: string, args: string[], extra: Extra = {}) {
    return page.evaluate(
      async ({ op, args, pdf, extra }) => {
        const worker = new Worker("/pdf/qpdf-transform-worker.js");
        const bytes = Uint8Array.from(atob(pdf), (c) => c.charCodeAt(0));
        // Holes have to be made here: JSON would turn them into nulls.
        const sent = [...args];
        for (const index of extra.holes ?? []) delete sent[index];
        const update =
          extra.update === undefined
            ? undefined
            : new TextEncoder().encode(extra.update).buffer;
        const request: Record<string, unknown> = {
          op,
          args: sent,
          bytes: bytes.buffer,
          ...(update ? { update } : {}),
          ...extra.fields,
        };
        const reply = await new Promise<{
          stage: string;
          exitCode: number;
          output: string;
          bytes: ArrayBuffer | null;
        }>((resolve) => {
          worker.onmessage = (event) => resolve(event.data);
          worker.postMessage(
            request,
            update ? [bytes.buffer, update] : [bytes.buffer],
          );
        });
        worker.terminate();
        const out = reply.bytes ? new Uint8Array(reply.bytes) : null;
        return {
          stage: reply.stage,
          exitCode: reply.exitCode,
          output: reply.output,
          size: out?.byteLength ?? 0,
          head: out
            ? String.fromCharCode(...out.subarray(0, Math.min(16, out.length)))
            : "",
        };
      },
      { op, args, pdf: makePdf("W", 1).toString("base64"), extra },
    );
  }

  type Reply = Awaited<ReturnType<typeof askWorker>>;

  /** The run really succeeded and returned a document (or the JSON asked for). */
  function expectRan(reply: Reply, kind: "pdf" | "json" = "pdf") {
    expect(reply.stage, reply.output).toBe("run");
    expect([0, 3], `qpdf exited ${reply.exitCode}: ${reply.output}`).toContain(
      reply.exitCode,
    );
    expect(reply.size, "no output returned").toBeGreaterThan(0);
    if (kind === "pdf") expect(reply.head).toMatch(/^%PDF-/);
    else expect(reply.head.trimStart()).toMatch(/^\{/);
  }

  /** Message the encrypt or split worker; only its startup verdict matters. */
  async function askOtherWorker(
    file: "qpdf-encrypt-worker.js" | "qpdf-split-worker.js",
    request: { args: unknown[]; mode?: string; holes?: number[] },
  ) {
    return page.evaluate(
      async ({ file, request, pdf }) => {
        const worker = new Worker(`/pdf/${file}`);
        const bytes = Uint8Array.from(atob(pdf), (c) => c.charCodeAt(0));
        const args = [...request.args];
        for (const index of request.holes ?? []) delete args[index];
        const reply = await new Promise<{ stage: string; output: string }>(
          (resolve) => {
            worker.onmessage = (event) => resolve(event.data);
            worker.postMessage(
              { bytes: bytes.buffer, args, mode: request.mode },
              [bytes.buffer],
            );
          },
        );
        worker.terminate();
        return { stage: reply.stage, output: reply.output };
      },
      { file, request, pdf: makePdf("W", 1).toString("base64") },
    );
  }

  describe("encrypt and split worker contracts", () => {
    const encryptArgs = [
      "--encrypt",
      "--user-password=u",
      "--owner-password=o",
      "--bits=256",
      "--print=full",
      "--modify=all",
      "--extract=y",
      "--",
      "in.pdf",
      "out.pdf",
    ];

    it(
      "the encrypt worker refuses incomplete or altered argument lists",
      async () => {
        await page.goto(`${server.baseUrl}/tools/pdf/encrypt`);
        const refused = async (args: unknown[], holes?: number[]) => {
          const reply = await askOtherWorker("qpdf-encrypt-worker.js", {
            args,
            holes,
          });
          expect(reply.output, JSON.stringify(args)).toBe(
            "Invalid encryption arguments",
          );
        };
        // Just the operation and the two paths, as in the review.
        await refused(["--encrypt", "in.pdf", "out.pdf"]);
        // Each required option missing in turn.
        for (let i = 1; i <= 6; i++) {
          await refused(encryptArgs.filter((_, index) => index !== i));
        }
        await refused(encryptArgs, [2]);
        await refused([
          ...encryptArgs.slice(0, 7),
          "--decrypt",
          ...encryptArgs.slice(7),
        ]);
        await refused(
          encryptArgs.map((a) => (a === "--bits=256" ? "--bits=40" : a)),
        );
        // --use-aes belongs to 128-bit only.
        await refused([
          ...encryptArgs.slice(0, 4),
          "--use-aes=y",
          ...encryptArgs.slice(4),
        ]);
        // A complete list from the builder still gets past the check.
        const ok = await askOtherWorker("qpdf-encrypt-worker.js", {
          args: encryptArgs,
        });
        expect(ok.output).not.toBe("Invalid encryption arguments");
      },
      TIMEOUT,
    );

    it(
      "the split worker refuses incomplete extract and chunk lists",
      async () => {
        await page.goto(`${server.baseUrl}/tools/pdf/split`);
        const verdict = (mode: string, args: unknown[], holes?: number[]) =>
          askOtherWorker("qpdf-split-worker.js", { mode, args, holes });
        for (const args of [
          ["in.pdf", "--pages", "out.pdf"],
          ["in.pdf", "--pages", ".", "1", "out.pdf"],
          ["in.pdf", "--pages", ".", "1,x", "--", "out.pdf"],
          ["in.pdf", "--pages", ".", "1", "--", "out.pdf", "extra"],
        ]) {
          expect(
            (await verdict("extract", args)).output,
            JSON.stringify(args),
          ).toBe("Invalid split arguments");
        }
        expect(
          (
            await verdict(
              "extract",
              ["in.pdf", "--pages", ".", "1", "--", "out.pdf"],
              [2],
            )
          ).output,
        ).toBe("Invalid split arguments");
        for (const args of [
          ["--split-pages=2", "in.pdf", "out.pdf", "--decrypt"],
          ["--split-pages=0", "in.pdf", "out.pdf"],
          ["--split-pages=x", "in.pdf", "out.pdf"],
        ]) {
          expect(
            (await verdict("chunks", args)).output,
            JSON.stringify(args),
          ).toBe("Invalid split arguments");
        }
        // What the builders emit still gets past the check.
        expect(
          (
            await verdict("extract", [
              "in.pdf",
              "--pages",
              ".",
              "1",
              "--",
              "out.pdf",
            ])
          ).output,
        ).not.toBe("Invalid split arguments");
        expect(
          (await verdict("chunks", ["--split-pages=1", "in.pdf", "out.pdf"]))
            .output,
        ).not.toBe("Invalid split arguments");
      },
      TIMEOUT,
    );
  });

  describe("transform worker contract", () => {
    const tail = ["--", "in.pdf", "out.pdf"];
    const lossless = [
      "--object-streams=generate",
      "--compress-streams=y",
      "--recompress-flate",
      "--compression-level=9",
    ];

    it(
      "accepts what the builders emit, and runs it",
      async () => {
        await page.goto(`${server.baseUrl}/tools/pdf/compress`);
        expectRan(await askWorker("compress", [...lossless, ...tail]));
        expectRan(await askWorker("rotate", ["--rotate=-90:1", ...tail]));
        expectRan(
          await askWorker("metadata", [
            "--remove-info",
            "--remove-metadata",
            ...tail,
          ]),
        );
        const checked = await askWorker("check", tail);
        expect(checked.stage, checked.output).toBe("checked");
        expect(checked.output).toMatch(/file is not encrypted/i);
        expectRan(
          await askWorker("organize", [
            "--rotate=+90:2",
            "--rotate=-90:1",
            "--pages",
            ".",
            "1,1",
            "--",
            ...tail,
          ]),
        );
        expectRan(
          await askWorker("flatten", [
            "--generate-appearances",
            "--flatten-annotations=all",
            ...tail,
          ]),
        );
        expectRan(
          await askWorker("pages", [
            "--json-output",
            "--json-key=qpdf",
            "--json-stream-data=none",
            ...tail,
          ]),
          "json",
        );
        expectRan(
          await askWorker(
            "stamp",
            ["--update-from-json=stamp-update.json", ...tail],
            { update: EMPTY_UPDATE },
          ),
        );
      },
      TIMEOUT,
    );

    const refused: [string, string, string[]][] = [
      [
        "a JPEG quality no level uses",
        "compress",
        [...lossless, "--optimize-images", "--jpeg-quality=1"],
      ],
      ["lossless flags out of order", "compress", [...lossless].reverse()],
      [
        "two rotations in one request",
        "rotate",
        ["--rotate=+90:1", "--rotate=+180:1"],
      ],
      [
        "a +270 rotation, which the builder spells -90",
        "rotate",
        ["--rotate=+270"],
      ],
      ["page zero", "rotate", ["--rotate=+90:0"]],
      ["half of the metadata pair", "metadata", ["--remove-metadata"]],
      ["flags on a check", "check", ["--remove-info"]],
      ["an unknown operation", "linearize", ["--linearize"]],
      ["another operation's flags", "metadata", lossless],
      ["an organize without a page list", "organize", ["--rotate=+90:1"]],
      [
        "pages from a file other than the input",
        "organize",
        ["--pages", "other.pdf", "1", "--"],
      ],
      [
        "an organize starting from an empty document",
        "organize",
        ["--empty", "--pages", ".", "1", "--"],
      ],
      [
        "two rotations of the same angle",
        "organize",
        ["--rotate=+90:1", "--rotate=+90:2", "--pages", ".", "1,1", "--"],
      ],
      [
        "a rotation after the page list",
        "organize",
        ["--pages", ".", "1", "--", "--rotate=+90:1"],
      ],
      ["page zero in the order", "organize", ["--pages", ".", "0", "--"]],
      [
        "a page range instead of a list",
        "organize",
        ["--pages", ".", "1-z", "--"],
      ],
      [
        "flattening only printable annotations",
        "flatten",
        ["--generate-appearances", "--flatten-annotations=print"],
      ],
      [
        "flattening without generating appearances",
        "flatten",
        ["--flatten-annotations=all"],
      ],
      [
        "two rotations naming the same output page",
        "organize",
        ["--rotate=+90:1", "--rotate=-90:1", "--pages", ".", "1,1", "--"],
      ],
      [
        "rotations out of the builder's order",
        "organize",
        ["--rotate=-90:1", "--rotate=+90:2", "--pages", ".", "1,1", "--"],
      ],
      [
        "a rotation of a page the order does not have",
        "organize",
        ["--rotate=+90:3", "--pages", ".", "1,1", "--"],
      ],
      [
        "a rotation listing a page twice",
        "organize",
        ["--rotate=+90:1,1", "--pages", ".", "1,1", "--"],
      ],
      [
        "a stamp overlaying another document",
        "stamp",
        ["--overlay", "stamp.pdf", "--to=1-z", "--from=1-z", "--"],
      ],
      [
        "a stamp applying an update from another path",
        "stamp",
        ["--update-from-json=in.pdf"],
      ],
      [
        "reading pages with their stream data",
        "pages",
        ["--json-output", "--json-key=qpdf"],
      ],
    ];
    for (const [label, op, flags] of refused) {
      it(
        `refuses ${label}`,
        async () => {
          // A stamp request carries a valid update, so the flags are the
          // only thing that can be wrong with it.
          const reply = await askWorker(
            op,
            [...flags, ...tail],
            op === "stamp" ? { update: EMPTY_UPDATE } : {},
          );
          expect(reply.stage).toBe("startup");
          expect(reply.output).toMatch(/Invalid transform arguments/);
        },
        TIMEOUT,
      );
    }

    const stampArgs = ["--update-from-json=stamp-update.json", ...tail];
    const malformed: [string, string, string[], Extra][] = [
      ["a stamp with no update", "stamp", stampArgs, {}],
      [
        "a stamp whose update is not a buffer",
        "stamp",
        stampArgs,
        { fields: { update: EMPTY_UPDATE } },
      ],
      [
        "an update on another operation",
        "compress",
        [...lossless, ...tail],
        { update: EMPTY_UPDATE },
      ],
      [
        "an overlay document, which no operation takes",
        "stamp",
        stampArgs,
        { update: EMPTY_UPDATE, fields: { overlay: "x" } },
      ],
      [
        "an argument list with a hole in it",
        "stamp",
        stampArgs,
        { update: EMPTY_UPDATE, holes: [0] },
      ],
      [
        "a hole inside an allowed flag list",
        "compress",
        [...lossless, ...tail],
        { holes: [1] },
      ],
    ];
    for (const [label, op, args, extra] of malformed) {
      it(
        `refuses ${label}`,
        async () => {
          const reply = await askWorker(op, args, extra);
          expect(reply.stage).toBe("startup");
          expect(reply.output).toMatch(/Invalid transform arguments/);
        },
        TIMEOUT,
      );
    }

    it(
      "refuses paths other than its own",
      async () => {
        const reply = await askWorker("compress", [
          ...lossless,
          "--",
          "in.pdf",
          "/elsewhere.pdf",
        ]);
        expect(reply.stage).toBe("startup");
      },
      TIMEOUT,
    );
  });

  describe("encrypted input is refused before anything is shown", () => {
    const routes = [
      { route: "/tools/pdf/rotate", thumbnails: true },
      { route: "/tools/pdf/to-image", thumbnails: true },
      { route: "/tools/pdf/metadata", thumbnails: false },
      { route: "/tools/pdf/compress", thumbnails: false, runFirst: true },
      { route: "/tools/pdf/organize", thumbnails: false },
      { route: "/tools/pdf/to-text", thumbnails: false },
      { route: "/tools/pdf/compare", thumbnails: false },
      { route: "/tools/pdf/page-numbers", thumbnails: false },
      { route: "/tools/pdf/watermark", thumbnails: false },
      {
        route: "/tools/pdf/flatten",
        thumbnails: false,
        runFirst: true,
        button: "Flatten PDF",
      },
    ];
    const fixtures = [
      { label: "a user password", user: "secret", owner: "owner" },
      { label: "only an owner password", user: "", owner: "owner" },
    ];

    for (const { route, thumbnails, runFirst, button } of routes) {
      for (const { label, user, owner } of fixtures) {
        it(
          `${route} refuses a PDF with ${label}`,
          async () => {
            const pdf = await encryptPdf(makePdf("E", 2), user, owner);
            await page.goto(`${server.baseUrl}${route}`, {
              waitUntil: "networkidle",
            });
            await page
              .locator('input[type="file"]')
              .first()
              .setInputFiles([
                {
                  name: "locked.pdf",
                  mimeType: "application/pdf",
                  buffer: pdf,
                },
              ]);
            // Compress has no preview; its refusal comes from the run.
            if (runFirst) {
              await page
                .getByRole("button", { name: button ?? "Compress PDF" })
                .click();
            }
            await page.waitForFunction(
              () =>
                /Password Remover/.test(
                  document.querySelector("[aria-live]")?.textContent ?? "",
                ),
              undefined,
              { timeout: TIMEOUT },
            );

            await expect(
              page.getByRole("link", { name: "Download" }).count(),
            ).resolves.toBe(0);
            if (thumbnails) {
              await expect(
                page.locator('[data-slot="pdf-page-preview"]').count(),
              ).resolves.toBe(0);
            }
            await expect(
              page.locator('[data-slot="pdf-metadata-fields"]').count(),
            ).resolves.toBe(0);
            await expect(
              page.locator('[data-slot="organize-grid"]').count(),
            ).resolves.toBe(0);
            await expect(
              page.locator("#pdf-text-output").count(),
            ).resolves.toBe(0);
          },
          TIMEOUT,
        );
      }
    }
  });
});
