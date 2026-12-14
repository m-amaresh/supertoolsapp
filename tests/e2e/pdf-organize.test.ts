import type { Page } from "playwright-core";
import { beforeAll, describe, expect, it } from "vitest";
import { makePdf } from "./make-pdf";
import { runQpdf } from "./pdf-helpers";
import { pdfToolPage, RUN_TIMEOUT } from "./pdf-tool-page";

/**
 * Drives the page organizer to a real result in Chromium, under the
 * production CSP, and reads the order and rotation of the pages it wrote
 * with the real qpdf.
 */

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

const tool = pdfToolPage();
const { open, liveText, waitForLive, setFile, lastPdf, pageErrors } = tool;

describe("pdf organize", () => {
  let page: Page;
  beforeAll(() => {
    page = tool.page;
  });

  it(
    "reorders, duplicates, rotates and deletes pages exactly as shown",
    async () => {
      await open("/tools/pdf/organize");
      await setFile("deck.pdf", makePdf("P", 3));
      const cards = page.locator('[data-slot="organize-grid"] > li');
      await expect.poll(() => cards.count(), { timeout: RUN_TIMEOUT }).toBe(3);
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
      expect(await pagesOf(await lastPdf())).toEqual(["P3@0", "P2@0", "P2@90"]);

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
