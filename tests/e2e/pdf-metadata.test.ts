import type { Page } from "playwright-core";
import { beforeAll, describe, expect, it } from "vitest";
import { makeTaggedPdf } from "./make-pdf";
import { blobsOfType, qdfPages, runQpdf } from "./pdf-helpers";
import { pdfToolPage, RUN_TIMEOUT } from "./pdf-tool-page";

/**
 * Drives the metadata remover to a real result in Chromium, under the
 * production CSP: every field is listed first, and none is left in the
 * output, in its raw bytes or its uncompressed form.
 */

const tool = pdfToolPage();
const { open, waitForLive, setFiles } = tool;

describe("pdf metadata", () => {
  let page: Page;
  beforeAll(() => {
    page = tool.page;
  });

  it(
    "shows every metadata field, then removes them all",
    async () => {
      await open("/tools/pdf/metadata");
      await setFiles([
        {
          name: "plan.pdf",
          mimeType: "application/pdf",
          buffer: makeTaggedPdf(true),
        },
      ]);
      await waitForLive(/metadata fields found/);

      const table = await page
        .locator('[data-slot="pdf-metadata-fields"]')
        .textContent();
      expect(table).toContain("Jane Doe");
      expect(table).toContain("Secret plan");
      expect(table).toContain("Modified");
      // A custom Info key, which pdf.js returns in a Map.
      expect(table).toContain("Department");
      // The XMP packet is read as well as the Info dictionary.
      expect(table).toContain("dc:creator");

      await page.getByRole("button", { name: "Remove metadata" }).click();
      await waitForLive(/ready to download/);

      const [pdf] = (await blobsOfType(page, "application/pdf")).slice(-1);
      const pages = await qdfPages(pdf);
      expect(pages).toHaveLength(2);
      expect(pages[0]).toContain("/Type /Page");
      // Raw bytes and the uncompressed QDF form, so nothing hides in a stream.
      const whole = Buffer.from(pdf).toString("latin1") + pages.join("");
      for (const leftover of [
        "Jane Doe",
        "Secret plan",
        "Legal",
        "ModDate",
        "xmpmeta",
      ]) {
        expect(whole).not.toContain(leftover);
      }
      const check = await runQpdf({ "in.pdf": pdf }, [
        "--check",
        "--",
        "in.pdf",
      ]);
      expect(check.code).toBe(0);

      // Only the top-level entry goes. The fixture's nested /Auxiliary /Info
      // points at a page; it must survive, and that page with it.
      const trailer = (
        await runQpdf({ "in.pdf": pdf }, [
          "--show-object=trailer",
          "--",
          "in.pdf",
        ])
      ).output;
      expect(trailer).toMatch(/\/Auxiliary << \/Info \d+ 0 R >>/);
      expect(trailer.replace(/\/Auxiliary << [^>]* >>/, "")).not.toContain(
        "/Info",
      );
    },
    RUN_TIMEOUT,
  );
});
