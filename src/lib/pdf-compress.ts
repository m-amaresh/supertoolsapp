/**
 * Interpret qpdf worker results and build requests for PDF compression.
 *
 * qpdf rewrites a document; it does not render it. So everything this tool
 * can do is either lossless (pack objects into compressed object streams,
 * recompress every Flate stream at the highest level) or a narrow lossy step
 * (re-encode eligible raster images as JPEG). It does not downsample images,
 * so already-JPEG scans barely shrink — the UI and FAQ say so rather than
 * promising the 80% a server-side Ghostscript pipeline might reach.
 */

import {
  extractWarnings,
  formatBytes,
  isNotEncrypted,
  isQpdfSuccess,
  looksLikePdf,
  MAX_PDF_BYTES,
  NOT_A_PDF_MESSAGE,
  pdfSizeProblem,
  redactQpdfSecrets,
  stripProgramPrefix,
} from "./qpdf";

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
 * show and savings do not. Images that are already JPEG are not touched.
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

export type PdfCompressErrorCode =
  | "not-a-pdf"
  | "encrypted"
  | "damaged"
  | "too-large"
  | "empty-file"
  | "worker-failed"
  | "unknown";

export interface PdfCompressSuccess {
  ok: true;
  bytes: Uint8Array;
  /** Non-fatal qpdf warnings, if any (e.g. a repaired cross-reference table). */
  warnings: string[];
}

export interface PdfCompressFailure {
  ok: false;
  code: PdfCompressErrorCode;
  message: string;
  /** Sanitized qpdf output for the details panel. */
  detail: string;
}

export type PdfCompressResult = PdfCompressSuccess | PdfCompressFailure;

/** Message posted to the worker. `bytes` is transferred, not copied. */
export interface PdfCompressWorkerRequest {
  bytes: ArrayBuffer;
  /** Pre-built qpdf argv, including the input and output paths. */
  args: string[];
}

/** Raw worker report; `interpretWorkerResponse` classifies it on the main thread. */
export interface PdfCompressWorkerResponse {
  stage: "startup" | "inspect" | "compress";
  exitCode: number;
  /** Combined stdout/stderr captured from qpdf. */
  output: string;
  /** Compressed bytes — present only when `stage` is "compress" and it succeeded. */
  bytes: ArrayBuffer | null;
}

const ENCRYPTED_MESSAGE =
  "This PDF is password-protected. Remove the password first with the PDF Password Remover, then compress the result here.";

/**
 * Classify qpdf's combined stdout/stderr into an actionable error.
 *
 * Password cases are checked first: an encrypted input tends to produce a
 * password complaint followed by a structural one.
 */
export function classifyQpdfError(
  output: string,
  exitCode: number,
): PdfCompressFailure {
  const detail = output.trim();
  const lower = detail.toLowerCase();

  const fail = (
    code: PdfCompressErrorCode,
    message: string,
  ): PdfCompressFailure => ({ ok: false, code, message, detail });

  if (lower.includes("invalid password")) {
    return fail("encrypted", ENCRYPTED_MESSAGE);
  }

  if (
    lower.includes("can't find pdf header") ||
    lower.includes("not a pdf file")
  ) {
    return fail("not-a-pdf", NOT_A_PDF_MESSAGE);
  }

  if (
    lower.includes("can't find startxref") ||
    lower.includes("unable to find") ||
    lower.includes("damaged")
  ) {
    return fail(
      "damaged",
      "This PDF appears to be damaged and could not be read.",
    );
  }

  const firstLine = detail.split("\n").find((line) => line.trim().length > 0);
  return fail(
    "unknown",
    firstLine
      ? stripProgramPrefix(firstLine)
      : `qpdf exited with code ${exitCode}.`,
  );
}

/**
 * Turn a raw worker report into the final result shown to the user.
 *
 * The worker runs `--show-encryption` first. Encrypted files are refused
 * rather than compressed: one that opens without a password (owner password
 * only) would otherwise come back with its restrictions quietly intact or
 * quietly gone depending on qpdf's defaults, and either is a surprise. The
 * unlock tool makes removing them an explicit step.
 */
export function interpretWorkerResponse(
  response: PdfCompressWorkerResponse,
): PdfCompressResult {
  const { stage, exitCode, bytes } = response;
  // Scrub once, here, so no raw qpdf text can reach the UI unredacted.
  const output = redactQpdfSecrets(response.output);

  if (stage === "startup") {
    return {
      ok: false,
      code: "worker-failed",
      message: "The PDF engine failed to start. Reload the page and try again.",
      detail: output,
    };
  }

  if (stage === "inspect") {
    if (!isQpdfSuccess(exitCode)) return classifyQpdfError(output, exitCode);

    if (!isNotEncrypted(output)) {
      return {
        ok: false,
        code: "encrypted",
        message: ENCRYPTED_MESSAGE,
        detail: output,
      };
    }

    // The worker should have continued to the compress pass.
    return {
      ok: false,
      code: "worker-failed",
      message: "The PDF engine stopped unexpectedly.",
      detail: output,
    };
  }

  if (!isQpdfSuccess(exitCode)) {
    return classifyQpdfError(output, exitCode);
  }

  if (!bytes || bytes.byteLength === 0) {
    return {
      ok: false,
      code: "unknown",
      message: "Compression finished but produced no output.",
      detail: output,
    };
  }

  return {
    ok: true,
    bytes: new Uint8Array(bytes),
    warnings: extractWarnings(output),
  };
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
  const trimmed = originalName.trim();
  if (!trimmed) return "compressed.pdf";

  const withoutExtension = trimmed.replace(/\.pdf$/i, "");
  const base = withoutExtension.length > 0 ? withoutExtension : "compressed";
  return `${base}-compressed.pdf`;
}

/**
 * Checks everything knowable *without* reading the file.
 *
 * Must be called before `file.arrayBuffer()`, so an oversized file is refused
 * before it is allocated in page memory.
 */
export function validateRequestMetadata(
  fileSize: number,
): PdfCompressFailure | null {
  const sizeProblem = pdfSizeProblem(fileSize);
  if (!sizeProblem) return null;
  return {
    ok: false,
    code: sizeProblem.code,
    message: sizeProblem.message,
    detail: "",
  };
}

/** Full validation, once the bytes are in hand. */
export function validateRequest(bytes: Uint8Array): PdfCompressFailure | null {
  const sizeProblem = pdfSizeProblem(bytes.length);
  if (sizeProblem) {
    return {
      ok: false,
      code: sizeProblem.code,
      message: sizeProblem.message,
      detail: "",
    };
  }

  if (!looksLikePdf(bytes)) {
    return {
      ok: false,
      code: "not-a-pdf",
      message: NOT_A_PDF_MESSAGE,
      detail: "",
    };
  }

  return null;
}
