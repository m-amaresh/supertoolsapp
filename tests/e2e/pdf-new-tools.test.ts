import type { Browser, Page } from "playwright-core";
import { chromium } from "playwright-core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { resolveChromiumPath } from "./chromium";
import {
  makeFieldsPdf,
  makeFormPdf,
  makeLargeFormPdf,
  makePdf,
  makeTextlessPdf,
} from "./make-pdf";
import { blobsOfType, recordBlobs, runQpdf } from "./pdf-helpers";
import { type RunningServer, startProductionServer } from "./server";

/**
 * Drives the page organizer, PDF to Text, the flattener and the comparer to
 * real results in Chromium, under the production CSP, and checks the output
 * bytes with the real qpdf.
 *
 * The flattener is where the engine needed help: qpdf only draws a field
 * that has an appearance stream, so a filled field saved without one used to
 * vanish. Each form variant here is one the worker's preparation pass has to
 * handle — no appearance, an indirect /AcroForm, an existing appearance, and
 * a form that already sets /NeedAppearances.
 */

const RUN_TIMEOUT = 60_000;

/** Each output page's label (from makePdf) and /Rotate, in order. */
async function pagesOf(pdf: Uint8Array): Promise<string[]> {
  const run = await runQpdf({ "in.pdf": pdf }, [
    "--qdf",
    "--object-streams=disable",
    "--",
    "in.pdf",
    "out.pdf",
  ]);
  if (!run.out) throw new Error(run.output);
  const text = Buffer.from(run.out).toString("latin1");
  const labelOf = new Map<string, string>();
  for (const match of text.matchAll(
    /(\d+) 0 obj\n<<\n {2}\/Length[\s\S]*?stream\n[\s\S]*?\((\w+)\) Tj/g,
  )) {
    labelOf.set(match[1], match[2]);
  }
  return text
    .split(/%% Page \d+\n/)
    .slice(1)
    .map((section) => {
      const head = section.split("endobj")[0];
      const contents = head.match(/\/Contents (\d+) 0 R/)?.[1] ?? "";
      const rotate = head.match(/\/Rotate (-?\d+)/)?.[1] ?? "0";
      return `${labelOf.get(contents) ?? "?"}@${rotate}`;
    });
}

async function formOf(pdf: Uint8Array) {
  const run = await runQpdf({ "in.pdf": pdf }, [
    "--json",
    "--json-key=acroform",
    "--",
    "in.pdf",
  ]);
  return JSON.parse(run.output).acroform as {
    hasacroform: boolean;
    fields: unknown[];
  };
}

/** The page's content after QDF expansion, which is where flattening draws. */
async function qdfText(pdf: Uint8Array): Promise<string> {
  const run = await runQpdf({ "in.pdf": pdf }, [
    "--qdf",
    "--object-streams=disable",
    "--",
    "in.pdf",
    "out.pdf",
  ]);
  if (!run.out) throw new Error(run.output);
  return Buffer.from(run.out).toString("latin1");
}

