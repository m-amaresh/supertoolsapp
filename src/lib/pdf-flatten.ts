/**
 * Flatten a PDF's form fields and annotations into its page content.
 *
 * `--flatten-annotations=all` draws each annotation's appearance stream into
 * the page and removes the annotation and the form. A field is only drawn if
 * it has a usable appearance, so the worker first makes sure every text and
 * choice field has one (see `prepareFlatten` in the worker), and
 * `--generate-appearances` creates them. Before that, it lists what qpdf
 * would draw wrongly or not at all (`unsupported`): a ticked checkbox with
 * no appearance, a multi-select list, or text the field's font cannot show.
 * Any of those refuses the run. After it, the worker counts the widgets and
 * annotations left on the pages: leftover widgets refuse the run, and
 * leftover comments are reported.
 */

import {
  pdfStem,
  runTransform,
  TRANSFORM_INPUT_PATH,
  TRANSFORM_OUTPUT_PATH,
  type TransformInfo,
  type TransformResult,
  type TransformWording,
  type UnsupportedField,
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

/** Fields named in a refusal before "and N more". */
const NAMED = 3;

function quoted(fields: UnsupportedField[]): string {
  const names = fields.slice(0, NAMED).map((field) => `“${field.name}”`);
  const more = fields.length - names.length;
  if (more > 0) names.push(`${more} more`);
  if (names.length === 1) return names[0];
  return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

/** One sentence per kind of problem, naming the fields it affects. */
function describeUnsupported(fields: UnsupportedField[]): string {
  const of = (reason: UnsupportedField["reason"]) =>
    fields.filter((field) => field.reason === reason);
  const sentences: string[] = [];
  const buttons = of("button");
  if (buttons.length > 0) {
    sentences.push(
      `${quoted(buttons)} ${buttons.length === 1 ? "is a ticked box" : "are ticked boxes"} with no saved appearance, so the tick would be lost.`,
    );
  }
  const lists = of("multi-select");
  if (lists.length > 0) {
    sentences.push(
      `${quoted(lists)} ${lists.length === 1 ? "is a list" : "are lists"} with several items chosen, which would be redrawn without the choices marked.`,
    );
  }
  const characters = of("characters");
  if (characters.length > 0) {
    sentences.push(
      `${quoted(characters)} ${characters.length === 1 ? "holds" : "hold"} characters such as “${characters[0].character}” that the form's font cannot show, which would be drawn as question marks.`,
    );
  }
  const binary = of("binary");
  if (binary.length > 0) {
    sentences.push(
      `${quoted(binary)} ${binary.length === 1 ? "holds a value" : "hold values"} that cannot be read as text.`,
    );
  }
  return sentences.join(" ");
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
      message: `This form cannot be flattened without losing what it holds. ${describeUnsupported(unsupported)} Open the form in a PDF editor and save it, so every field gets an appearance of its own, then flatten it here.`,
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
