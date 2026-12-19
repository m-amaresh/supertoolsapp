import { describe, expect, it } from "vitest";
import { makePdf } from "./make-pdf";
import { pdfToolPage } from "./pdf-tool-page";

/**
 * Every tool that takes one PDF shows the chosen file in the same field:
 * its header (Replace, Clear), the drop zone and the file's name and size.
 * A long file name must wrap inside the card on a narrow phone, and Clear
 * must empty the field and return focus to the chooser, on every page.
 */

const SINGLE_PDF_TOOLS = [
  "compress",
  "encrypt",
  "flatten",
  "metadata",
  "organize",
  "page-numbers",
  "rotate",
  "split",
  "to-image",
  "to-text",
  "unlock",
  "watermark",
];

const LONG_NAME = `${"quarterly-financial-statement-".repeat(6)}final.pdf`;

describe("single-PDF file field", () => {
  const tool = pdfToolPage();

  it.each(SINGLE_PDF_TOOLS)(
    "%s keeps a long file name inside the card at 320px",
    async (slug) => {
      await tool.page.setViewportSize({ width: 320, height: 800 });
      await tool.open(`/tools/pdf/${slug}`);
      await tool.setFile(LONG_NAME, makePdf("W", 2));
      const name = tool.page.getByText(LONG_NAME, { exact: true });
      await name.waitFor();

      const overflow = await tool.page.evaluate(() => {
        const card = document.querySelector('[data-slot="card"]');
        if (!card) return ["no tool card"];
        const edge = card.getBoundingClientRect().right;
        const out: string[] = [];
        for (const el of card.querySelectorAll<HTMLElement>("*")) {
          const box = el.getBoundingClientRect();
          if (box.width > 0 && box.right > edge + 1) {
            out.push(
              `${el.tagName.toLowerCase()} ends ${Math.round(box.right - edge)}px past the card`,
            );
          }
        }
        return out;
      });
      expect(overflow, `${slug}: content past the card edge`).toEqual([]);
      expect(
        await tool.page.evaluate(
          () => document.documentElement.scrollWidth <= window.innerWidth,
        ),
        `${slug}: the page scrolls sideways`,
      ).toBe(true);
    },
    60_000,
  );

  it.each(SINGLE_PDF_TOOLS)(
    "%s clears the file and returns focus to the chooser",
    async (slug) => {
      await tool.page.setViewportSize({ width: 1280, height: 1000 });
      await tool.open(`/tools/pdf/${slug}`);
      await tool.setFile("short.pdf", makePdf("W", 1));
      await tool.page.getByText("short.pdf", { exact: true }).waitFor();
      await tool.page
        .locator('[data-slot="field-header"]')
        .first()
        .getByRole("button", { name: "Clear", exact: true })
        .click();
      await expect
        .poll(() => tool.page.getByText("short.pdf", { exact: true }).count())
        .toBe(0);
      await expect
        .poll(() =>
          tool.page.evaluate(() =>
            document.activeElement?.textContent?.trim().toLowerCase(),
          ),
        )
        .toMatch(/choose a/);
      expect(tool.pageErrors).toEqual([]);
    },
    60_000,
  );
});
