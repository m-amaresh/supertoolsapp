import { createRequire } from "node:module";
import type { Browser, BrowserContext, Page } from "playwright-core";
import { chromium } from "playwright-core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { resolveChromiumPath } from "./chromium";
import { makePdf, makeTaggedPdf } from "./make-pdf";
import { type RunningServer, startProductionServer } from "./server";

/**
 * Drives the rotator, the PDF-to-image and image-to-PDF converters and the
 * metadata remover to real results in Chromium, under the production CSP.
 *
 * Each is listed as `cannotDrive` in `fixtures.ts`, which only types text.
 * The engine-level contracts are in `pdf-more-engine.test.ts`; what is only
 * provable here is that the shared transform worker accepts each tool's argv,
 * that pdf.js renders and reads metadata on the page, and that the PDF built
 * from real browser-encoded JPEG and PNG files is one qpdf checks clean.
 */

const RUN_TIMEOUT = 60_000;
const require = createRequire(import.meta.url);

/** Records every Blob handed to URL.createObjectURL; see pdf-split.test.ts. */
async function recordBlobs(context: BrowserContext): Promise<void> {
  await context.addInitScript(() => {
    const store: Blob[] = [];
    (window as unknown as { __blobs: Blob[] }).__blobs = store;
    const original = URL.createObjectURL;
    URL.createObjectURL = function record(object: Blob | MediaSource) {
      if (object instanceof Blob) store.push(object);
      return original.call(URL, object);
    };
  });
}

/** Recorded Blobs of one MIME type, oldest first, as buffers. */
async function blobsOfType(target: Page, type: string): Promise<Buffer[]> {
  const encoded = await target.evaluate(async (wanted) => {
    const blobs = (window as unknown as { __blobs?: Blob[] }).__blobs ?? [];
    const out: string[] = [];
    for (const blob of blobs) {
      if (blob.type !== wanted) continue;
      const bytes = new Uint8Array(await blob.arrayBuffer());
      let binary = "";
      for (const byte of bytes) binary += String.fromCharCode(byte);
      out.push(btoa(binary));
    }
    return out;
  }, type);
  return encoded.map((value) => Buffer.from(value, "base64"));
}

/** `qpdf --check` in Node against bytes the page produced. */
async function qpdfCheck(pdf: Buffer): Promise<{ code: number; out: string }> {
  const initQpdf = require("@neslinesli93/qpdf-wasm");
  const captured: string[] = [];
  const realLog = console.log;
  const realError = console.error;
  console.log = (...parts: unknown[]) => {
    captured.push(parts.map(String).join(" "));
  };
  console.error = console.log;
  try {
    const engine = await initQpdf({ noInitialRun: true });
    captured.length = 0;
    engine.FS.writeFile("in.pdf", new Uint8Array(pdf));
    const code = engine.callMain(["--check", "--", "in.pdf"]);
    return { code, out: captured.join("\n") };
  } finally {
    console.log = realLog;
    console.error = realError;
  }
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

  async function setPdf(name: string, buffer: Buffer | Uint8Array) {
    await page
      .locator('input[type="file"]')
      .setInputFiles([
        { name, mimeType: "application/pdf", buffer: Buffer.from(buffer) },
      ]);
  }

  it(
    "rotates only the pages named, adding to their rotation",
    async () => {
      await open("/tools/pdf/rotate");
      await setPdf("scan.pdf", makePdf("P", 3));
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
      expect(pdf.toString("latin1").match(/\/Rotate \d+/g)).toEqual([
        "/Rotate 90",
      ]);
    },
    RUN_TIMEOUT,
  );

  it(
    "shows a PDF's metadata, then removes it",
    async () => {
      await open("/tools/pdf/metadata");
      await setPdf("plan.pdf", makeTaggedPdf());
      await waitForLive(/metadata field/);

      const table = page.locator('[data-slot="pdf-metadata-fields"]');
      await expect(table.textContent()).resolves.toContain("Jane Doe");
      await expect(table.textContent()).resolves.toContain("Secret plan");
      // The XMP packet is read as well as the Info dictionary.
      await expect(table.textContent()).resolves.toContain("dc:creator");

      await page.getByRole("button", { name: "Remove metadata" }).click();
      await waitForLive(/ready to download/);
      expect(await liveText()).toMatch(/Removed \d+ metadata fields/);

      const [pdf] = (await blobsOfType(page, "application/pdf")).slice(-1);
      const text = pdf.toString("latin1");
      expect(text).not.toContain("Jane Doe");
      expect(text).not.toContain("Secret plan");
    },
    RUN_TIMEOUT,
  );

  it(
    "renders each page to a PNG",
    async () => {
      await open("/tools/pdf/to-image");
      await setPdf("deck.pdf", makePdf("S", 3));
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
        expect(png.subarray(0, 8)).toEqual(
          Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
        );
        // makePdf pages are 200 pt square: 200 px at 72 DPI.
        expect(png.readUInt32BE(16)).toBe(200);
        expect(png.readUInt32BE(20)).toBe(200);
      }
      await expect(
        page.getByRole("button", { name: "Download all as ZIP" }).count(),
      ).resolves.toBe(1);
    },
    RUN_TIMEOUT,
  );

  it(
    "builds a PDF qpdf checks clean from a JPEG and a PNG",
    async () => {
      await open("/tools/pdf/from-images");

      // Real encoder output from the browser, rather than hand-made headers.
      const [jpeg, png] = await page.evaluate(async () => {
        const canvas = document.createElement("canvas");
        canvas.width = 120;
        canvas.height = 80;
        const context = canvas.getContext("2d") as CanvasRenderingContext2D;
        context.fillStyle = "#3366cc";
        context.fillRect(0, 0, 120, 80);
        const encode = async (type: string) => {
          const blob = await new Promise<Blob | null>((resolve) =>
            canvas.toBlob(resolve, type),
          );
          const bytes = new Uint8Array(await (blob as Blob).arrayBuffer());
          let binary = "";
          for (const byte of bytes) binary += String.fromCharCode(byte);
          return btoa(binary);
        };
        return [await encode("image/jpeg"), await encode("image/png")];
      });

      await page.locator('input[type="file"]').setInputFiles([
        {
          name: "photo.jpg",
          mimeType: "image/jpeg",
          buffer: Buffer.from(jpeg, "base64"),
        },
        {
          name: "shot.png",
          mimeType: "image/png",
          buffer: Buffer.from(png, "base64"),
        },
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
      expect(pdf.includes(Buffer.from(jpeg, "base64"))).toBe(true);

      const check = await qpdfCheck(pdf);
      expect(check.out).not.toMatch(/WARNING/i);
      expect(check.code).toBe(0);
    },
    RUN_TIMEOUT,
  );
});
