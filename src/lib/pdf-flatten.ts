/**
 * Flatten a PDF's form fields and annotations into its page content.
 *
 * `--flatten-annotations=all` draws each annotation's appearance stream into
 * the page and removes the annotation and the form. A field is only drawn if
 * it has an appearance, so the worker first makes sure every filled text and
 * choice field has one (see `prepareFlatten` in the worker), and
 * `--generate-appearances` creates them. Checkboxes and radio buttons keep
 * the appearance the filling program gave them.
 */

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
  return runTransform(
    "flatten",
    bytes,
    buildFlattenArgs(TRANSFORM_INPUT_PATH, TRANSFORM_OUTPUT_PATH),
    WORDING,
  );
}

/** `form.pdf` -> `form-flattened.pdf`. */
export function flattenedFileName(originalName: string): string {
  return `${pdfStem(originalName)}-flattened.pdf`;
}

/** What the reader is told once the run finishes. */
export function describeFlatten(info: TransformInfo | undefined): string {
  const fields = info?.fields ?? 0;
  if (fields === 0) {
    return "Flattened. This PDF had no form fields; any comments, highlights and other annotations are now part of the page.";
  }
  const drawn =
    info && info.generated > 0
      ? ` ${info.generated} filled ${info.generated === 1 ? "field had" : "fields had"} no saved appearance and ${info.generated === 1 ? "was" : "were"} drawn from ${info.generated === 1 ? "its" : "their"} value.`
      : "";
  return `Flattened ${fields} form ${fields === 1 ? "field" : "fields"} into the page.${drawn}`;
}
