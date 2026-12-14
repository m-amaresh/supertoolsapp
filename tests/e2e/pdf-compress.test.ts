import type { Browser, Page } from "playwright-core";
import { chromium } from "playwright-core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { resolveChromiumPath } from "./chromium";
import { makePdf } from "./make-pdf";
import { type RunningServer, startProductionServer } from "./server";

/**
 * Drives the PDF compressor to a real result.
 *
 * `pdf-compress-engine.test.ts` proves qpdf accepts the arguments and that the
 * levels order by size. What only a browser proves is that the worker loads
 * under the production Content-Security-Policy, that its allowlist accepts
 * every argv the page builds, and that both result paths render: a smaller
 * file offered for download, and a file that came out no smaller offered
 * nothing.
 */

const ROUTE = "/tools/pdf/compress";

/** Generous: the first attempt pays for downloading and instantiating qpdf. */
const RUN_TIMEOUT = 60_000;

describe("pdf compress", () => {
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

  const liveText = (target: Page) =>
    target.evaluate(
      () => document.querySelector("[aria-live]")?.textContent ?? "",
    );

  async function run(name: string, buffer: Buffer, level: string) {
    await page.goto(`${server.baseUrl}${ROUTE}`, { waitUntil: "networkidle" });
    await page.getByRole("radio", { name: level }).click();
    await page
      .locator('input[type="file"]')
      .setInputFiles([{ name, mimeType: "application/pdf", buffer }]);
    await page.getByRole("button", { name: "Compress PDF" }).click();
    await page.waitForFunction(
      () => {
        const text = document.querySelector("[aria-live]")?.textContent ?? "";
        return text.length > 0 && !/please wait/i.test(text);
      },
      undefined,
      { timeout: RUN_TIMEOUT },
    );
  }

  for (const level of ["Lossless", "Balanced", "Strong"]) {
    it(
      `offers a smaller file at ${level}`,
      async () => {
        const input = makePdf("Some repetitive page text ", 40);
        await run("report.pdf", input, level);

        expect(await liveText(page)).toMatch(/% smaller/);
        const link = page.getByRole("link", { name: "Download" });
        await expect(link.getAttribute("download")).resolves.toBe(
          "report-compressed.pdf",
        );
      },
      RUN_TIMEOUT,
    );
  }

  it(
    "offers nothing when the output is no smaller",
    async () => {
      // One tiny page: the xref stream qpdf adds outweighs anything it saves.
      await run("tiny.pdf", makePdf("P", 1), "Lossless");

      expect(await liveText(page)).toMatch(/no smaller/i);
      await expect(
        page.getByRole("link", { name: "Download" }).count(),
      ).resolves.toBe(0);
      // With nothing to download, focus moves to the notice saying so.
      await expect
        .poll(() =>
          page.evaluate(() => document.activeElement?.textContent ?? ""),
        )
        .toMatch(/no smaller — keep your original/);
    },
    RUN_TIMEOUT,
  );

  it(
    "refuses a file that is not a PDF before starting the engine",
    async () => {
      await run("notes.pdf", Buffer.from("hello"), "Lossless");
      expect(await liveText(page)).toMatch(/not a PDF/i);
    },
    RUN_TIMEOUT,
  );
});
