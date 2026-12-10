/**
 * Interpret qpdf worker results and build requests for PDF compression.
 *
 * qpdf rewrites a document; it does not render it. So everything this tool
 * can do is either lossless (pack objects into compressed object streams,
 * recompress every Flate stream at the highest level) or a narrow lossy step
 * (re-encode eligible raster images as JPEG, existing JPEGs included). It does
 * not downsample, so an image already saved at low JPEG quality has little to
 * give — the UI and FAQ say so rather than promising the 80% a server-side
 * Ghostscript pipeline might reach.
 */

import {
  extractWarnings,
  formatBytes,
  isNotEncrypted,
  isQpdfSuccess,
  looksLikePdf,
  MAX_PDF_BYTES,
  redactQpdfSecrets,
  stripProgramPrefix,
} from "./qpdf";
import {
  classifyTransformError,
  interpretTransformResponse,
  pdfStem,
  runTransform,
  TRANSFORM_INPUT_PATH,
  TRANSFORM_OUTPUT_PATH,
  type TransformErrorCode,
  type TransformFailure,
  type TransformResult,
  type TransformSuccess,
  type TransformWording,
  type TransformWorkerResponse,
  validateTransformInput,
  validateTransformMetadata,
} from "./qpdf-transform";

// Keep shared qpdf helpers available through the tool module.
export {
  extractWarnings,
  formatBytes,
  isNotEncrypted,
  isQpdfSuccess,
  looksLikePdf,
  MAX_PDF_BYTES,
  redactQpdfSecrets,
  stripProgramPrefix,
};

/**
 * - `lossless`: structure only, every pixel and glyph untouched.
 * - `balanced`: lossless, plus images re-encoded as JPEG at quality 75.
 * - `strong`: lossless, plus images re-encoded as JPEG at quality 50.
 */
export type PdfCompressionLevel = "lossless" | "balanced" | "strong";

export const COMPRESSION_LEVELS: readonly PdfCompressionLevel[] = [
  "lossless",
  "balanced",
  "strong",
];

/** JPEG quality for the image pass, or null when images are left alone. */
export function jpegQuality(level: PdfCompressionLevel): number | null {
  switch (level) {
    case "lossless":
      return null;
    case "balanced":
      return 75;
    case "strong":
      return 50;
  }
}

/**
 * Flags that are always passed. Verified against the bundled qpdf 12.2.0.
 *
 * - `--object-streams=generate` packs the many small dictionaries into
 *   compressed object streams. This is usually the biggest lossless win, and
 *   it makes the output PDF 1.5, which every reader of the last two decades
 *   opens.
 * - `--compress-streams=y` compresses any stream that was stored raw.
 * - `--recompress-flate` with `--compression-level=9` re-deflates streams
 *   that were compressed at a lower level by whatever produced the file.
 */
export const LOSSLESS_ARGS: readonly string[] = [
  "--object-streams=generate",
  "--compress-streams=y",
  "--recompress-flate",
  "--compression-level=9",
];

/**
 * Build the qpdf argument list for a compression run.
 *
 * `--optimize-images` only replaces an image when the JPEG comes out smaller,
 * and by default skips images under 128×128 or 16384 pixels, where artefacts
 * show and savings do not. Existing JPEGs are re-encoded too (verified against
 * the bundled qpdf 12.2.0: a 130 KB JPEG page came out at 40 KB at quality
 * 75), still only when the result is smaller.
 */
export function buildCompressArgs(
  level: PdfCompressionLevel,
  inputPath: string,
  outputPath: string,
): string[] {
  const args = [...LOSSLESS_ARGS];
  const quality = jpegQuality(level);
  if (quality !== null) {
    args.push("--optimize-images", `--jpeg-quality=${quality}`);
  }
  args.push("--", inputPath, outputPath);
  return args;
}

export type PdfCompressErrorCode = TransformErrorCode;
export type PdfCompressSuccess = TransformSuccess;
export type PdfCompressFailure = TransformFailure;
export type PdfCompressResult = TransformResult;
export type PdfCompressWorkerResponse = TransformWorkerResponse;

const WORDING: TransformWording = { verb: "compress", noun: "Compression" };

/** Classify qpdf's combined stdout/stderr into an actionable error. */
export function classifyQpdfError(
  output: string,
  exitCode: number,
): PdfCompressFailure {
  return classifyTransformError(output, exitCode, WORDING);
}

/**
 * Turn a raw worker report into the final result shown to the user.
 * Encrypted input is refused; see `interpretTransformResponse`.
 */
export function interpretWorkerResponse(
  response: PdfCompressWorkerResponse,
): PdfCompressResult {
  return interpretTransformResponse(response, WORDING);
}

/** Run a compression in a fresh worker. */
export function runCompress(
  level: PdfCompressionLevel,
  bytes: Uint8Array,
): { promise: Promise<PdfCompressResult>; cancel: () => void } {
  return runTransform(
    "compress",
    bytes,
    buildCompressArgs(level, TRANSFORM_INPUT_PATH, TRANSFORM_OUTPUT_PATH),
    WORDING,
  );
}

/** How the output compares with the input, for the result panel. */
export interface CompressionOutcome {
  before: number;
  after: number;
  /** Bytes saved; zero or negative when the output is no smaller. */
  saved: number;
  /** Whole-percent reduction, floored so 99.6% never reads as 100%. */
  percent: number;
  /** False when the output is the same size or larger: offer no download. */
  smaller: boolean;
  /** True when it shrank by under 2% — honest, but hardly worth the swap. */
  marginal: boolean;
}

export function compressionOutcome(
  before: number,
  after: number,
): CompressionOutcome {
  const saved = before - after;
  const smaller = saved > 0;
  const percent =
    smaller && before > 0 ? Math.floor((saved / before) * 100) : 0;
  return {
    before,
    after,
    saved,
    percent,
    smaller,
    marginal: smaller && saved / before < 0.02,
  };
}

/** One-line summary: "2.40 MB → 1.10 MB, 54% smaller". */
export function describeOutcome(outcome: CompressionOutcome): string {
  const sizes = `${formatBytes(outcome.before)} → ${formatBytes(outcome.after)}`;
  if (!outcome.smaller) return `${sizes}, no smaller than the original`;
  // A sub-1% saving floors to 0%, which reads as "nothing happened".
  if (outcome.percent === 0) return `${sizes}, under 1% smaller`;
  return `${sizes}, ${outcome.percent}% smaller`;
}

/** Build the download filename: `report.pdf` -> `report-compressed.pdf`. */
export function compressedFileName(originalName: string): string {
  return `${pdfStem(originalName)}-compressed.pdf`;
}

export {
  validateTransformInput as validateRequest,
  validateTransformMetadata as validateRequestMetadata,
};
