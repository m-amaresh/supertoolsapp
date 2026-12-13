/**
 * Stamp text onto every page of a PDF: page numbers and watermarks.
 *
 * The text is written into a separate one-page-per-page "stamp" PDF, which
 * qpdf lays over the document with `--overlay` (one run in the transform
 * worker). Verified against the bundled engine: qpdf maps each stamp page
 * onto the target page's visible box (its CropBox) at scale 1 when the sizes
 * match, and turns it to match the page's /Rotate. So each stamp page is built
 * unrotated at the size the page is *displayed* at, and its text is laid out
 * in display coordinates — "bottom centre" means the bottom of the page as
 * the reader sees it, whatever the page's rotation.
 *
 * Text uses the standard Helvetica fonts, which every PDF reader has, so
 * nothing is embedded. They cover WinAnsiEncoding (Western European Latin);
 * other characters are refused up front rather than printed as boxes.
 */

import {
  HELVETICA_BOLD_WIDTHS,
  HELVETICA_WIDTHS,
  WIN_ANSI_EXTRA,
} from "./pdf-stamp-metrics";
import {
  pdfStem,
  runTransform,
  TRANSFORM_INPUT_PATH,
  TRANSFORM_OUTPUT_PATH,
  type TransformResult,
  type TransformWording,
} from "./qpdf-transform";

export { formatBytes, MAX_PDF_BYTES } from "./qpdf";
export {
  validateTransformInput as validateRequest,
  validateTransformMetadata as validateRequestMetadata,
} from "./qpdf-transform";

/** Scratch path of the stamp PDF inside the worker's filesystem. */
export const STAMP_PATH = "stamp.pdf";

export const MAX_STAMP_TEXT = 120;

/** A page as the reader sees it, in PDF points. */
export interface DisplayedSize {
  width: number;
  height: number;
}

// ── Text ──

export type EncodedText =
  | { ok: true; codes: number[] }
  | { ok: false; character: string };

/** WinAnsiEncoding codes for `text`, or the first character it cannot show. */
export function encodeWinAnsi(text: string): EncodedText {
  const codes: number[] = [];
  for (const character of text) {
    const point = character.codePointAt(0) ?? 0;
    const code =
      (point >= 0x20 && point <= 0x7e) || (point >= 0xa0 && point <= 0xff)
        ? point
        : WIN_ANSI_EXTRA[point];
    if (code === undefined) return { ok: false, character };
    codes.push(code);
  }
  return { ok: true, codes };
}

/** Width of encoded text in points at `size`. */
export function textWidth(codes: number[], size: number, bold = false) {
  const widths = bold ? HELVETICA_BOLD_WIDTHS : HELVETICA_WIDTHS;
  let units = 0;
  for (const code of codes) units += widths[code] ?? 0;
  return (units * size) / 1000;
}

/** A PDF literal string: `\`, `(` and `)` escaped, high bytes as octal. */
export function pdfString(codes: number[]): string {
  let out = "(";
  for (const code of codes) {
    if (code === 0x5c || code === 0x28 || code === 0x29) {
      out += `\\${String.fromCharCode(code)}`;
    } else if (code >= 0x20 && code < 0x7f) {
      out += String.fromCharCode(code);
    } else {
      out += `\\${code.toString(8).padStart(3, "0")}`;
    }
  }
  return `${out})`;
}

/** Explain a character the standard fonts cannot show. */
export function unsupportedCharacterMessage(character: string): string {
  return `"${character}" cannot be stamped: the standard PDF fonts cover Western European (Latin) characters only.`;
}

function num(value: number): string {
  return String(Math.round(value * 1000) / 1000);
}

// ── Page numbers ──

export type NumberPosition =
  | "bottom-center"
  | "bottom-right"
  | "bottom-left"
  | "top-center"
  | "top-right"
  | "top-left";

export interface PageNumberOptions {
  /** Text with {n} for the page's number and {total} for the last number. */
  template: string;
  position: NumberPosition;
  /** The number the first numbered page gets. */
  startAt: number;
  /** Leave page 1 (a cover) unnumbered; numbering starts on page 2. */
  skipFirst: boolean;
  fontSize: number;
}

/** Distance from the page edge to the text, in points (about 10 mm). */
export const STAMP_MARGIN = 28;

/**
 * The text each page gets, or null for an unnumbered page. `{total}` is the
 * number the last page gets, so "Page {n} of {total}" reads correctly
 * whatever `startAt` is.
 */
