/**
 * The contract with `public/pdf/qpdf-transform-worker.js`, shared by every
 * tool that is "one PDF in, one qpdf rewrite, one PDF out": compress, rotate,
 * metadata removal, page organizing, form flattening and stamping (page
 * numbers, watermarks), plus reading a document's pages as JSON for stamping.
 *
 * Those tools differ only in the flags they pass and in what a failure means
 * to their reader, so the worker protocol, the encryption refusal and the
 * error classification live here once. Each tool's own module builds its
 * argv and words its messages.
 */

import {
  extractWarnings,
  isNotEncrypted,
  isQpdfSuccess,
  looksLikePdf,
  NOT_A_PDF_MESSAGE,
  pdfSizeProblem,
  redactQpdfSecrets,
  stripProgramPrefix,
} from "./qpdf";

const TRANSFORM_WORKER_URL = "/pdf/qpdf-transform-worker.js";

/** Scratch paths inside the worker's Emscripten filesystem. */
export const TRANSFORM_INPUT_PATH = "in.pdf";
export const TRANSFORM_OUTPUT_PATH = "out.pdf";

/**
 * Which flag allowlist the worker applies. Keep in sync with `FLAGS_ALLOWED` in the
 * worker; an operation it does not know is refused.
 */
export type TransformOperation =
  | "compress"
  | "rotate"
  | "metadata"
  | "organize"
  | "flatten"
  | "stamp"
  | "pages"
  | "check";

/** What a `flatten` run found: form fields, and how many needed drawing. */
export interface TransformInfo {
  fields: number;
  /** Filled fields that had no appearance, drawn by qpdf before flattening. */
  generated: number;
  /** Form widgets still in the output, which qpdf could not draw. */
  remaining: number;
  /**
   * Visible annotations still in the output (not links, popups or hidden
   * ones): comments and markup saved without an appearance to draw.
   */
  annotations?: number;
  /** Fields that cannot be flattened faithfully, found before the run. */
  unsupported?: UnsupportedField[];
}

/** A field flattening would get wrong, and why. */
export interface UnsupportedField {
  name: string;
  /**
   * `button`: ticked, with no appearance for that state (qpdf never draws
   * buttons). `multi-select`: several items chosen, which qpdf redraws with
   * none marked. `characters`: text the field's font cannot show, which qpdf
   * writes as "?". `binary`: a value that is not text at all.
   */
  reason:
    | "button"
    | "multi-select"
    | "characters"
    | "binary"
    | "password"
    | "clipping"
    | "multiline"
    | "labels"
    | "no-view";
  /** The first character that cannot be drawn, for `characters`. */
  character?: string;
}

type TransformErrorCode =
  | "not-a-pdf"
  | "encrypted"
  | "damaged"
  | "too-large"
  | "empty-file"
  | "worker-failed"
  | "unknown";

interface TransformSuccess {
  ok: true;
  bytes: Uint8Array;
  /** Non-fatal qpdf warnings, if any (e.g. a repaired cross-reference table). */
  warnings: string[];
  /** Operation-specific facts the worker reported; only `flatten` sends any. */
  info?: TransformInfo;
}

export interface TransformFailure {
  ok: false;
  code: TransformErrorCode;
  message: string;
  /** Sanitized qpdf output for the details panel. */
  detail: string;
}

export type TransformResult = TransformSuccess | TransformFailure;

/** Message posted to the worker. `bytes` is transferred, not copied. */
interface TransformWorkerRequest {
  op: TransformOperation;
  bytes: ArrayBuffer;
  /** Flags, then `--`, then the input and output paths. */
  args: string[];
  /** The JSON update a `stamp` run applies; no other operation sends one. */
  update?: ArrayBuffer;
}

/** Raw worker report; `interpretTransformResponse` classifies it. */
export interface TransformWorkerResponse {
  /** "checked" and preflight "refused" both finish without output bytes. */
  stage: "startup" | "inspect" | "run" | "checked" | "refused";
  exitCode: number;
  /** Combined stdout/stderr captured from qpdf. */
  output: string;
  /** Output bytes — present only when `stage` is "run" and it succeeded. */
  bytes: ArrayBuffer | null;
  info?: TransformInfo;
}

/** Words that vary by tool: what it does, for the two messages that say so. */
export interface TransformWording {
  /** "compress", "rotate" — completes "…then <verb> the result here." */
  verb: string;
  /** "Compression", "Rotation" — starts "<noun> finished but produced no output." */
  noun: string;
  refusal?: (issues: UnsupportedField[]) => string;
}

export function encryptedMessage(wording: TransformWording): string {
  return `This PDF is password-protected. Remove the password first with the PDF Password Remover, then ${wording.verb} the result here.`;
}

/**
 * Classify qpdf's combined stdout/stderr into an actionable error.
 *
 * Password cases are checked first: an encrypted input tends to produce a
 * password complaint followed by a structural one.
 */
