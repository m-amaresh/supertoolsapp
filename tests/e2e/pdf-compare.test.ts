import type { Page } from "playwright-core";
import { beforeAll, describe, expect, it } from "vitest";
import { makePdf } from "./make-pdf";
import { pdfToolPage, RUN_TIMEOUT } from "./pdf-tool-page";

/**
 * Drives the PDF comparer to real results in Chromium, under the
 * production CSP: added text found across page breaks, and identical text
 * reported as such.
 */

const tool = pdfToolPage();
const { open, liveText, waitForLive, setFile, pageErrors } = tool;

describe("pdf compare", () => {
  let page: Page;
  beforeAll(() => {
    page = tool.page;
  });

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
