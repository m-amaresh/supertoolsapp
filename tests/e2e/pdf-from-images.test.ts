import { crc32 } from "node:zlib";
import type { Page } from "playwright-core";
import { beforeAll, describe, expect, it } from "vitest";
import { ENGINE } from "./browser";
import { blobsOfType, runQpdf } from "./pdf-helpers";
import { pdfToolPage, RUN_TIMEOUT } from "./pdf-tool-page";

/**
 * Drives Images to PDF to real results in Chromium, under the production
 * CSP: PDFs built from real browser-encoded images that qpdf checks clean,
 * EXIF orientation, damaged JPEGs refused, and image decoding kept within
 * its memory budget.
 */

function withExifAfterFrame(jpeg: Buffer, orientation: number): Buffer {
  const tiff = Buffer.from([
    0x4d,
    0x4d,
    0,
    42,
    0,
    0,
    0,
    8,
    0,
    1,
    0x01,
    0x12,
    0,
    3,
    0,
    0,
    0,
    1,
    0,
    orientation,
    0,
    0,
    0,
    0,
    0,
    0,
  ]);
  const payload = Buffer.concat([Buffer.from("Exif\0\0", "latin1"), tiff]);
  const length = payload.length + 2;
  const segment = Buffer.concat([
    Buffer.from([0xff, 0xe1, length >> 8, length & 255]),
    payload,
  ]);
  // Walk the segments to the end of the frame header.
  let at = 2;
  while (at < jpeg.length) {
    const marker = jpeg[at + 1];
    at += 2 + jpeg.readUInt16BE(at + 2);
    if (marker === 0xc0) break;
  }
  return Buffer.concat([jpeg.subarray(0, at), segment, jpeg.subarray(at)]);
}

function truncatedBeforeScan(jpeg: Buffer): Buffer {
  let at = 2;
  while (at < jpeg.length && jpeg[at + 1] !== 0xda) {
    at += 2 + jpeg.readUInt16BE(at + 2);
  }
  return jpeg.subarray(0, at);
}

const tool = pdfToolPage();
const { open, liveText, waitForLive, setFiles } = tool;

