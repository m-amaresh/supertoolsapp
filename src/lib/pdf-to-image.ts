/**
 * Pure helpers for rendering PDF pages to images.
 *
 * Drawing needs pdf.js and a canvas, which belong in the browser. What is
 * testable without one — how big to draw, what to call the files, which pages
 * to take — lives here.
 */

import { MAX_CANVAS_PIXELS } from "./constants";
import { crc32FromBytes } from "./crc32";
import { parsePageRange } from "./pdf-split";
import { pdfStem } from "./qpdf-transform";

export { formatBytes, MAX_PDF_BYTES } from "./qpdf";

export type ImageFormat = "png" | "jpeg";

export const IMAGE_FORMATS: Record<
  ImageFormat,
  { mime: string; extension: string; label: string }
> = {
  png: { mime: "image/png", extension: "png", label: "PNG" },
  jpeg: { mime: "image/jpeg", extension: "jpg", label: "JPG" },
};

/** Quality passed to `canvas.toBlob` for JPEG. High: these are page scans. */
export const JPEG_QUALITY = 0.92;

const DPI_PRESETS = [72, 150, 300] as const;
export type Dpi = (typeof DPI_PRESETS)[number];

/**
 * Most pages one run will render.
 *
 * Each image is held as a Blob with its own download link until the tool is
 * cleared, and at 300 DPI a letter page is several megabytes as PNG. Past a
 * couple of hundred the tab is the thing at risk, not the reader's patience.
 */
export const MAX_IMAGE_PAGES = 200;

/**
 * Longest side, in pixels, a rendered page may have.
 *
 * Browsers cap canvas size — Safari is the strictest, at roughly 16 megapixels
 * in total — and an oversized canvas fails silently, as a blank image. A large
 * format page at 300 DPI (an A0 poster is ~9900 × 14000) would cross it.
 */
export const MAX_CANVAS_SIDE = 8192;

/** Canvas dimensions are whole pixels and each side must be nonzero. */
export function pageCanvasSize(viewport: { width: number; height: number }) {
  return {
    width: Math.max(1, Math.floor(viewport.width)),
    height: Math.max(1, Math.floor(viewport.height)),
  };
}

/**
 * Scale to give pdf.js so a page renders at `dpi`, reduced if needed to stay
 * inside the canvas limits. PDF user space is 72 units to the inch.
 */
export function renderScale(
  pageWidth: number,
  pageHeight: number,
  dpi: number,
): { scale: number; reduced: boolean } {
  const wanted = dpi / 72;
  if (
    !Number.isFinite(pageWidth) ||
    !Number.isFinite(pageHeight) ||
    pageWidth <= 0 ||
    pageHeight <= 0
  ) {
    return { scale: wanted, reduced: false };
  }
  const bySide = MAX_CANVAS_SIDE / Math.max(pageWidth, pageHeight);
  const byArea = Math.sqrt(MAX_CANVAS_PIXELS / (pageWidth * pageHeight));
  const limit = Math.min(bySide, byArea);
  return wanted <= limit
    ? { scale: wanted, reduced: false }
    : { scale: limit, reduced: true };
}

/**
 * Which pages to render. An empty spec means every page; otherwise the
 * splitter's range grammar, sorted and de-duplicated, since one image per
 * page is all a repeat could produce.
 */
export function resolveImagePages(
  spec: string,
  totalPages: number,
): { ok: true; pages: number[] } | { ok: false; message: string } {
  let pages: number[];
  if (spec.trim() === "") {
    pages = Array.from({ length: totalPages }, (_, i) => i + 1);
  } else {
    const parsed = parsePageRange(spec, totalPages);
    if (!parsed.ok) return { ok: false, message: parsed.message };
    pages = [...new Set(parsed.pages)].sort((a, b) => a - b);
  }
  if (pages.length > MAX_IMAGE_PAGES) {
    return {
      ok: false,
      message: `That is ${pages.length} pages. Up to ${MAX_IMAGE_PAGES} can be converted at once — pick a range, such as 1-${MAX_IMAGE_PAGES}.`,
    };
  }
  return { ok: true, pages };
}

/**
 * `report.pdf`, page 3 of 120 -> `report-page-003.png`.
 *
 * Padded to the width of the page count, so the files sort into page order
 * in a file manager rather than as 1, 10, 100, 11.
 */
export function imageFileName(
  originalName: string,
  page: number,
  totalPages: number,
  format: ImageFormat,
): string {
  const width = String(totalPages).length;
  const number = String(page).padStart(width, "0");
  return `${pdfStem(originalName)}-page-${number}.${IMAGE_FORMATS[format].extension}`;
}

