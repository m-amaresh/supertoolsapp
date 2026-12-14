import { readFile } from "node:fs/promises";
import JSZip from "jszip";
import type { Page } from "playwright-core";
import { beforeAll, describe, expect, it } from "vitest";
import { makeCjkPdf, makePdf } from "./make-pdf";
import { blobsOfType } from "./pdf-helpers";
import { pdfToolPage, RUN_TIMEOUT } from "./pdf-tool-page";

/**
 * Drives PDF to Image to real results in Chromium, under the production
 * CSP: images with ink on them and their resolution recorded, a ZIP that
 * waits for an abandoned one, and a CJK font's CMap fetched before drawing.
 */

async function pngInk(page: Page) {
  return page.evaluate(async () => {
    const blobs = (window as unknown as { __blobs: Blob[] }).__blobs;
    const counts: number[] = [];
    for (const blob of blobs.filter((b) => b.type === "image/png")) {
      const bitmap = await createImageBitmap(blob);
      const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
      const context = canvas.getContext(
        "2d",
      ) as OffscreenCanvasRenderingContext2D;
      context.drawImage(bitmap, 0, 0);
      const { data } = context.getImageData(0, 0, bitmap.width, bitmap.height);
      let dark = 0;
      for (let i = 0; i < data.length; i += 4) {
        if (data[i] < 100) dark += 1;
      }
      counts.push(dark);
    }
    return counts;
  });
}

const tool = pdfToolPage();
const { open, waitForLive, setFiles } = tool;

describe("pdf to image", () => {
  let page: Page;
  beforeAll(() => {
    page = tool.page;
  });

  it(
    "renders pages to PNGs with ink on them and their resolution recorded",
    async () => {
      await open("/tools/pdf/to-image");
      await setFiles([
        {
          name: "deck.pdf",
          mimeType: "application/pdf",
          buffer: makePdf("S", 3),
        },
      ]);
      await waitForLive(/3 pages/);
      await page.getByRole("radio", { name: "72 DPI" }).click();
      await page.locator("#pdf-image-range").fill("1,3");

      await page.getByRole("button", { name: "Convert to images" }).click();
      await waitForLive(/2 images ready/);

      const names = await page
        .locator('[data-slot="pdf-image-results"] a[download]')
        .evaluateAll((links) =>
          links.map((link) => link.getAttribute("download")),
        );
      expect(names).toEqual(["deck-page-1.png", "deck-page-3.png"]);

      const pngs = await blobsOfType(page, "image/png");
      expect(pngs).toHaveLength(2);
      for (const png of pngs) {
        // makePdf pages are 200 pt square: 200 px at 72 DPI.
        expect(png.readUInt32BE(16)).toBe(200);
        // pHYs right after IHDR: 72 DPI is 2835 pixels per metre.
        expect(png.subarray(37, 41).toString("latin1")).toBe("pHYs");
        expect(png.readUInt32BE(41)).toBe(2835);
      }

      // Each page carries a line of black text; a blank render would not.
      const inked = await pngInk(page);
      expect(inked).toHaveLength(2);
      for (const dark of inked) expect(dark).toBeGreaterThan(50);

      const [download] = await Promise.all([
        page.waitForEvent("download"),
        page.getByRole("button", { name: "Download all as ZIP" }).click(),
      ]);
      expect(download.suggestedFilename()).toBe("deck-images.zip");
      const zip = await JSZip.loadAsync(await readFile(await download.path()));
      expect(Object.keys(zip.files).sort()).toEqual([
        "deck-page-1.png",
        "deck-page-3.png",
      ]);
    },
    RUN_TIMEOUT,
  );

  it(
    "waits for an abandoned ZIP before rendering a replacement",
    async () => {
      await open("/tools/pdf/to-image");
      await setFiles([
        {
          name: "deck.pdf",
          mimeType: "application/pdf",
          buffer: makePdf("S", 2),
        },
      ]);
      const convert = page.getByRole("button", { name: "Convert to images" });
      await convert.click();
      await waitForLive(/2 images ready/);

      await page.evaluate(() => {
        const original = Blob.prototype.arrayBuffer;
        const blobs = (window as unknown as { __blobs: Blob[] }).__blobs;
        const originalImages = new Set(
          blobs.filter((blob) => blob.type === "image/png"),
        );
        const pending: (() => void)[] = [];
        Blob.prototype.arrayBuffer = async function () {
          if (originalImages.has(this)) {
            await new Promise<void>((resolve) => pending.push(resolve));
          }
          return original.call(this);
        };
        Object.assign(window, {
          pendingZipReads: pending,
          releaseZip: () => {
            Blob.prototype.arrayBuffer = original;
            for (const release of pending) release();
          },
        });
      });
      try {
        await page.getByRole("button", { name: "Download all as ZIP" }).click();
        await page.waitForFunction(
          () =>
            (window as unknown as { pendingZipReads: unknown[] })
              .pendingZipReads.length > 0,
        );
        await page.getByRole("radio", { name: "72 DPI" }).click();
        await convert.click();
        await page.waitForTimeout(200);
        const count = await page.evaluate(
          () =>
            (window as unknown as { __blobs: Blob[] }).__blobs.filter(
              (blob) => blob.type === "image/png",
            ).length,
        );
        expect(count).toBe(2);
      } finally {
        await page.evaluate(() =>
          (window as unknown as { releaseZip: () => void }).releaseZip(),
        );
      }

      await waitForLive(/2 images ready/);
      expect(await blobsOfType(page, "image/png")).toHaveLength(4);
      expect(await blobsOfType(page, "application/zip")).toHaveLength(0);
    },
    RUN_TIMEOUT,
  );

  it(
    "fetches the CMap a CJK font needs before drawing it",
    async () => {
      const cmaps: { url: string; status: number }[] = [];
      const listener = (response: {
        url: () => string;
        status: () => number;
      }) => {
        if (response.url().includes("/pdfjs/cmaps/")) {
          cmaps.push({ url: response.url(), status: response.status() });
        }
      };
      page.on("response", listener);
      try {
        await open("/tools/pdf/to-image");
        await setFiles([
          { name: "jp.pdf", mimeType: "application/pdf", buffer: makeCjkPdf() },
        ]);
        await waitForLive(/1 page/);
        await page.getByRole("button", { name: "Convert to images" }).click();
        await waitForLive(/1 image ready/);
      } finally {
        page.off("response", listener);
      }
      const inked = await pngInk(page);
      expect(inked).toHaveLength(1);
      expect(inked[0]).toBeGreaterThan(50);
      expect(cmaps.some((r) => r.url.endsWith("/90ms-RKSJ-H.bcmap"))).toBe(
        true,
      );
      for (const response of cmaps) expect(response.status).toBe(200);
    },
    RUN_TIMEOUT,
  );
});
