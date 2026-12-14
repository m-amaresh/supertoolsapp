import type { Page } from "playwright-core";
import { beforeAll, describe, expect, it } from "vitest";
import { makePdf, makeTextlessPdf } from "./make-pdf";
import { blobsOfType } from "./pdf-helpers";
import { pdfToolPage, RUN_TIMEOUT } from "./pdf-tool-page";

/**
 * Drives PDF to Text to real results in Chromium, under the production CSP:
 * text with and without page markers, and a PDF with no text layer.
 */

const tool = pdfToolPage();
const { open, waitForLive, setFile } = tool;

describe("pdf to text", () => {
  let page: Page;
  beforeAll(() => {
    page = tool.page;
  });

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
