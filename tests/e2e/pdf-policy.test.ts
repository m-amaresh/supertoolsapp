import type { Browser, Page } from "playwright-core";
import { chromium } from "playwright-core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { resolveChromiumPath } from "./chromium";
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
    browser = await chromium.launch({ executablePath: resolveChromiumPath() });
    page = await browser.newPage({ viewport: { width: 1280, height: 1000 } });
  }, 120_000);

  afterAll(async () => {
    await browser?.close();
    await server?.stop();
  });

  /** Message the worker directly and return the stage it answers with. */
  async function askWorker(op: string, args: string[]) {
    return page.evaluate(
      async ({ op, args, pdf }) => {
        const worker = new Worker("/pdf/qpdf-transform-worker.js");
        const bytes = Uint8Array.from(atob(pdf), (c) => c.charCodeAt(0));
        const reply = await new Promise<{ stage: string; output: string }>(
          (resolve) => {
            worker.onmessage = (event) => resolve(event.data);
            worker.postMessage({ op, args, bytes: bytes.buffer }, [
              bytes.buffer,
            ]);
          },
        );
        worker.terminate();
        return reply;
      },
      { op, args, pdf: makePdf("W", 1).toString("base64") },
    );
  }

  describe("transform worker contract", () => {
    const tail = ["--", "in.pdf", "out.pdf"];
    const lossless = [
      "--object-streams=generate",
      "--compress-streams=y",
      "--recompress-flate",
      "--compression-level=9",
    ];

    it(
      "accepts what the builders emit",
      async () => {
        await page.goto(`${server.baseUrl}/tools/pdf/compress`);
        expect(
          (await askWorker("compress", [...lossless, ...tail])).stage,
        ).toBe("run");
        expect(
          (await askWorker("rotate", ["--rotate=-90:1", ...tail])).stage,
        ).toBe("run");
        expect(
          (
            await askWorker("metadata", [
              "--remove-info",
              "--remove-metadata",
              ...tail,
            ])
          ).stage,
        ).toBe("run");
        expect((await askWorker("check", tail)).stage).toBe("checked");
        expect(
          (
            await askWorker("organize", [
              "--rotate=+90:2",
              "--rotate=-90:1",
              "--pages",
              ".",
              "1,1",
              "--",
              ...tail,
            ])
          ).stage,
        ).toBe("run");
        expect(
          (
            await askWorker("flatten", [
              "--generate-appearances",
              "--flatten-annotations=all",
              ...tail,
            ])
          ).stage,
        ).toBe("run");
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
        "a stamp with no stamp document",
        "stamp",
        ["--overlay", "stamp.pdf", "--to=1-z", "--from=1-z", "--"],
      ],
      [
        "an underlay instead of an overlay",
        "stamp",
        ["--underlay", "stamp.pdf", "--to=1-z", "--from=1-z", "--"],
      ],
      [
        "an overlay from another file",
        "stamp",
        ["--overlay", "in.pdf", "--to=1-z", "--from=1-z", "--"],
      ],
    ];
    for (const [label, op, flags] of refused) {
      it(
        `refuses ${label}`,
        async () => {
          const reply = await askWorker(op, [...flags, ...tail]);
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