describe("pdf from images", () => {
  let page: Page;
  beforeAll(() => {
    page = tool.page;
  });

  /** Encode a solid 30 × 20 image in the browser, as JPEG or PNG. */
  async function browserImage(type: "image/jpeg" | "image/png") {
    const encoded = await page.evaluate(async (wanted) => {
      const canvas = document.createElement("canvas");
      canvas.width = 30;
      canvas.height = 20;
      const context = canvas.getContext("2d") as CanvasRenderingContext2D;
      context.fillStyle = "#3366cc";
      context.fillRect(0, 0, 30, 20);
      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, wanted),
      );
      const bytes = new Uint8Array(await (blob as Blob).arrayBuffer());
      let binary = "";
      for (const byte of bytes) binary += String.fromCharCode(byte);
      return btoa(binary);
    }, type);
    return Buffer.from(encoded, "base64");
  }

  it(
    "builds a PDF qpdf checks clean from a JPEG and a PNG",
    async () => {
      await open("/tools/pdf/from-images");
      const jpeg = await browserImage("image/jpeg");
      const png = await browserImage("image/png");

      await setFiles([
        { name: "photo.jpg", mimeType: "image/jpeg", buffer: jpeg },
        { name: "shot.png", mimeType: "image/png", buffer: png },
      ]);
      await waitForLive(/2 images queued/);

      await page.getByRole("button", { name: "Create PDF" }).click();
      await waitForLive(/ready to download/);
      await expect(
        page.getByRole("link", { name: "Download" }).getAttribute("download"),
      ).resolves.toBe("images.pdf");

      const [pdf] = (await blobsOfType(page, "application/pdf")).slice(-1);
      const text = pdf.toString("latin1");
      expect(text).toContain("/Count 2");
      // The JPEG went in untouched; the PNG was decoded and deflated.
      expect(text).toContain("/DCTDecode");
      expect(text).toContain("/FlateDecode");
      expect(pdf.includes(jpeg)).toBe(true);

      const check = await runQpdf({ "in.pdf": pdf }, [
        "--check",
        "--",
        "in.pdf",
      ]);
      expect(check.output).not.toMatch(/WARNING/i);
      expect(check.code).toBe(0);
    },
    RUN_TIMEOUT,
  );

  it(
    "turns a JPEG whose EXIF orientation follows its frame header",
    async () => {
      await open("/tools/pdf/from-images");
      const sideways = withExifAfterFrame(await browserImage("image/jpeg"), 6);

      await setFiles([
        { name: "phone.jpg", mimeType: "image/jpeg", buffer: sideways },
      ]);
      await waitForLive(/1 image queued/);
      await page.getByRole("button", { name: "Create PDF" }).click();
      await waitForLive(/ready to download/);

      const [pdf] = (await blobsOfType(page, "application/pdf")).slice(-1);
      // Decoded with its orientation applied, 30 × 20 becomes 20 × 30: a
      // portrait page of 15 × 22.5 pt at 96 px to the inch.
      expect(pdf.toString("latin1")).toContain("/MediaBox [0 0 15 22.5]");
      expect(pdf.includes(sideways)).toBe(false);
    },
    RUN_TIMEOUT,
  );

  it(
    "refuses a JPEG with no scan data despite its end marker",
    async () => {
      await open("/tools/pdf/from-images");
      const jpeg = await browserImage("image/jpeg");
      const sos = truncatedBeforeScan(jpeg).length;
      const cut = Buffer.concat([
        jpeg.subarray(0, sos + 2 + jpeg.readUInt16BE(sos + 2)),
        jpeg.subarray(-2),
      ]);
      await setFiles([
        { name: "cut.jpg", mimeType: "image/jpeg", buffer: cut },
      ]);
      await waitForLive(/1 image queued/);
      await page.getByRole("button", { name: "Create PDF" }).click();
      await waitForLive(/could not build the PDF/);
      expect(await liveText()).toMatch(/damaged or incomplete/);
      await expect(
        page.getByRole("link", { name: "Download" }).count(),
      ).resolves.toBe(0);
    },
    RUN_TIMEOUT,
  );
  it(
    "refuses a JPEG cut off partway through its image data",
    async () => {
      await open("/tools/pdf/from-images");
      // A photo-like gradient, so the scan carries real data to cut through.
      const encoded = await page.evaluate(async () => {
        const canvas = document.createElement("canvas");
        canvas.width = 400;
        canvas.height = 300;
        const context = canvas.getContext("2d") as CanvasRenderingContext2D;
        const gradient = context.createLinearGradient(0, 0, 400, 300);
        gradient.addColorStop(0, "#c33");
        gradient.addColorStop(1, "#36c");
        context.fillStyle = gradient;
        context.fillRect(0, 0, 400, 300);
        const blob = await new Promise<Blob | null>((resolve) =>
          canvas.toBlob(resolve, "image/jpeg"),
        );
        const bytes = new Uint8Array(await (blob as Blob).arrayBuffer());
        let binary = "";
        for (const byte of bytes) binary += String.fromCharCode(byte);
        return btoa(binary);
      });
      const jpeg = Buffer.from(encoded, "base64");
      const scanStart = truncatedBeforeScan(jpeg).length;
      // Halfway through the scan: the lower part of the picture is gone. A
      // decoder would paint it grey and report success.
      const cut = jpeg.subarray(0, Math.floor((scanStart + jpeg.length) / 2));
      await setFiles([
        { name: "half.jpg", mimeType: "image/jpeg", buffer: cut },
      ]);
      await waitForLive(/1 image queued/);
      await page.getByRole("button", { name: "Create PDF" }).click();
      await waitForLive(/could not build the PDF/);
      expect(await liveText()).toMatch(/looks cut off/);
      await expect(
        page.getByRole("link", { name: "Download" }).count(),
      ).resolves.toBe(0);
    },
    RUN_TIMEOUT,
  );

  it(
    "never allocates an over-budget bitmap for an EXIF-rotated PNG",
    async () => {
      await open("/tools/pdf/from-images");
      // Record the size of every bitmap the page asks the browser for.
      await page.evaluate(() => {
        const original = window.createImageBitmap;
        const sizes: number[][] = [];
        Object.assign(window, { bitmapSizes: sizes });
        window.createImageBitmap = (async (
          ...args: Parameters<typeof original>
        ) => {
          const bitmap = await original(...args);
          sizes.push([bitmap.width, bitmap.height]);
          return bitmap;
        }) as typeof original;
      });
      // 6000 × 3000 (18 MP) stored landscape, with an eXIf chunk saying
      // "rotate 90°": it decodes portrait, 3000 × 6000.
      const encoded = await page.evaluate(async () => {
        const canvas = document.createElement("canvas");
        canvas.width = 6000;
        canvas.height = 3000;
        const context = canvas.getContext("2d") as CanvasRenderingContext2D;
        context.fillStyle = "#5588aa";
        context.fillRect(0, 0, 6000, 3000);
        const blob = await new Promise<Blob | null>((resolve) =>
          canvas.toBlob(resolve, "image/png"),
        );
        const bytes = new Uint8Array(await (blob as Blob).arrayBuffer());
        let binary = "";
        for (const byte of bytes) binary += String.fromCharCode(byte);
        return btoa(binary);
      });
      const png = Buffer.from(encoded, "base64");
      const tiff = Buffer.from([
        0x4d, 0x4d, 0, 42, 0, 0, 0, 8, 0, 1, 0x01, 0x12, 0, 3, 0, 0, 0, 1, 0, 6,
        0, 0, 0, 0, 0, 0,
      ]);
      const type = Buffer.from("eXIf", "latin1");
      const length = Buffer.alloc(4);
      length.writeUInt32BE(tiff.length);
      const crc = Buffer.alloc(4);
      crc.writeUInt32BE(crc32(Buffer.concat([type, tiff])));
      const rotated = Buffer.concat([
        png.subarray(0, 33),
        length,
        type,
        tiff,
        crc,
        png.subarray(33),
      ]);

      await setFiles([
        { name: "rotated.png", mimeType: "image/png", buffer: rotated },
      ]);
      await waitForLive(/1 image queued/);
      await page.getByRole("button", { name: "Create PDF" }).click();
      await waitForLive(/ready to download/);

      const sizes = await page.evaluate(
        () => (window as unknown as { bitmapSizes: number[][] }).bitmapSizes,
      );
      expect(sizes.length).toBeGreaterThan(0);
      for (const [width, height] of sizes) {
        expect(width * height).toBeLessThanOrEqual(16_000_000 * 1.01);
      }

      // Scaled to the budget: about 2828 × 5656. Chromium and Firefox apply
      // the PNG's eXIf rotation, so the page is portrait. Playwright's WebKit
      // (the Linux GTK/WPE port, with its own image decoders) ignores eXIf
      // in PNGs, so it stays landscape there; whether Safari on macOS and
      // iOS, which decodes with ImageIO, does the same is not yet checked.
      const [pdf] = (await blobsOfType(page, "application/pdf")).slice(-1);
      const size = /\/Width (\d+) \/Height (\d+)/.exec(pdf.toString("latin1"));
      const [width, height] = [Number(size?.[1]), Number(size?.[2])];
      const [short, long] =
        ENGINE === "webkit" ? [height, width] : [width, height];
      expect(long).toBeGreaterThan(short);
      expect(short).toBeGreaterThanOrEqual(2820);
      expect(width * height).toBeLessThanOrEqual(16_000_000 * 1.01);
    },
    RUN_TIMEOUT,
  );

  it(
    "scales a wide image to the canvas budget, not a fraction of it",
    async () => {
      await open("/tools/pdf/from-images");
      // 12000 × 3000 is 36 MP: over the 16 MP canvas budget, under the
      // 50 MP decode limit. Scaled to the budget it is 8000 × 2000.
      const encoded = await page.evaluate(async () => {
        const canvas = document.createElement("canvas");
        canvas.width = 12000;
        canvas.height = 3000;
        const context = canvas.getContext("2d") as CanvasRenderingContext2D;
        context.fillStyle = "#5588aa";
        context.fillRect(0, 0, 12000, 3000);
        const blob = await new Promise<Blob | null>((resolve) =>
          canvas.toBlob(resolve, "image/png"),
        );
        const bytes = new Uint8Array(await (blob as Blob).arrayBuffer());
        let binary = "";
        for (const byte of bytes) binary += String.fromCharCode(byte);
        return btoa(binary);
      });
      await setFiles([
        {
          name: "pano.png",
          mimeType: "image/png",
          buffer: Buffer.from(encoded, "base64"),
        },
      ]);
      await waitForLive(/1 image queued/);
      await page.getByRole("button", { name: "Create PDF" }).click();
      await waitForLive(/ready to download/);

      const [pdf] = (await blobsOfType(page, "application/pdf")).slice(-1);
      const size = /\/Width (\d+) \/Height (\d+)/.exec(pdf.toString("latin1"));
      const [width, height] = [Number(size?.[1]), Number(size?.[2])];
      expect(width).toBeGreaterThanOrEqual(7990);
      expect(width).toBeLessThanOrEqual(8000);
      expect(width * height).toBeLessThanOrEqual(16_000_000 * 1.01);
    },
    RUN_TIMEOUT,
  );

  it(
    "rejects an oversized raster before creating a thumbnail or decoding",
    async () => {
      await open("/tools/pdf/from-images");
      const png = await browserImage("image/png");
      png.writeUInt32BE(9000, 16);
      png.writeUInt32BE(9000, 20);
      png.writeUInt32BE(crc32(png.subarray(12, 29)), 29);
      await setFiles([
        { name: "large.png", mimeType: "image/png", buffer: png },
      ]);
      await waitForLive(/1 image queued/);
      await page.getByRole("button", { name: "Create PDF" }).click();
      await waitForLive(/more than the 50 megapixels/);
      expect(await page.locator('[data-slot="image-queue"] img').count()).toBe(
        0,
      );
    },
    RUN_TIMEOUT,
  );

  it(
    "waits for an abandoned image decode before starting a replacement",
    async () => {
      await open("/tools/pdf/from-images");
      const png = await browserImage("image/png");
      await page.evaluate(() => {
        const original = window.createImageBitmap;
        const firstDecode = new Promise<void>((resolve) => {
          Object.assign(window, { releaseBitmap: resolve, bitmapCalls: 0 });
        });
        const instrumented = window as unknown as Window & {
          bitmapCalls: number;
        };
        window.createImageBitmap = (async (
          ...args: Parameters<typeof original>
        ) => {
          instrumented.bitmapCalls += 1;
          if (instrumented.bitmapCalls === 1) await firstDecode;
          return original(...args);
        }) as typeof original;
      });
      try {
        await setFiles([
          { name: "scan.png", mimeType: "image/png", buffer: png },
        ]);
        const create = page.getByRole("button", { name: "Create PDF" });
        await create.click();
        await page.waitForFunction(
          () =>
            (window as unknown as Window & { bitmapCalls: number })
              .bitmapCalls === 1,
        );
        await page.getByRole("radio", { name: "A4" }).click();
        await create.click();
        await waitForLive(/adding image/);
        // Leave time for a second header read to finish while decode 1 is held.
        await page.waitForTimeout(200);
        expect(
          await page.evaluate(
            () =>
              (window as unknown as Window & { bitmapCalls: number })
                .bitmapCalls,
          ),
        ).toBe(1);
      } finally {
        await page.evaluate(() =>
          (
            window as unknown as Window & { releaseBitmap: () => void }
          ).releaseBitmap(),
        );
      }
      await waitForLive(/ready to download/);
      expect(
        await page.evaluate(
          () =>
            (window as unknown as Window & { bitmapCalls: number }).bitmapCalls,
        ),
      ).toBe(2);
    },
    RUN_TIMEOUT,
  );
});