export function pageNumberTexts(
  pageCount: number,
  { template, startAt, skipFirst }: PageNumberOptions,
): (string | null)[] {
  const numbered = skipFirst ? pageCount - 1 : pageCount;
  const last = startAt + numbered - 1;
  return Array.from({ length: pageCount }, (_, index) => {
    if (skipFirst && index === 0) return null;
    const n = startAt + index - (skipFirst ? 1 : 0);
    return template
      .replaceAll("{n}", String(n))
      .replaceAll("{total}", String(last));
  });
}

/** Content stream that draws one page number. */
export function pageNumberContent(
  text: string,
  size: DisplayedSize,
  position: NumberPosition,
  fontSize: number,
): string {
  const encoded = encodeWinAnsi(text);
  if (!encoded.ok)
    throw new Error(unsupportedCharacterMessage(encoded.character));
  const width = textWidth(encoded.codes, fontSize);
  const [vertical, horizontal] = position.split("-");
  const x =
    horizontal === "left"
      ? STAMP_MARGIN
      : horizontal === "right"
        ? size.width - STAMP_MARGIN - width
        : (size.width - width) / 2;
  // Helvetica's cap height is 0.718 em; keep the capitals inside the margin.
  const y =
    vertical === "top"
      ? size.height - STAMP_MARGIN - fontSize * 0.718
      : STAMP_MARGIN;
  return `BT /F1 ${num(fontSize)} Tf 0 g ${num(x)} ${num(y)} Td ${pdfString(encoded.codes)} Tj ET\n`;
}

// ── Watermark ──

export type WatermarkColor = "gray" | "red" | "blue" | "black";
export type WatermarkSize = "small" | "medium" | "large";

export interface WatermarkOptions {
  text: string;
  color: WatermarkColor;
  size: WatermarkSize;
  /** Opacity from 0.05 to 1. */
  opacity: number;
  /** Corner to corner, or level. */
  diagonal: boolean;
}

export const WATERMARK_RGB: Record<WatermarkColor, [number, number, number]> = {
  gray: [0.5, 0.5, 0.5],
  red: [0.8, 0.1, 0.1],
  blue: [0.1, 0.3, 0.8],
  black: [0, 0, 0],
};

/** How much of the line across the page the text spans. */
const WATERMARK_SPAN: Record<WatermarkSize, number> = {
  small: 0.35,
  medium: 0.55,
  large: 0.75,
};

/**
 * Content stream that draws the watermark centred on the page, in bold,
 * sized to span a share of the page's diagonal (or width, when level).
 */
export function watermarkContent(
  size: DisplayedSize,
  options: WatermarkOptions,
): string {
  const encoded = encodeWinAnsi(options.text);
  if (!encoded.ok)
    throw new Error(unsupportedCharacterMessage(encoded.character));
  const angle = options.diagonal ? Math.atan2(size.height, size.width) : 0;
  const line = options.diagonal
    ? Math.hypot(size.width, size.height)
    : size.width;
  const unitWidth = textWidth(encoded.codes, 1, true);
  if (unitWidth === 0) return "";
  const fontSize = (line * WATERMARK_SPAN[options.size]) / unitWidth;
  const width = unitWidth * fontSize;
  const capHeight = fontSize * 0.718;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  // Start of the baseline, so the text's centre lands on the page's centre.
  const x = size.width / 2 - cos * (width / 2) + sin * (capHeight / 2);
  const y = size.height / 2 - sin * (width / 2) - cos * (capHeight / 2);
  const [r, g, b] = WATERMARK_RGB[options.color];
  return `q /GS1 gs ${num(r)} ${num(g)} ${num(b)} rg BT /F2 1 Tf ${num(cos * fontSize)} ${num(sin * fontSize)} ${num(-sin * fontSize)} ${num(cos * fontSize)} ${num(x)} ${num(y)} Tm ${pdfString(encoded.codes)} Tj ET Q\n`;
}

// ── The stamp PDF ──

/**
 * A PDF with one page per entry, each unrotated at the given displayed size
 * and drawing the given content (an empty string leaves the page blank).
 * Fonts are referenced, not embedded: /F1 Helvetica and /F2 Helvetica-Bold,
 * both WinAnsiEncoding; /GS1 sets the fill opacity.
 */
