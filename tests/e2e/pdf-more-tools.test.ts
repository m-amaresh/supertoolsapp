import { readFile } from "node:fs/promises";
import { crc32 } from "node:zlib";
import JSZip from "jszip";
import type { Browser, Page } from "playwright-core";
import { chromium } from "playwright-core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { resolveChromiumPath } from "./chromium";
import { makeCjkPdf, makePdf, makeTaggedPdf } from "./make-pdf";
import { blobsOfType, qdfPages, recordBlobs, runQpdf } from "./pdf-helpers";
import { type RunningServer, startProductionServer } from "./server";

/**
 * Drives the rotator, the PDF-to-image and image-to-PDF converters and the
 * metadata remover to real results in Chromium, under the production CSP.
 *
 * Each is listed as `cannotDrive` in `fixtures.ts`, which only types text.
 * Engine-level contracts are in `pdf-more-engine.test.ts`, and the worker and
 * encryption policies in `pdf-policy.test.ts`. What is proved here is the
 * output itself: the right page turned, every metadata field gone, images
 * with ink on them and their resolution recorded, and PDFs built from real
 * browser-encoded images that qpdf checks clean.
 */

const RUN_TIMEOUT = 60_000;

/** Insert an APP1 Exif segment carrying `orientation` right after SOF0. */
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

/** Cut a JPEG off just before its first scan: headers, no image data. */
function truncatedBeforeScan(jpeg: Buffer): Buffer {
  let at = 2;
  while (at < jpeg.length && jpeg[at + 1] !== 0xda) {
    at += 2 + jpeg.readUInt16BE(at + 2);
  }
  return jpeg.subarray(0, at);
}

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

describe("more pdf tools", () => {
  let server: RunningServer;
  let browser: Browser;
  let page: Page;

  beforeAll(async () => {
    server = await startProductionServer();
    browser = await chromium.launch({ executablePath: resolveChromiumPath() });
    const context = await browser.newContext({
      viewport: { width: 1280, height: 1000 },
      acceptDownloads: true,
    });
    await recordBlobs(context);
    page = await context.newPage();
  }, 120_000);

  afterAll(async () => {
    await browser?.close();
    await server?.stop();
  });

  const liveText = () =>
    page.evaluate(
      () => document.querySelector("[aria-live]")?.textContent ?? "",
    );

  /** Wait until the live region says something matching `pattern`. */
  async function waitForLive(pattern: RegExp) {
    await page.waitForFunction(
      (source) =>
        new RegExp(source, "i").test(
          document.querySelector("[aria-live]")?.textContent ?? "",
        ),
      pattern.source,
      { timeout: RUN_TIMEOUT },
    );
  }

  async function open(route: string) {
    await page.goto(`${server.baseUrl}${route}`, { waitUntil: "networkidle" });
  }

  async function setFiles(
    files: { name: string; mimeType: string; buffer: Buffer | Uint8Array }[],
  ) {
    await page
      .locator('input[type="file"]')
      .setInputFiles(
        files.map((file) => ({ ...file, buffer: Buffer.from(file.buffer) })),
      );
  }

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

      // Portrait, and scaled to the budget: about 2828 × 5656.
      const [pdf] = (await blobsOfType(page, "application/pdf")).slice(-1);
      const size = /\/Width (\d+) \/Height (\d+)/.exec(pdf.toString("latin1"));
      const [width, height] = [Number(size?.[1]), Number(size?.[2])];
      expect(height).toBeGreaterThan(width);
      expect(width).toBeGreaterThanOrEqual(2820);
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
