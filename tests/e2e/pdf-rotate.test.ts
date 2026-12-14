import type { Page } from "playwright-core";
import { beforeAll, describe, expect, it } from "vitest";
import { makePdf } from "./make-pdf";
import { blobsOfType, qdfPages } from "./pdf-helpers";
import { pdfToolPage, RUN_TIMEOUT } from "./pdf-tool-page";

/**
 * Drives the rotator to a real result in Chromium, under the production
 * CSP, and checks with the real qpdf that only the page named was turned.
 */

const tool = pdfToolPage();
const { open, liveText, waitForLive, setFiles } = tool;

describe("pdf rotate", () => {
  let page: Page;
  beforeAll(() => {
    page = tool.page;
  });

  it(
    "rotates only the page named, adding to its rotation",
    async () => {
      await open("/tools/pdf/rotate");
      await setFiles([
        {
          name: "scan.pdf",
          mimeType: "application/pdf",
          buffer: makePdf("P", 3),
        },
      ]);
      await waitForLive(/3 pages/);

      await page.getByRole("radio", { name: "Some pages" }).click();
      await page.locator("#pdf-rotate-range").fill("2");
      const lit = await page
        .locator('[data-slot="pdf-page-preview"] li[data-selected="true"]')
        .evaluateAll((items) =>
          items.map((item) => item.getAttribute("data-page")),
        );
      expect(lit).toEqual(["2"]);

      await page.getByRole("button", { name: "Rotate PDF" }).click();
      await waitForLive(/ready to download/);
      expect(await liveText()).toMatch(/1 page turned 90° clockwise/);
      await expect(
        page.getByRole("link", { name: "Download" }).getAttribute("download"),
      ).resolves.toBe("scan-rotated.pdf");

      const [pdf] = (await blobsOfType(page, "application/pdf")).slice(-1);
      const pages = await qdfPages(pdf);
      expect(pages.map((text) => /\/Rotate 90\b/.test(text))).toEqual([
        false,
        true,
        false,
      ]);
    },
    RUN_TIMEOUT,
  );
});
