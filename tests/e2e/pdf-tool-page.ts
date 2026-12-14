import type { Browser, Page } from "playwright-core";
import { chromium } from "playwright-core";
import { afterAll, beforeAll } from "vitest";

import { resolveChromiumPath } from "./chromium";
import { blobsOfType, recordBlobs } from "./pdf-helpers";
import { type RunningServer, startProductionServer } from "./server";

/** Long enough for the real qpdf engine on a slow runner. */
export const RUN_TIMEOUT = 60_000;

/**
 * One production server and one Chromium page for a PDF tool's test file,
 * with the helpers those tests share. Call it at the top of the file: it
 * registers the file's beforeAll and afterAll.
 *
 * `page` exists only once beforeAll has run, so read it inside a test (or
 * a later beforeAll), not at the top of the file.
 */
export function pdfToolPage() {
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
    // Every blob the page creates, so a test can read the file it offered.
    await recordBlobs(context);
    page = await context.newPage();
    page.on("pageerror", (e) => pageErrors.push(e.message));
  }, 120_000);

  afterAll(async () => {
    await browser?.close();
    await server?.stop();
  });

  return {
    get page() {
      return page;
    },
    /** Uncaught errors the page has thrown so far. */
    pageErrors,

    async open(route: string) {
      await page.goto(`${server.baseUrl}${route}`, {
        waitUntil: "networkidle",
      });
    },

    /** What the tool's live region says now. */
    liveText() {
      return page.evaluate(
        () => document.querySelector("[aria-live]")?.textContent ?? "",
      );
    },

    /** Wait until the live region says something matching `pattern`. */
    async waitForLive(pattern: RegExp) {
      await page.waitForFunction(
        (source) =>
          new RegExp(source, "i").test(
            document.querySelector("[aria-live]")?.textContent ?? "",
          ),
        pattern.source,
        { timeout: RUN_TIMEOUT },
      );
    },

    /** Set one PDF on the page's `index`-th file input. */
    async setFile(name: string, buffer: Uint8Array, index = 0) {
      await page
        .locator('input[type="file"]')
        .nth(index)
        .setInputFiles([
          { name, mimeType: "application/pdf", buffer: Buffer.from(buffer) },
        ]);
    },

    /** Set any files on the page's first file input. */
    async setFiles(
      files: { name: string; mimeType: string; buffer: Buffer | Uint8Array }[],
    ) {
      await page
        .locator('input[type="file"]')
        .setInputFiles(
          files.map((file) => ({ ...file, buffer: Buffer.from(file.buffer) })),
        );
    },

    /** The last PDF the page offered for download. */
    async lastPdf() {
      const [pdf] = (await blobsOfType(page, "application/pdf")).slice(-1);
      return pdf;
    },
  };
}
