/**
 * Flatten a PDF's form fields and annotations into its page content.
 *
 * The transform worker inspects visibility, widget appearances, and
 * regeneration risks before running qpdf. It returns a refusal without
 * document bytes when a known risk is detected. After a rewrite, leftover
 * widgets prevent download and remaining visible markup is reported.
 */

import { flattenRefusalMessage } from "./pdf-flatten-issues";
import {
  pdfStem,
  runTransform,
  TRANSFORM_INPUT_PATH,
  TRANSFORM_OUTPUT_PATH,
  type TransformInfo,
  type TransformResult,
  type TransformWording,
} from "./qpdf-transform";

export { formatBytes, MAX_PDF_BYTES } from "./qpdf";
export {
  validateTransformInput as validateRequest,
  validateTransformMetadata as validateRequestMetadata,
} from "./qpdf-transform";

export function buildFlattenArgs(
  inputPath: string,
  outputPath: string,
): string[] {
  return [
    "--generate-appearances",
    "--flatten-annotations=all",
    "--",
    inputPath,
    outputPath,
  ];
}

const WORDING: TransformWording = { verb: "flatten", noun: "Flattening" };

export function runFlatten(bytes: Uint8Array): {
  promise: Promise<TransformResult>;
  cancel: () => void;
} {
  const job = runTransform(
    "flatten",
    bytes,
    buildFlattenArgs(TRANSFORM_INPUT_PATH, TRANSFORM_OUTPUT_PATH),
    WORDING,
  );
  return { promise: job.promise.then(refuseUnflattened), cancel: job.cancel };
}

/**
 * Refuse a run that would not flatten the form faithfully: a field found
 * beforehand that would be drawn wrongly or lost, or form widgets left
 * behind, still there to edit and with what they held not drawn.
 */
export function refuseUnflattened(result: TransformResult): TransformResult {
  if (!result.ok) return result;
  const unsupported = result.info?.unsupported ?? [];
  if (unsupported.length > 0) {
    return {
      ok: false,
      code: "unknown",
      message: flattenRefusalMessage(unsupported),
      detail: "",
    };
  }
  const remaining = result.info?.remaining ?? 0;
  if (remaining === 0) return result;
  return {
    ok: false,
    code: "unknown",
    message: `${remaining} form ${remaining === 1 ? "field has" : "fields have"} no saved appearance that can be drawn (usually a checkbox or button), so ${remaining === 1 ? "it" : "they"} would stay editable. Open the form in a PDF editor, save it so every field gets an appearance, then flatten it here.`,
    detail: "",
  };
}

/** `form.pdf` -> `form-flattened.pdf`. */
export function flattenedFileName(originalName: string): string {
  return `${pdfStem(originalName)}-flattened.pdf`;
}

/** What the reader is told once the run finishes. */
export function describeFlatten(info: TransformInfo | undefined): string {
  const fields = info?.fields ?? 0;
  if (fields === 0) {
    return `Flattened. This PDF had no form fields; any comments, highlights and other annotations with an appearance are now part of the page.${leftover(info)}`;
  }
  const drawn =
    info && info.generated > 0
      ? ` ${info.generated} filled ${info.generated === 1 ? "field had" : "fields had"} no saved appearance, so text and list fields were redrawn from their values in a plain font.`
      : "";
  return `Flattened ${fields} form ${fields === 1 ? "field" : "fields"} into the page.${drawn}${leftover(info)}`;
}

/** Comments and markup qpdf had nothing to draw for, and so left as they were. */
function leftover(info: TransformInfo | undefined): string {
  const count = info?.annotations ?? 0;
  if (count === 0) return "";
  return ` ${count} ${count === 1 ? "comment or other annotation has" : "comments or other annotations have"} no saved appearance to draw, so ${count === 1 ? "it was" : "they were"} left as ${count === 1 ? "an annotation" : "annotations"} that can still be edited or deleted.`;
}
