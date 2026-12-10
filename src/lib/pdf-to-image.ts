/**
 * Pure helpers for rendering PDF pages to images.
 *
 * Drawing needs pdf.js and a canvas, which belong in the browser. What is
 * testable without one — how big to draw, what to call the files, which pages
 * to take — lives here.
 */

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

export const DPI_PRESETS = [72, 150, 300] as const;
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
export const MAX_CANVAS_PIXELS = 16_000_000;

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

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc = CRC_TABLE[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

/**
 * Insert a pHYs chunk (pixels per metre) after IHDR. A PNG that already has
 * one, or that does not look like a PNG, is returned unchanged.
 */
export function setPngDpi(png: Uint8Array, dpi: number): Uint8Array {
  if (png.length < 33 || !PNG_SIGNATURE.every((b, i) => png[i] === b)) {
    return png;
  }
  const view = new DataView(png.buffer, png.byteOffset, png.byteLength);
  // Walk the chunks once to see whether pHYs is already there.
  for (let at = 8; at + 8 <= png.length; ) {
    const length = view.getUint32(at);
    const type = String.fromCharCode(...png.subarray(at + 4, at + 8));
    if (type === "pHYs") return png;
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
  chunkView.setUint32(17, crc32(chunk.subarray(4, 17)));

  // IHDR is always first and always 13 bytes, so it ends at byte 33.
  const out = new Uint8Array(png.length + chunk.length);
  out.set(png.subarray(0, 33), 0);
  out.set(chunk, 33);
  out.set(png.subarray(33), 33 + chunk.length);
  return out;
}

/**
 * Set the JFIF APP0 density to `dpi` dots per inch. A JPEG without a JFIF
 * header at the front is returned unchanged.
 */
export function setJpegDpi(jpeg: Uint8Array, dpi: number): Uint8Array {
  const isJfif =
    jpeg.length >= 18 &&
    jpeg[0] === 0xff &&
    jpeg[1] === 0xd8 &&
    jpeg[2] === 0xff &&
    jpeg[3] === 0xe0 &&
    jpeg[6] === 0x4a && // J
    jpeg[7] === 0x46 && // F
    jpeg[8] === 0x49 && // I
    jpeg[9] === 0x46 && // F
    jpeg[10] === 0x00;
  if (!isJfif) return jpeg;
  const out = jpeg.slice();
  const density = Math.min(65535, Math.max(1, Math.round(dpi)));
  out[13] = 1; // units: dots per inch
  out[14] = density >> 8;
  out[15] = density & 0xff;
  out[16] = density >> 8;
  out[17] = density & 0xff;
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