describe("new pdf tools", () => {
  let server: RunningServer;
  let browser: Browser;
  let page: Page;
  const pageErrors: string[] = [];

  beforeAll(async () => {
    server = await startProductionServer();
    browser = await chromium.launch({ executablePath: resolveChromiumPath() });
    const context = await browser.newContext({
      viewport: { width: 1280, height: 1000 },
      acceptDownloads: true,
    });
    await recordBlobs(context);
    page = await context.newPage();
    page.on("pageerror", (e) => pageErrors.push(e.message));
  }, 120_000);

  afterAll(async () => {
    await browser?.close();
    await server?.stop();
  });

  const liveText = () =>
    page.evaluate(
      () => document.querySelector("[aria-live]")?.textContent ?? "",
    );

  async function waitForLive(pattern: RegExp) {
    await page.waitForFunction(
      (source) =>
        new RegExp(source, "i").test(
          document.querySelector("[aria-live]")?.textContent ?? "",
        ),
      pattern.source,
      { timeout: RUN_TIMEOUT },
    );
  }

  async function open(route: string) {
    await page.goto(`${server.baseUrl}${route}`, { waitUntil: "networkidle" });
  }

  async function setFile(name: string, buffer: Uint8Array, index = 0) {
    await page
      .locator('input[type="file"]')
      .nth(index)
      .setInputFiles([
        { name, mimeType: "application/pdf", buffer: Buffer.from(buffer) },
      ]);
  }

  async function lastPdf() {
    const [pdf] = (await blobsOfType(page, "application/pdf")).slice(-1);
    return pdf;
  }

  describe("organize", () => {
    it(
      "reorders, duplicates, rotates and deletes pages exactly as shown",
      async () => {
        await open("/tools/pdf/organize");
        await setFile("deck.pdf", makePdf("P", 3));
        const cards = page.locator('[data-slot="organize-grid"] > li');
        await expect
          .poll(() => cards.count(), { timeout: RUN_TIMEOUT })
          .toBe(3);
        const save = page.getByRole("button", { name: "Save PDF" });
        expect(await save.isDisabled()).toBe(true);

        // 1,2,3 → 3,1,2: page 3 moves to the front.
        await page.getByRole("button", { name: "Move page 3 earlier" }).click();
        await page.getByRole("button", { name: "Move page 2 earlier" }).click();
        // Focus stays usable once the page reaches an end.
        await expect
          .poll(() =>
            page.evaluate(() =>
              document.activeElement?.getAttribute("aria-label"),
            ),
          )
          .toBe("Move page 1 later");
        // 3,1,2 → 3,1,2,2, and the copy turns right.
        await page.getByRole("button", { name: "Duplicate page 3" }).click();
        await page.getByRole("button", { name: "Rotate page 4 right" }).click();
        // 3,1,2,2 → 3,2,2: page 1 goes.
        await page.getByRole("button", { name: "Delete page 2" }).click();
        expect(
          await cards.evaluateAll((items) =>
            items.map(
              (item) =>
                `${item.getAttribute("data-source")}@${item.getAttribute("data-rotation")}`,
            ),
          ),
        ).toEqual(["3@0", "2@0", "2@90"]);

        await save.click();
        await waitForLive(/ready to download/);
        expect(await liveText()).toMatch(
          /3 pages: 1 deleted, 1 duplicated, 1 rotated, order changed\./,
        );
        await expect(
          page.getByRole("link", { name: "Download" }).getAttribute("download"),
        ).resolves.toBe("deck-organized.pdf");
        expect(await pagesOf(await lastPdf())).toEqual([
          "P3@0",
          "P2@0",
          "P2@90",
        ]);

        // Reset restores the original order and disables Save again.
        await page.getByRole("button", { name: "Reset" }).click();
        await expect.poll(() => cards.count()).toBe(3);
        expect(await save.isDisabled()).toBe(true);
        expect(await page.getByRole("link", { name: "Download" }).count()).toBe(
          0,
        );
        expect(pageErrors).toEqual([]);
      },
      RUN_TIMEOUT,
    );
  });

  describe("pdf to text", () => {
    it(
      "extracts each page's text, with and without page markers",
      async () => {
        await open("/tools/pdf/to-text");
        await setFile("notes.pdf", makePdf("Line", 2));
        await waitForLive(/2 pages/);
        await page.getByRole("button", { name: "Extract text" }).click();
        await waitForLive(/Text extracted/);

        const output = page.locator("#pdf-text-output");
        expect(await output.inputValue()).toBe(
          "--- Page 1 ---\nLine1\n\n--- Page 2 ---\nLine2",
        );
        await page.getByRole("checkbox", { name: "Page markers" }).click();
        expect(await output.inputValue()).toBe("Line1\n\nLine2");
        await expect(
          page.getByRole("link", { name: "Download" }).getAttribute("download"),
        ).resolves.toBe("notes.txt");
        const [txt] = (await blobsOfType(page, "text/plain")).slice(-1);
        expect(txt.toString("utf8")).toBe("Line1\n\nLine2");
      },
      RUN_TIMEOUT,
    );

    it(
      "says a PDF without a text layer needs OCR instead of returning nothing",
      async () => {
        await open("/tools/pdf/to-text");
        await setFile("scan.pdf", makeTextlessPdf(2));
        await waitForLive(/2 pages/);
        await page.getByRole("button", { name: "Extract text" }).click();
        await waitForLive(/No text found/);
        expect(
          await page.getByText(/Reading text out of images needs OCR/).count(),
        ).toBe(1);
        expect(await page.locator("#pdf-text-output").count()).toBe(0);
        expect(await page.getByRole("link", { name: "Download" }).count()).toBe(
          0,
        );
      },
      RUN_TIMEOUT,
    );
  });

  describe("flatten", () => {
    const variants = [
      {
        label: "a filled field saved without an appearance",
        options: {},
        drawn: 1,
      },
      {
        label: "the same, with the form as its own object",
        options: { indirectForm: true },
        drawn: 1,
      },
      {
        label: "a field that already has an appearance",
        options: { appearance: true },
        drawn: 0,
      },
      {
        // The flag asks viewers to draw it; the field itself still has no
        // appearance, so qpdf draws it, and the summary says so.
        label: "a form that already asks for appearances",
        options: { needAppearances: true },
        drawn: 1,
      },
      {
        label: "a field whose appearance dictionary is empty",
        options: { appearance: "empty" as const },
        drawn: 1,
      },
      {
        label: "a field whose appearance points at a missing object",
        options: { appearance: "dangling" as const },
        drawn: 1,
      },
    ];

    for (const { label, options, drawn } of variants) {
      it(
        `draws the value into the page for ${label}`,
        async () => {
          await open("/tools/pdf/flatten");
          await setFile("form.pdf", makeFormPdf(options));
          await page.getByRole("button", { name: "Flatten PDF" }).click();
          await waitForLive(/ready to download/);
          expect(await liveText()).toMatch(
            /Flattened 1 form field into the page\./,
          );
          if (drawn > 0) {
            expect(await liveText()).toMatch(/1 filled field had no saved/);
          } else {
            expect(await liveText()).not.toMatch(/no saved appearance/);
          }

          const pdf = await lastPdf();
          const form = await formOf(pdf);
          expect(form.hasacroform).toBe(false);
          const text = await qdfText(pdf);
          expect(text).not.toMatch(/\/Widget/);
          // The value is now drawn by a form XObject the page content uses.
          expect(text).toMatch(/\(FIELDVALUE\) Tj/);
          expect(text).toMatch(/\/Fxo\d+ Do|\/\w+ Do/);
        },
        RUN_TIMEOUT,
      );
    }

    it(
      "flattens a form with thousands of fields",
      async () => {
        await open("/tools/pdf/flatten");
        await setFile("large.pdf", makeLargeFormPdf(2000));
        await page.getByRole("button", { name: "Flatten PDF" }).click();
        await waitForLive(/ready to download/);
        expect(await liveText()).toMatch(/Flattened 2,?000 form fields/);
        const text = await qdfText(await lastPdf());
        expect(text).not.toMatch(/\/Widget/);
        expect(text).toMatch(/\(V1999\) Tj/);
      },
      RUN_TIMEOUT,
    );

    it(
      "refuses a form it would leave editable",
      async () => {
        await open("/tools/pdf/flatten");
        // Unticked and saved without an appearance: qpdf leaves it a field.
        await setFile(
          "box.pdf",
          makeFieldsPdf(["/FT/Btn/T(box)/V/Off/AS/Off/Rect[20 50 40 70]"]),
        );
        await page.getByRole("button", { name: "Flatten PDF" }).click();
        await waitForLive(/no saved appearance that can be drawn/);
        await expect(
          page.getByRole("link", { name: "Download" }).count(),
        ).resolves.toBe(0);
      },
      RUN_TIMEOUT,
    );

    /** Run a form and expect a refusal matching `pattern`, with no file. */
    async function expectRefused(pdf: Buffer, pattern: RegExp) {
      await open("/tools/pdf/flatten");
      await setFile("form.pdf", pdf);
      await page.getByRole("button", { name: "Flatten PDF" }).click();
      await waitForLive(/cannot be flattened without losing/);
      expect(await liveText()).toMatch(pattern);
      await expect(
        page.getByRole("link", { name: "Download" }).count(),
      ).resolves.toBe(0);
    }

    const ticked = "/FT/Btn/T(agree)/V/Yes/AS/Yes/Rect[20 50 40 70]";
    const refusals: [string, Buffer, RegExp][] = [
      [
        "a ticked box saved without an appearance",
        makeFormPdf({ kind: "checkbox" }),
        /“name” is a ticked box/,
      ],
      [
        "a ticked box whose appearance dictionary is empty",
        makeFieldsPdf([`${ticked}/AP<<>>`]),
        /“agree” is a ticked box/,
      ],
      [
        "a ticked box whose appearance points at a missing object",
        makeFieldsPdf([`${ticked}/AP<</N<</Yes 99 0 R>>>>`]),
        /“agree” is a ticked box/,
      ],
      [
        "a ticked box whose appearance for its state is empty",
        makeFieldsPdf([`${ticked}/AP<</N<</Yes 7 0 R/Off 5 0 R>>>>`]),
        /“agree” is a ticked box/,
      ],
      [
        "a multi-select list with two items chosen",
        makeFormPdf({ kind: "multi-select" }),
        /“name” is a list with several items chosen/,
      ],
      [
        "Chinese text in a field without an appearance",
        makeFieldsPdf(["/FT/Tx/T(city)/V<FEFF4E2D6587>/Rect[20 50 180 80]"]),
        /“city” holds characters such as “中”/,
      ],
      [
        "Cyrillic text that another field's missing appearance would redraw",
        makeFieldsPdf([
          "/FT/Tx/T(greeting)/V<FEFF041F04400438043204350442>/Rect[20 100 180 130]/AP<</N 5 0 R>>",
          "/FT/Tx/T(empty)/Rect[20 50 180 80]",
        ]),
        /“greeting” holds characters such as “П”/,
      ],
      [
        "an accented letter in a font without WinAnsi encoding",
        makeFieldsPdf(["/FT/Tx/T(cafe)/V(caf\xe9)/Rect[20 50 180 80]"]),
        /“cafe” holds characters such as “é”/,
      ],
    ];
    for (const [label, pdf, pattern] of refusals) {
      it(`refuses ${label}`, () => expectRefused(pdf, pattern), RUN_TIMEOUT);
    }

    it(
      "redraws a field whose appearance stream is empty",
      async () => {
        await open("/tools/pdf/flatten");
        await setFile(
          "form.pdf",
          makeFieldsPdf([
            "/FT/Tx/T(name)/V(FIELDVALUE)/Rect[20 50 180 80]/AP<</N 7 0 R>>",
          ]),
        );
        await page.getByRole("button", { name: "Flatten PDF" }).click();
        await waitForLive(/ready to download/);
        expect(await liveText()).toMatch(/1 filled field had no saved/);
        const text = await qdfText(await lastPdf());
        expect(text).not.toMatch(/\/Widget/);
        expect(text).toMatch(/\(FIELDVALUE\) Tj/);
      },
      RUN_TIMEOUT,
    );

    it(
      "draws Western European text when the form's font can show it",
      async () => {
        await open("/tools/pdf/flatten");
        await setFile(
          "form.pdf",
          makeFieldsPdf(
            ["/FT/Tx/T(cafe)/V<FEFF00630061006600E9>/Rect[20 50 180 80]"],
            {
              winAnsi: true,
            },
          ),
        );
        await page.getByRole("button", { name: "Flatten PDF" }).click();
        await waitForLive(/ready to download/);
        const text = await qdfText(await lastPdf());
        // "café" in WinAnsi: é is 0xE9, written as hex or an octal escape.
        expect(text).toMatch(/<636166e9> Tj|\(caf\\351\) Tj/i);
        expect(text).not.toMatch(/\(caf\?\) Tj/);
      },
      RUN_TIMEOUT,
    );

    it(
      "reports a comment it had no appearance to draw",
      async () => {
        await open("/tools/pdf/flatten");
        await setFile(
          "notes.pdf",
          makeFieldsPdf([], {
            annotations: [
              "/Subtype/Text/Contents(COMMENT)/Rect[20 200 40 220]/F 4",
              "/Subtype/Text/Contents(HIDDEN)/Rect[60 200 80 220]/F 2",
              "/Subtype/Link/Rect[100 200 120 220]/A<</S/URI/URI(https://example.com)>>",
            ],
          }),
        );
        await page.getByRole("button", { name: "Flatten PDF" }).click();
        await waitForLive(/ready to download/);
        // The hidden comment and the link are not counted.
        expect(await liveText()).toMatch(
          /1 comment or other annotation has no saved appearance to draw/,
        );
      },
      RUN_TIMEOUT,
    );

    it(
      "says so when a PDF has no form fields",
      async () => {
        await open("/tools/pdf/flatten");
        await setFile("plain.pdf", makePdf("F", 1));
        await page.getByRole("button", { name: "Flatten PDF" }).click();
        await waitForLive(/ready to download/);
        expect(await liveText()).toMatch(/had no form fields/);
      },
      RUN_TIMEOUT,
    );
  });

  describe("compare", () => {
    it(
      "finds added text and ignores where pages break",
      async () => {
        await open("/tools/pdf/compare");
        await setFile("v1.pdf", makePdf("X", 2), 0);
        await setFile("v2.pdf", makePdf("X", 3), 1);
        const compare = page.getByRole("button", { name: "Compare" });
        await expect
          .poll(() => compare.isEnabled(), { timeout: RUN_TIMEOUT })
          .toBe(true);
        await compare.click();
        await waitForLive(/added/);
        expect(await liveText()).toMatch(/1 line added, 0 removed\./);
        expect(await page.getByText("Text Changes").count()).toBe(1);

        // Any option change discards the comparison on screen.
        await page.getByRole("checkbox", { name: "Ignore case" }).click();
        expect(await page.getByText("Text Changes").count()).toBe(0);
      },
      RUN_TIMEOUT,
    );

    it(
      "reports identical text",
      async () => {
        await open("/tools/pdf/compare");
        await setFile("a.pdf", makePdf("Same", 2), 0);
        await setFile("b.pdf", makePdf("Same", 2), 1);
        const compare = page.getByRole("button", { name: "Compare" });
        await expect
          .poll(() => compare.isEnabled(), { timeout: RUN_TIMEOUT })
          .toBe(true);
        await compare.click();
        await waitForLive(/identical/);
        expect(
          await page
            .getByText("The text of both PDFs is identical", { exact: true })
            .count(),
        ).toBe(1);
        expect(pageErrors).toEqual([]);
      },
      RUN_TIMEOUT,
    );
  });
});