export function classifyTransformError(
  output: string,
  exitCode: number,
  wording: TransformWording,
): TransformFailure {
  const detail = output.trim();
  const lower = detail.toLowerCase();

  const fail = (
    code: TransformErrorCode,
    message: string,
  ): TransformFailure => ({ ok: false, code, message, detail });

  if (lower.includes("invalid password")) {
    return fail("encrypted", encryptedMessage(wording));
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
 * The worker runs `--show-encryption` first and stops on any encryption.
 * A file that opens without a password (owner password only) would otherwise
 * come back with its restrictions quietly kept or quietly dropped, and either
 * is a surprise. The unlock tool makes removing them an explicit step.
 */
export function interpretTransformResponse(
  response: TransformWorkerResponse,
  wording: TransformWording,
): TransformResult {
  const { stage, exitCode, bytes } = response;
  // Scrub once, here, so no raw qpdf text can reach the UI unredacted.
  const output = redactQpdfSecrets(response.output);

  if (stage === "refused") {
    return {
      ok: false,
      code: "unknown",
      message:
        wording.refusal?.(response.info?.unsupported ?? []) ??
        "The PDF cannot be processed safely.",
      detail: "",
    };
  }

  if (stage === "startup") {
    return {
      ok: false,
      code: "worker-failed",
      message: "The PDF engine failed to start. Reload the page and try again.",
      detail: output,
    };
  }

  if (stage === "inspect") {
    if (!isQpdfSuccess(exitCode)) {
      return classifyTransformError(output, exitCode, wording);
    }

    if (!isNotEncrypted(output)) {
      return {
        ok: false,
        code: "encrypted",
        message: encryptedMessage(wording),
        detail: output,
      };
    }

    // The worker should have continued to the run pass.
    return {
      ok: false,
      code: "worker-failed",
      message: "The PDF engine stopped unexpectedly.",
      detail: output,
    };
  }

  if (stage === "checked") {
    // Only a `check` request ends here, and it never carries output bytes.
    return { ok: true, bytes: new Uint8Array(0), warnings: [] };
  }

  if (!isQpdfSuccess(exitCode)) {
    return classifyTransformError(output, exitCode, wording);
  }

  if (!bytes || bytes.byteLength === 0) {
    return {
      ok: false,
      code: "unknown",
      message: `${wording.noun} finished but produced no output.`,
      detail: output,
    };
  }

  return {
    ok: true,
    bytes: new Uint8Array(bytes),
    warnings: extractWarnings(output),
    ...(response.info ? { info: response.info } : {}),
  };
}

/**
 * Checks everything knowable *without* reading the file.
 *
 * Must be called before `file.arrayBuffer()`, so an oversized file is refused
 * before it is allocated in page memory.
 */
export function validateTransformMetadata(
  fileSize: number,
): TransformFailure | null {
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
export function validateTransformInput(
  bytes: Uint8Array,
): TransformFailure | null {
  const metadataProblem = validateTransformMetadata(bytes.length);
  if (metadataProblem) return metadataProblem;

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

/** Strip a trailing `.pdf`, leaving something safe to build a name from. */
export function pdfStem(originalName: string): string {
  const trimmed = originalName.trim();
  if (!trimmed) return "document";
  const withoutExtension = trimmed.replace(/\.pdf$/i, "");
  return withoutExtension.length > 0 ? withoutExtension : "document";
}

/**
 * Run one request in a fresh worker.
 *
 * A fresh worker per run drops the file's bytes as soon as it answers. The
 * returned `cancel` terminates it; a cancelled run never settles, so a caller
 * that has moved on is never handed a stale result.
 */
export function runTransform(
  op: TransformOperation,
  bytes: Uint8Array,
  args: string[],
  wording: TransformWording,
  update?: Uint8Array,
): { promise: Promise<TransformResult>; cancel: () => void } {
  // qpdf's UMD bundle requires a classic worker.
  const worker = new Worker(TRANSFORM_WORKER_URL);
  let settled = false;

  const promise = new Promise<TransformResult>((resolve) => {
    worker.onmessage = (event: MessageEvent<TransformWorkerResponse>) => {
      worker.terminate();
      if (settled) return;
      settled = true;
      resolve(interpretTransformResponse(event.data, wording));
    };
    worker.onerror = (event) => {
      // Handled here: a worker cancelled while loading qpdf (Clear during
      // the file check) aborts importScripts, and Firefox and WebKit would
      // otherwise report that as an uncaught page error.
      event.preventDefault();
      worker.terminate();
      if (settled) return;
      settled = true;
      resolve({
        ok: false,
        code: "worker-failed",
        message:
          "The PDF engine failed to load. Reload the page and try again.",
        detail: "",
      });
    };
  });

  const buffer = bytes.buffer as ArrayBuffer;
  const updateBuffer = update?.buffer as ArrayBuffer | undefined;
  const request: TransformWorkerRequest = {
    op,
    bytes: buffer,
    args,
    ...(updateBuffer ? { update: updateBuffer } : {}),
  };
  worker.postMessage(request, updateBuffer ? [buffer, updateBuffer] : [buffer]);

  return {
    promise,
    cancel: () => {
      settled = true;
      worker.terminate();
    },
  };
}

/**
 * Ask qpdf whether a chosen file may be used at all, before anything shows it.
 *
 * pdf.js opens a PDF protected only by an owner password, and can report
 * such a file as unrestricted when its permission field is unreadable. So the
 * decision is qpdf's, made once on selection: the size limit, the PDF header,
 * then `--show-encryption`. Only a file that passes is handed to pdf.js for
 * thumbnails, metadata or rendering.
 */
export function checkPdfFile(
  file: File,
  wording: TransformWording,
): { promise: Promise<TransformFailure | null>; cancel: () => void } {
  let cancelInner: (() => void) | null = null;
  let cancelled = false;

  const promise = (async (): Promise<TransformFailure | null> => {
    const early = validateTransformMetadata(file.size);
    if (early) return early;
    const bytes = new Uint8Array(await file.arrayBuffer());
    const invalid = validateTransformInput(bytes);
    if (invalid) return invalid;
    if (cancelled) return new Promise<never>(() => {});
    const run = runTransform(
      "check",
      bytes,
      ["--", TRANSFORM_INPUT_PATH, TRANSFORM_OUTPUT_PATH],
      wording,
    );
    cancelInner = run.cancel;
    const result = await run.promise;
    return result.ok ? null : result;
  })();

  return {
    promise,
    cancel: () => {
      cancelled = true;
      cancelInner?.();
    },
  };
}
