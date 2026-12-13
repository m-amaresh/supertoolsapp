/**
 * Extract a PDF's text layer with pdf.js.
 *
 * pdf.js reads the text the PDF itself carries; it does not recognise text
 * in images. A scanned document therefore comes back empty, and the tool
 * says so rather than offering a blank file. Reading order is the order the
 * text was written into the page, which is usually, but not always, the
 * order it is read in: multi-column layouts and tables can come out
 * interleaved.
 */

import { computeDiff, type DiffLine, type DiffOptions } from "./diff";
import { pdfStem } from "./qpdf-transform";

export { formatBytes, MAX_PDF_BYTES } from "./qpdf";

/** The parts of a pdf.js text item this module reads. */
export interface PdfTextItem {
  str?: string;
  hasEOL?: boolean;
}

/** The parts of a pdf.js document this module reads. */
export interface PdfTextSource {
  numPages: number;
  getPage: (pageNumber: number) => Promise<{
    getTextContent: () => Promise<{ items: PdfTextItem[] }>;
    cleanup?: () => void;
  }>;
}

/**
 * One page's text. Items are joined as pdf.js emits them, a line break goes
 * wherever pdf.js marks the end of a line, trailing spaces are dropped and
 * runs of blank lines collapse to one.
 */
export function pageText(items: PdfTextItem[]): string {
  let text = "";
  for (const item of items) {
    text += item.str ?? "";
    if (item.hasEOL) text += "\n";
  }
  return text
    .split("\n")
    .map((line) => line.replace(/[ \t ]+$/u, ""))
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** Pages joined by a blank line, optionally under a "--- Page N ---" marker. */
export function joinPages(pages: string[], markers: boolean): string {
  if (!markers) return pages.filter((page) => page !== "").join("\n\n");
  return pages
    .map((page, index) => `--- Page ${index + 1} ---\n${page}`.trimEnd())
    .join("\n\n");
}

/** True when no page has any text: almost always a scan or an image-only PDF. */
export function hasNoText(pages: string[]): boolean {
  return pages.every((page) => page.trim() === "");
}

/**
 * Read every page's text, in order. `isCancelled` is checked between pages,
 * and a cancelled run rejects with an AbortError so the caller can ignore it.
 */
export async function extractPages(
  document: PdfTextSource,
  {
    onProgress,
    isCancelled,
  }: {
    onProgress?: (done: number, total: number) => void;
    isCancelled?: () => boolean;
  } = {},
): Promise<string[]> {
  const pages: string[] = [];
  for (let number = 1; number <= document.numPages; number++) {
    if (isCancelled?.()) throw new DOMException("Cancelled", "AbortError");
    const page = await document.getPage(number);
    const content = await page.getTextContent();
    pages.push(pageText(content.items));
    page.cleanup?.();
    onProgress?.(number, document.numPages);
  }
  return pages;
}

/** `report.pdf` -> `report.txt`. */
export function textFileName(originalName: string): string {
  return `${pdfStem(originalName)}.txt`;
}

export function countWords(text: string): number {
  const matches = text.match(/[\p{L}\p{N}][\p{L}\p{N}'’-]*/gu);
  return matches ? matches.length : 0;
}

/** One newline between pages, so a page break is not itself a difference. */
function joinForCompare(pages: string[]): string {
  return pages.filter((page) => page !== "").join("\n");
}

export type PdfCompareResult =
  | { ok: true; lines: DiffLine[] }
  | { ok: false; message: string };

/**
 * Line diff of two documents' text. Page breaks are ignored, so text that
 * merely moved to the next page is not reported as changed.
 */
export function comparePdfText(
  left: string[],
  right: string[],
  options: DiffOptions,
): PdfCompareResult {
  try {
    return {
      ok: true,
      lines: computeDiff(joinForCompare(left), joinForCompare(right), options),
    };
  } catch (error) {
    return {
      ok: false,
      message:
        error instanceof Error
          ? error.message
          : "These documents could not be compared.",
    };
  }
}
