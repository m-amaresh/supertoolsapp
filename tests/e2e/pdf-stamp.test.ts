import type { Browser, Page } from "playwright-core";
import { chromium } from "playwright-core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { resolveChromiumPath } from "./chromium";
import { makeMixedPdf, makePdf } from "./make-pdf";
import { blobsOfType, recordBlobs, runQpdf } from "./pdf-helpers";
import { type RunningServer, startProductionServer } from "./server";

/**
 * Drives Add Page Numbers and Add Watermark to real results under the
 * production CSP, and inspects the output with the real qpdf.
 *
 * The stamp is a PDF the page writes and qpdf overlays. qpdf scales an
 * overlay page that does not match its target, so every overlay here must be
 * placed at scale 1: that proves each stamp page was built at its target's
 * displayed size, rotated pages included.
 */

const RUN_TIMEOUT = 60_000;

/** Each page's overlay placement matrix and the stamp text it draws. */
async function stampsOf(pdf: Uint8Array) {
  const run = await runQpdf({ "in.pdf": pdf }, [
    "--qdf",
    "--object-streams=disable",
    "--",
    "in.pdf",
    "out.pdf",
  ]);
  if (!run.out) throw new Error(run.output);
  const text = Buffer.from(run.out).toString("latin1");
  const pages = text.split(/%% Page \d+\n/).slice(1).length;
  const matrices = [...text.matchAll(/([-\d. ]+) cm\s*\n?\s*\/Fx\w* Do/g)].map(
    (m) => m[1].trim().split(/\s+/).map(Number),
  );
  const strings = [...text.matchAll(/\(([^()]*)\) Tj/g)].map((m) => m[1]);
  return { pages, matrices, strings, text };
}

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

  function expectUnscaled(matrices: number[][]) {
    for (const [a, b] of matrices) {
      expect(Math.hypot(a, b)).toBeCloseTo(1, 5);
    }
  }

  it(
    "numbers every page of a mixed document at its own size",
    async () => {
      await open("/tools/pdf/page-numbers", makeMixedPdf());
      expect(
        await page.getByText("First page reads “Page 1 of 3”").count(),
      ).toBe(1);
      await page.getByRole("button", { name: "Add page numbers" }).click();
      await waitForLive(/ready to download/);
      expect(await liveText()).toMatch(/Numbered 3 pages\./);
      await expect(
        page.getByRole("link", { name: "Download" }).getAttribute("download"),
      ).resolves.toBe("doc-numbered.pdf");

      const { pages, matrices, strings } = await stampsOf(await lastPdf());
      expect(pages).toBe(3);
      expect(matrices.length).toBeGreaterThanOrEqual(3);
      expectUnscaled(matrices);
      // The rotated page's stamp is turned to match it.
      expect(
        matrices.some((m) => m.slice(0, 4).join() === [0, 1, -1, 0].join()),
      ).toBe(true);
      for (const label of ["Page 1 of 3", "Page 2 of 3", "Page 3 of 3"]) {
        expect(strings).toContain(label);
      }
      // The original content is still there.
      for (const label of ["M1", "M2", "M3"]) expect(strings).toContain(label);
      expect(pageErrors).toEqual([]);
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
      await page.getByRole("button", { name: "Add page numbers" }).click();
      await waitForLive(/ready to download/);
      expect(await liveText()).toMatch(/Numbered 2 pages, leaving the first/);

      const { text, matrices } = await stampsOf(await lastPdf());
      // Parentheses are escaped and · is written as its WinAnsi byte, 267.
      expect(text).toContain("(Draft \\(v2\\) \\267 1) Tj");
      expect(text).toContain("(Draft \\(v2\\) \\267 2) Tj");
      expect(text).not.toContain("\\267 3) Tj");
      expectUnscaled(matrices);
    },
    RUN_TIMEOUT,
  );

  it(
    "refuses text the standard fonts cannot show",
    async () => {
      await open("/tools/pdf/page-numbers", makePdf("P", 1));
      await page.getByRole("combobox", { name: "Format" }).click();
      await page.getByRole("option", { name: "Custom…" }).click();
      await page.locator("#page-numbers-template").fill("Стр. {n}");
      expect(
        await page
          .getByText(/Western European \(Latin\) characters only\./)
          .count(),
      ).toBeGreaterThan(0);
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
      await open("/tools/pdf/watermark", makeMixedPdf());
      await page.locator("#watermark-text").fill("DRAFT");
      await page.getByRole("button", { name: "Add watermark" }).click();
      await waitForLive(/ready to download/);
      expect(await liveText()).toMatch(/Watermarked all 3 pages with “DRAFT”/);
      await expect(
        page.getByRole("link", { name: "Download" }).getAttribute("download"),
      ).resolves.toBe("doc-watermarked.pdf");

      const { matrices, strings, text } = await stampsOf(await lastPdf());
      expect(matrices.length).toBeGreaterThanOrEqual(3);
      expectUnscaled(matrices);
      expect(strings.filter((s) => s === "DRAFT")).toHaveLength(3);
      expect(text).toMatch(/\/ca 0\.3/);
      expect(pageErrors).toEqual([]);
    },
    RUN_TIMEOUT,
  );
});
