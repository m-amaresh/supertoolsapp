/**
 * Show and strip a PDF's document-level metadata.
 *
 * A PDF carries it in two places: the Info dictionary in the trailer (Title,
 * Author, Creator, Producer, dates) and an XMP packet hung off the catalog,
 * which usually repeats the same facts and often adds more — the editing
 * history, the software's document ID, sometimes a username. qpdf's
 * `--remove-info` and `--remove-metadata` drop both (verified against the
 * bundled qpdf 12.2.0: neither the Info keys nor the XMP packet survive).
 *
 * What it does *not* touch is stated plainly to the reader, because a
 * "metadata remover" that leaves an author's name in a comment is worse than
 * none: annotation authors, form-field values, attachments, per-image XMP and
 * whatever the page content itself says.
 *
 * Reading uses pdf.js, which the page already loads for thumbnails; only the
 * stripping goes through qpdf.
 */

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

export function buildMetadataArgs(
  inputPath: string,
  outputPath: string,
): string[] {
  return ["--remove-info", "--remove-metadata", "--", inputPath, outputPath];
}

const WORDING: TransformWording = {
  verb: "clean",
  noun: "Metadata removal",
};

/** Strip the metadata in a fresh worker. */
export function runStripMetadata(bytes: Uint8Array): {
  promise: Promise<TransformResult>;
  cancel: () => void;
} {
  return runTransform(
    "metadata",
    bytes,
    buildMetadataArgs(TRANSFORM_INPUT_PATH, TRANSFORM_OUTPUT_PATH),
    WORDING,
  );
}

/** `report.pdf` -> `report-clean.pdf`. */
export function cleanedFileName(originalName: string): string {
  return `${pdfStem(originalName)}-clean.pdf`;
}

export interface MetadataField {
  /** Where it lives: the Info dictionary or the XMP packet. */
  source: "info" | "xmp";
  label: string;
  value: string;
}

/** Info keys in the order a reader expects, with friendlier labels. */
const INFO_LABELS: [string, string][] = [
  ["Title", "Title"],
  ["Author", "Author"],
  ["Subject", "Subject"],
  ["Keywords", "Keywords"],
  ["Creator", "Created with"],
  ["Producer", "PDF producer"],
  ["CreationDate", "Created"],
  ["ModDate", "Modified"],
  ["Trapped", "Trapped"],
];

/**
 * Keys pdf.js adds to `info` that describe the file rather than come from
 * its Info dictionary. They are not metadata anyone wrote and nothing removes
 * them, so listing them would make the tool look like it failed.
 */
const PDFJS_DERIVED = new Set([
  "PDFFormatVersion",
  "Language",
  "EncryptFilterName",
  "IsLinearized",
  "IsAcroFormPresent",
  "IsXFAPresent",
  "IsCollectionPresent",
  "IsSignaturesPresent",
]);

/**
 * Turn a PDF date (`D:20240315093000+01'00'`) into `2024-03-15 09:30:00 +01:00`,
 * at the precision the document gave: `D:2024` is shown as `2024`, not as
 * 1 January. Anything that does not parse completely is shown as written.
 */
export function formatPdfDate(raw: string): string {
  const match =
    /^(?:D:)?(\d{4})(\d{2})?(\d{2})?(\d{2})?(\d{2})?(\d{2})?([Zz](?:00'?00'?)?|[+-]\d{2}(?:'\d{2}'?|\d{2}|')?)?$/.exec(
      raw.trim(),
    );
  // Each part needs the one before it: D:2024 then 03 then 15, and so on.
  if (!match) return raw;
  const [, y, mo, d, h, mi, s, zone] = match;
  let text = y;
  if (mo !== undefined) text += `-${mo}`;
  if (d !== undefined) text += `-${d}`;
  // An hour alone is "12h": "12:00" would claim minutes the date lacks.
  if (h !== undefined)
    text +=
      mi === undefined
        ? ` ${h}h`
        : ` ${h}:${mi}${s !== undefined ? `:${s}` : ""}`;
  if (zone) {
    text +=
      zone[0].toUpperCase() === "Z"
        ? " UTC"
        : ` ${zone.replace(/'/g, "").replace(/^([+-]\d{2})(\d{2})$/, "$1:$2")}`;
  }
  return text;
}

function stringify(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  if (typeof value === "string") return value.trim() || null;
  if (typeof value === "number" || typeof value === "boolean") {
    return String(value);
  }
  if (Array.isArray(value)) {
    const parts = value.map(stringify).filter((part) => part !== null);
    return parts.length > 0 ? parts.join(", ") : null;
  }
  // pdf.js hands names back as objects with a `name` field.
  if (typeof value === "object" && "name" in value) {
    return stringify((value as { name: unknown }).name);
  }
  return null;
}

/** Longest value shown in full; past this it is cut, since XMP can be long. */
const MAX_VALUE_LENGTH = 200;

function clip(value: string): string {
  return value.length > MAX_VALUE_LENGTH
    ? `${value.slice(0, MAX_VALUE_LENGTH)}…`
    : value;
}

/**
 * Flatten what pdf.js's `getMetadata()` returns into rows worth showing.
 *
 * Info keys come first in their usual order, then any custom Info keys, then
 * every XMP property. Empty values are left out: an empty Title is not
 * something anyone needs to remove.
 */
export function collectMetadataFields(
  info: Record<string, unknown>,
  xmp: Record<string, unknown> | null,
): MetadataField[] {
  const fields: MetadataField[] = [];
  const seen = new Set<string>();

  for (const [key, label] of INFO_LABELS) {
    seen.add(key);
    const value = stringify(info[key]);
    if (value === null) continue;
    const shown = key.endsWith("Date") ? formatPdfDate(value) : value;
    fields.push({ source: "info", label, value: clip(shown) });
  }

  // pdf.js gathers non-standard Info keys under `Custom` — a Map in pdf.js
  // 6, a plain object in older builds. Object.entries on a Map is empty, which
  // silently dropped every custom field.
  const custom = info.Custom;
  const customEntries: [string, unknown][] =
    custom instanceof Map
      ? [...custom.entries()].map(([key, value]) => [String(key), value])
      : custom && typeof custom === "object"
        ? Object.entries(custom)
        : [];
  for (const [key, raw] of customEntries) {
    const value = stringify(raw);
    if (value !== null) {
      fields.push({ source: "info", label: key, value: clip(value) });
    }
  }

  for (const [key, raw] of Object.entries(info)) {
    if (seen.has(key) || key === "Custom" || PDFJS_DERIVED.has(key)) continue;
    const value = stringify(raw);
    if (value !== null) {
      fields.push({ source: "info", label: key, value: clip(value) });
    }
  }

  if (xmp) {
    for (const [key, raw] of Object.entries(xmp)) {
      const value = stringify(raw);
      if (value !== null) {
        fields.push({ source: "xmp", label: key, value: clip(value) });
      }
    }
  }

  return fields;
}

/** Sentence for the result, from what was found before stripping. */
export function describeRemoval(fields: MetadataField[]): string {
  if (fields.length === 0) {
    return "No document metadata was found, so the copy is the same document with nothing to strip.";
  }
  const count = fields.length;
  return `Removed ${count} metadata ${count === 1 ? "field" : "fields"}.`;
}