export function buildStampPdf(
  pages: { size: DisplayedSize; content: string }[],
  opacity = 1,
): Uint8Array {
  if (pages.length === 0) throw new Error("A stamp needs at least one page");
  const objects: string[] = [];
  const add = (body: string) => {
    objects.push(body);
    return objects.length;
  };
  const catalog = add("");
  const tree = add("");
  const helvetica = add(
    "<</Type/Font/Subtype/Type1/BaseFont/Helvetica/Encoding/WinAnsiEncoding>>",
  );
  const bold = add(
    "<</Type/Font/Subtype/Type1/BaseFont/Helvetica-Bold/Encoding/WinAnsiEncoding>>",
  );
  const alpha = Math.min(1, Math.max(0, opacity));
  const state = add(`<</Type/ExtGState/ca ${num(alpha)}/CA ${num(alpha)}>>`);
  const resources = `<</Font<</F1 ${helvetica} 0 R/F2 ${bold} 0 R>>/ExtGState<</GS1 ${state} 0 R>>>>`;
  const kids: number[] = [];
  for (const { size, content } of pages) {
    const box = `[0 0 ${num(size.width)} ${num(size.height)}]`;
    if (content) {
      const stream = add(
        `<</Length ${content.length}>>\nstream\n${content}endstream`,
      );
      kids.push(
        add(
          `<</Type/Page/Parent ${tree} 0 R/MediaBox${box}/Contents ${stream} 0 R/Resources${resources}>>`,
        ),
      );
    } else {
      kids.push(add(`<</Type/Page/Parent ${tree} 0 R/MediaBox${box}>>`));
    }
  }
  objects[catalog - 1] = `<</Type/Catalog/Pages ${tree} 0 R>>`;
  objects[tree - 1] =
    `<</Type/Pages/Kids[${kids.map((kid) => `${kid} 0 R`).join(" ")}]/Count ${kids.length}>>`;

  // Content is ASCII (text is escaped), so string offsets are byte offsets.
  let body = "%PDF-1.4\n";
  const offsets: number[] = [];
  objects.forEach((object, index) => {
    offsets.push(body.length);
    body += `${index + 1} 0 obj\n${object}\nendobj\n`;
  });
  const xref = body.length;
  body += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const offset of offsets) {
    body += `${String(offset).padStart(10, "0")} 00000 n \n`;
  }
  body += `trailer<</Size ${objects.length + 1}/Root ${catalog} 0 R>>\nstartxref\n${xref}\n%%EOF\n`;
  return new TextEncoder().encode(body);
}

// ── Reading sizes and running ──

/** The parts of a pdf.js document this module reads. */
export interface PdfSizeSource {
  numPages: number;
  getPage: (pageNumber: number) => Promise<{
    getViewport: (options: { scale: number }) => {
      width: number;
      height: number;
    };
    cleanup?: () => void;
  }>;
}

/**
 * Each page's displayed size. pdf.js's unscaled viewport is the visible box
 * with the page's rotation applied — exactly the size qpdf fits a stamp page
 * to.
 */
export async function readDisplayedSizes(
  document: PdfSizeSource,
  isCancelled?: () => boolean,
): Promise<DisplayedSize[]> {
  const sizes: DisplayedSize[] = [];
  for (let number = 1; number <= document.numPages; number++) {
    if (isCancelled?.()) throw new DOMException("Cancelled", "AbortError");
    const page = await document.getPage(number);
    const { width, height } = page.getViewport({ scale: 1 });
    sizes.push({ width, height });
    page.cleanup?.();
  }
  return sizes;
}

export function buildStampArgs(inputPath: string, outputPath: string) {
  return [
    "--overlay",
    STAMP_PATH,
    "--to=1-z",
    "--from=1-z",
    "--",
    "--",
    inputPath,
    outputPath,
  ];
}

export function runStamp(
  bytes: Uint8Array,
  stamp: Uint8Array,
  wording: TransformWording,
): { promise: Promise<TransformResult>; cancel: () => void } {
  return runTransform(
    "stamp",
    bytes,
    buildStampArgs(TRANSFORM_INPUT_PATH, TRANSFORM_OUTPUT_PATH),
    wording,
    stamp,
  );
}

/** `report.pdf` -> `report-numbered.pdf`, `report-watermarked.pdf`. */
export function stampedFileName(originalName: string, suffix: string) {
  return `${pdfStem(originalName)}-${suffix}.pdf`;
}