export function archiveFileName(originalName: string): string {
  return `${pdfStem(originalName)}-images.zip`;
}

/** "Page 3: 2550 × 3300 px" — shown under each result. */
export function describeImage(width: number, height: number): string {
  return `${width} × ${height} px`;
}

/**
 * Most bytes of images one run will hold before stopping.
 *
 * Every image stays in memory until the tool is cleared, and a ZIP needs a
 * second copy while it is built. Stopping with advice beats a tab crash.
 */
export const MAX_OUTPUT_BYTES = 512 * 1024 * 1024;

// ─── Physical resolution ─────────────────────────────────────────────────────
//
// canvas.toBlob writes pixels but no resolution: a PNG without pHYs and a
// JPEG whose JFIF density is unitless. Print and layout software then assume
// 72 or 96 DPI and a "300 DPI" export arrives four times too large. These
// write the resolution the page was actually drawn at into the file.

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

/**
 * Set the PNG density (pixels per metre), replacing an encoder default.
 */
export function setPngDpi(png: Uint8Array, dpi: number): Uint8Array {
  if (png.length < 33 || !PNG_SIGNATURE.every((b, i) => png[i] === b)) {
    return png;
  }
  const view = new DataView(png.buffer, png.byteOffset, png.byteLength);
  let start = 33; // Immediately after IHDR if there is no density chunk.
  let remove = 0;
  for (let at = 8; at + 8 <= png.length; ) {
    const length = view.getUint32(at);
    const type = String.fromCharCode(...png.subarray(at + 4, at + 8));
    if (at + 12 + length > png.length) return png;
    if (type === "pHYs") {
      start = at;
      remove = 12 + length;
      break;
    }
    if (type === "IDAT" || type === "IEND") break;
    at += 12 + length;
  }

  const perMetre = Math.round(dpi / 0.0254);
  const chunk = new Uint8Array(21);
  const chunkView = new DataView(chunk.buffer);
  chunkView.setUint32(0, 9);
  chunk.set([0x70, 0x48, 0x59, 0x73], 4); // "pHYs"
  chunkView.setUint32(8, perMetre);
  chunkView.setUint32(12, perMetre);
  chunk[16] = 1; // unit: metre
  chunkView.setUint32(17, crc32FromBytes(chunk.subarray(4, 17)));

  const out = new Uint8Array(png.length - remove + chunk.length);
  out.set(png.subarray(0, start), 0);
  out.set(chunk, start);
  out.set(png.subarray(start + remove), start + chunk.length);
  return out;
}

/** Update the existing JFIF density or insert a JFIF header after SOI. */
export function setJpegDpi(jpeg: Uint8Array, dpi: number): Uint8Array {
  if (jpeg[0] !== 0xff || jpeg[1] !== 0xd8) return jpeg;
  let densityAt = 0;
  for (let at = 2; at + 3 < jpeg.length && jpeg[at] === 0xff; ) {
    if (jpeg[at + 1] === 0xff) {
      at += 1;
      continue;
    }
    const marker = jpeg[at + 1];
    if (marker === 0xda || marker === 0xd9) break;
    const length = (jpeg[at + 2] << 8) | jpeg[at + 3];
    if (length < 2 || at + 2 + length > jpeg.length) return jpeg;
    if (
      marker === 0xe0 &&
      length >= 16 &&
      String.fromCharCode(...jpeg.subarray(at + 4, at + 9)) === "JFIF\0"
    ) {
      densityAt = at + 11;
      break;
    }
    at += 2 + length;
  }

  let out: Uint8Array;
  if (densityAt) {
    out = jpeg.slice();
  } else {
    const jfif = [
      0xff, 0xe0, 0, 16, 0x4a, 0x46, 0x49, 0x46, 0, 1, 1, 0, 0, 0, 0, 0, 0, 0,
    ];
    out = new Uint8Array(jpeg.length + jfif.length);
    out.set(jpeg.subarray(0, 2));
    out.set(jfif, 2);
    out.set(jpeg.subarray(2), 2 + jfif.length);
    densityAt = 13;
  }

  const density = Math.min(65535, Math.max(1, Math.round(dpi)));
  const view = new DataView(out.buffer, out.byteOffset, out.byteLength);
  out[densityAt] = 1; // dots per inch
  view.setUint16(densityAt + 1, density);
  view.setUint16(densityAt + 3, density);
  return out;
}

/** Write the drawn resolution into an encoded image of either format. */
export function withResolution(
  bytes: Uint8Array,
  format: ImageFormat,
  dpi: number,
): Uint8Array {
  return format === "png" ? setPngDpi(bytes, dpi) : setJpegDpi(bytes, dpi);
}
