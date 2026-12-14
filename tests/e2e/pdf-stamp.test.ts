import type { Browser, Page } from "playwright-core";
import { chromium } from "playwright-core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { buildStampUpdate, parseStampPages } from "../../src/lib/pdf-stamp";
import { resolveChromiumPath } from "./chromium";
import { makeBoxedPdf, makeMixedPdf, makePdf } from "./make-pdf";
import {
  blobsOfType,
  recordBlobs,
  runQpdf,
  type VisibleText,
  visibleText,
} from "./pdf-helpers";
import { type RunningServer, startProductionServer } from "./server";

/**
 * Drives Add Page Numbers and Add Watermark to real results under the
 * production CSP, and reads the output the way a viewer does, with pdf.js.
 *
 * Searching the raw file for the stamp's text is not enough: the first
 * design (qpdf's --overlay) kept every string in the file while moving the
 * page's own content off the visible page. So each check compares where
 * text is *displayed*, before and after, page by page.
 */

const RUN_TIMEOUT = 60_000;

/** Helvetica's descender at 10 pt above the 28 pt margin, from the bottom. */
const BOTTOM_BASELINE = 28 + 2.07;

describe("pdf stamping", () => {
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

  async function open(route: string, pdf: Uint8Array) {
    await page.goto(`${server.baseUrl}${route}`, { waitUntil: "networkidle" });
    await page.locator('input[type="file"]').setInputFiles([
      {
        name: "doc.pdf",
        mimeType: "application/pdf",
        buffer: Buffer.from(pdf),
      },
    ]);
    await waitForLive(/PDF loaded/);
  }

  async function lastPdf() {
    const [pdf] = (await blobsOfType(page, "application/pdf")).slice(-1);
    return pdf;
  }

  /** Focus lands on the result's Download link once the run succeeds. */
  async function expectDownloadFocused() {
    await page.waitForFunction(
      () => document.activeElement?.textContent?.trim() === "Download",
      undefined,
      { timeout: 5_000 },
    );
  }

  const find = (items: VisibleText[], str: string) => {
    const found = items.find((item) => item.str === str);
    if (!found) throw new Error(`no "${str}" in ${JSON.stringify(items)}`);
    return found;
  };

  /** Every piece of text the original showed is displayed where it was. */
  function expectOriginalUntouched(
    before: Awaited<ReturnType<typeof visibleText>>,
    after: Awaited<ReturnType<typeof visibleText>>,
  ) {
    expect(after).toHaveLength(before.length);
    before.forEach((original, index) => {
      expect(after[index].width).toBeCloseTo(original.width, 3);
      expect(after[index].height).toBeCloseTo(original.height, 3);
      for (const item of original.items) {
        const now = find(after[index].items, item.str);
        expect(now.visible, `${item.str} on page ${index + 1}`).toBe(true);
        expect(now.x).toBeCloseTo(item.x, 1);
        expect(now.y).toBeCloseTo(item.y, 1);
      }
    });
  }

  it(
    "numbers every page of a mixed document at its own size",
    async () => {
      const input = makeMixedPdf();
      await open("/tools/pdf/page-numbers", input);
      expect(
        await page.getByText("First numbered page reads “Page 1 of 3”").count(),
      ).toBe(1);
      await page.getByRole("button", { name: "Add page numbers" }).click();
      await waitForLive(/ready to download/);
      expect(await liveText()).toMatch(/Numbered 3 pages\./);
      await expect(
        page.getByRole("link", { name: "Download" }).getAttribute("download"),
      ).resolves.toBe("doc-numbered.pdf");
      await expectDownloadFocused();

      const output = await lastPdf();
      const before = await visibleText(input);
      const after = await visibleText(output);
      expectOriginalUntouched(before, after);
      // Bottom centre of each page as displayed, the turned page included.
      after.forEach((shown, index) => {
        const stamp = find(shown.items, `Page ${index + 1} of 3`);
        expect(stamp.visible).toBe(true);
        expect(shown.height - stamp.y).toBeCloseTo(BOTTOM_BASELINE, 0);
        expect(stamp.x).toBeGreaterThan(shown.width / 2 - 40);
        expect(stamp.x).toBeLessThan(shown.width / 2);
      });
      expect(pageErrors).toEqual([]);
    },
    RUN_TIMEOUT,
  );

  it("keeps exponential JSON offsets near zero through qpdf", async () => {
    const input = makePdf("T", 1);
    const description = await runQpdf({ "in.pdf": input }, [
      "--json-output",
      "--json-key=qpdf",
      "--json-stream-data=none",
      "--",
      "in.pdf",
      "out.pdf",
    ]);
    if (!description.out) throw new Error(description.output);
    const json = parseStampPages(description.out);
    // Inject after reading, since qpdf may already round tiny PDF coordinates.
    const page = json.qpdf[1][`obj:${json.pages[0].object}`];
    page.value = {
      ...(page.value as Record<string, string>),
      "/MediaBox": [1e-7, -2e-7, 200, 200],
    };
    const update = buildStampUpdate(json, ["q Q\n"]);
    const stamped = await runQpdf(
      { "in.pdf": input, "stamp.json": Buffer.from(update) },
      ["--update-from-json=stamp.json", "--", "in.pdf", "out.pdf"],
    );
    if (!stamped.out) throw new Error(stamped.output);
    const matrix = Buffer.from(stamped.out)
      .toString("latin1")
      .match(/\/Matrix\s*\[([^\]]+)\]/)?.[1]
      .trim()
      .split(/\s+/)
      .map(Number);
    expect(matrix?.[4]).toBeCloseTo(1e-7, 6);
    expect(matrix?.[5]).toBeCloseTo(-2e-7, 6);
  });

  it(
    "keeps the page's own content in place on offset and trimmed pages",
    async () => {
      const input = makeBoxedPdf();
      await open("/tools/pdf/page-numbers", input);
      await page.getByRole("button", { name: "Add page numbers" }).click();
      await waitForLive(/ready to download/);

      const before = await visibleText(input);
      const after = await visibleText(await lastPdf());
      expectOriginalUntouched(before, after);
      // The stamp is laid out on the visible page at full size: a stamp
      // scaled to the TrimBox would sit a third of the way up a small box.
      after.forEach((shown, index) => {
        const stamp = find(shown.items, `Page ${index + 1} of 4`);
        expect(stamp.visible, `page ${index + 1}`).toBe(true);
        expect(shown.height - stamp.y).toBeCloseTo(BOTTOM_BASELINE, 0);
      });
    },
    RUN_TIMEOUT,
  );

  it(
    "skips the cover and uses a custom footer",
    async () => {
      await open("/tools/pdf/page-numbers", makePdf("P", 3));
      await page.getByRole("combobox", { name: "Format" }).click();
      await page.getByRole("option", { name: "Custom…" }).click();
      await page.locator("#page-numbers-template").fill("Draft (v2) · {n}");
      await page.getByRole("checkbox", { name: "Skip first page" }).click();
      expect(
        await page
          .getByText("First numbered page reads “Draft (v2) · 1”")
          .count(),
      ).toBe(1);
      await page.getByRole("button", { name: "Add page numbers" }).click();
      await waitForLive(/ready to download/);
      expect(await liveText()).toMatch(
        /Numbered 2 pages, leaving the first page unnumbered/,
      );

      const pages = await visibleText(await lastPdf());
      const strings = pages.map((shown) => shown.items.map((i) => i.str));
      expect(strings[0]).toEqual(["P1"]);
      expect(strings[1]).toContain("Draft (v2) · 1");
      expect(strings[2]).toContain("Draft (v2) · 2");
    },
    RUN_TIMEOUT,
  );

  it(
    "refuses text the standard fonts cannot show, in an alert",
    async () => {
      await open("/tools/pdf/page-numbers", makePdf("P", 1));
      await page.getByRole("combobox", { name: "Format" }).click();
      await page.getByRole("option", { name: "Custom…" }).click();
      await page.locator("#page-numbers-template").fill("Стр. {n}");
      // The footnote names the same limit, so look in the alert only.
      await expect
        .poll(() =>
          page
            .getByRole("alert")
            .filter({ hasText: /cannot be stamped: the standard PDF fonts/ })
            .count(),
        )
        .toBe(1);
      expect(
        await page
          .getByRole("button", { name: "Add page numbers" })
          .isDisabled(),
      ).toBe(true);
    },
    RUN_TIMEOUT,
  );

  it(
    "reports pasted text over the limit instead of cutting it short",
    async () => {
      await open("/tools/pdf/watermark", makePdf("P", 1));
      const field = page.locator("#watermark-text");
      await field.fill("x".repeat(121));
      expect(await field.inputValue()).toHaveLength(121);
      await expect(
        page
          .getByRole("alert")
          .filter({ hasText: /\(it has 121\)/ })
          .count(),
      ).resolves.toBe(1);
      expect(
        await page.getByRole("button", { name: "Add watermark" }).isDisabled(),
      ).toBe(true);
    },
    RUN_TIMEOUT,
  );

  it(
    "names a page too narrow for its number and offers no file",
    async () => {
      await open("/tools/pdf/page-numbers", makePdf("P", 2));
      await page.getByRole("combobox", { name: "Format" }).click();
      await page.getByRole("option", { name: "Custom…" }).click();
      await page
        .locator("#page-numbers-template")
        .fill(`${"W".repeat(40)} {n}`);
      await page.getByRole("button", { name: "Add page numbers" }).click();
      await waitForLive(/Could not number the PDF\. Page 1 cannot fit/);
      await expect(
        page.getByRole("link", { name: "Download" }).count(),
      ).resolves.toBe(0);
    },
    RUN_TIMEOUT,
  );

  it(
    "will not skip the only page of a one-page PDF",
    async () => {
      await open("/tools/pdf/page-numbers", makePdf("P", 1));
      await page.getByRole("checkbox", { name: "Skip first page" }).click();
      await expect(
        page
          .getByRole("alert")
          .filter({ hasText: /leaves nothing to number/ })
          .count(),
      ).resolves.toBe(1);
      expect(
        await page
          .getByRole("button", { name: "Add page numbers" })
          .isDisabled(),
      ).toBe(true);
    },
    RUN_TIMEOUT,
  );

  it(
    "watermarks every page with the chosen opacity",
    async () => {
      const input = makeBoxedPdf();
      await open("/tools/pdf/watermark", input);
      await page.locator("#watermark-text").fill("DRAFT");
      await page.getByRole("button", { name: "Add watermark" }).click();
      await waitForLive(/ready to download/);
      expect(await liveText()).toMatch(/Watermarked all 4 pages with “DRAFT”/);
      await expect(
        page.getByRole("link", { name: "Download" }).getAttribute("download"),
      ).resolves.toBe("doc-watermarked.pdf");
      await expectDownloadFocused();

      const output = await lastPdf();
      const after = await visibleText(output);
      expectOriginalUntouched(await visibleText(input), after);
      for (const shown of after) {
        expect(find(shown.items, "DRAFT").visible).toBe(true);
      }
      // The opacity is the stamp's own graphics state.
      const qdf = await runQpdf({ "in.pdf": output }, [
        "--qdf",
        "--object-streams=disable",
        "--",
        "in.pdf",
        "out.pdf",
      ]);
      expect(Buffer.from(qdf.out ?? []).toString("latin1")).toMatch(
        /\/ca 0\.3/,
      );
      expect(pageErrors).toEqual([]);
    },
    RUN_TIMEOUT,
  );
});
