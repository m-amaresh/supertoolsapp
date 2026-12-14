import type { UnsupportedField } from "./qpdf-transform";

/** Fields named in a refusal before "and N more". */
const NAMED = 3;

function quoted(fields: UnsupportedField[], start = true): string {
  const named: string[] = [];
  let unnamed = 0;
  for (const field of fields) {
    if (field.name) named.push(field.name);
    else unnamed++;
  }
  const names = named.slice(0, NAMED).map((name) => `“${name}”`);
  if (named.length > NAMED) names.push(`${named.length - NAMED} more`);
  if (unnamed)
    names.push(
      unnamed === 1
        ? start && !names.length
          ? "An unnamed field"
          : "an unnamed field"
        : `${unnamed} unnamed fields`,
    );
  if (names.length === 1) return names[0];
  return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

/** One sentence per kind of problem, naming the fields it affects. */
function describeUnsupported(fields: UnsupportedField[]): string {
  // qpdf can report several widgets for one named field. Count it once
  // per reason so the message also uses the right singular or plural verb.
  const of = (reason: UnsupportedField["reason"]) => {
    const seen = new Set<string>();
    return fields.filter((field) => {
      if (field.reason !== reason || seen.has(field.name)) return false;
      if (field.name) seen.add(field.name);
      return true;
    });
  };
  const sentences: string[] = [];
  if (of("no-view").length) {
    sentences.push(
      "It has an annotation hidden from screen view that flattening could make visible.",
    );
  }
  for (const [reason, consequence] of [
    ["password", "show a password field's value in plain text"],
    ["clipping", "risk cutting off single-line text"],
    ["multiline", "squeeze multi-line text onto one line and cut it off"],
    ["labels", "show a choice's internal code instead of its label"],
  ] as const) {
    const affected = of(reason);
    if (affected.length)
      sentences.push(
        `Redrawing ${quoted(affected, false)} would ${consequence}.`,
      );
  }
  const buttons = of("button");
  if (buttons.length > 0) {
    sentences.push(
      `${quoted(buttons)} may lose ${buttons.length === 1 ? "its selection" : "their selections"}. The PDF has no matching image of the checked box or selected radio button.`,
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

/** What to do about it: depends on whether fields, the annotation, or both. */
function advice(fields: UnsupportedField[]): string {
  const noView = fields.some((field) => field.reason === "no-view");
  const formFields = fields.some((field) => field.reason !== "no-view");
  const steps: string[] = [];
  if (formFields) {
    steps.push(
      "Open the PDF in a PDF editor and save it, so every field gets an appearance of its own, then flatten it again here.",
    );
  }
  if (noView) {
    steps.push(
      formFields
        ? "Remove the hidden annotation in the editor too, or flatten the PDF there."
        : "Remove the hidden annotation in a PDF editor, or flatten the PDF there.",
    );
  }
  return steps.join(" ");
}

export function flattenRefusalMessage(unsupported: UnsupportedField[]): string {
  return `This PDF cannot be flattened without changing what it shows. ${describeUnsupported(unsupported)} ${advice(unsupported)}`;
}
