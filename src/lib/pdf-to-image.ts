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
