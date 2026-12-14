/**
 * Stamp text onto every page of a PDF: page numbers and watermarks.
 *
 * Each page's stamp is a form XObject drawn after the page's own content,
 * added through qpdf's JSON update (`--update-from-json`), so the output is
 * still qpdf's. The page's original content streams are kept byte for byte,
 * wrapped in q/Q so a graphics state they leave behind cannot shift the
 * stamp.
 *
 * qpdf's own `--overlay` was the first design and is not usable: the bundled
 * engine wraps the *original* page in a form clipped to its TrimBox and
 * centres that in the MediaBox, so on a page whose CropBox or TrimBox is off
 * centre the original content moves or is cut away, and the overlay itself
 * is scaled to the TrimBox. Writing the content directly avoids both.
 *
 * Geometry comes from the page dictionaries themselves (read as JSON by the
 * worker's `pages` operation): the visible box is the CropBox clipped to the
 * MediaBox, and /Rotate turns it for display. Each stamp is laid out in
 * display coordinates — "bottom centre" means the bottom of the page as the
 * reader sees it — and its form's /Matrix maps that onto the page.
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

/** Scratch path of the JSON update inside the worker's filesystem. */
export const STAMP_UPDATE_PATH = "stamp-update.json";

/** Longest stamp text, in characters. */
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

/**
 * Why `text` cannot be stamped, or null. Checks the full text as typed, so a
 * pasted string over the limit is reported rather than cut short.
 */
export function stampTextProblem(text: string): string | null {
  const length = [...text].length;
  if (length > MAX_STAMP_TEXT) {
    return `Keep the text to ${MAX_STAMP_TEXT} characters or fewer (it has ${length}).`;
  }
  const encoded = encodeWinAnsi(text);
  return encoded.ok ? null : unsupportedCharacterMessage(encoded.character);
}

/** A number for a content stream or a JSON update: at most 3 decimals. */
function round(value: number): number {
  return Math.round(value * 1000) / 1000;
}

function num(value: number): string {
  return String(round(value));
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

/** Helvetica's cap height and descender, in em. */
const CAP_HEIGHT = 0.718;
const DESCENDER = 0.207;

/**
 * How far Helvetica-Bold's glyphs for these codes can reach above and below
 * the baseline, per point of font size. ASCII stays within the brackets and
 * parentheses (0.734 up, 0.208 down); anything else may carry an accent or
 * cedilla, so the font's bounding box (0.962, 0.228) is used.
 */
function verticalExtent(codes: number[]): { top: number; bottom: number } {
  return codes.every((code) => code < 0x80)
    ? { top: 0.734, bottom: 0.208 }
    : { top: 0.962, bottom: 0.228 };
}

/**
 * Why a page number cannot fit on a page of this size, or null: it must fit
 * between the margins across, and its line between them down.
 */
export function pageNumberFitProblem(
  text: string,
  size: DisplayedSize,
  fontSize: number,
): string | null {
  const encoded = encodeWinAnsi(text);
  if (!encoded.ok) return unsupportedCharacterMessage(encoded.character);
  const width = textWidth(encoded.codes, fontSize);
  const room = size.width - 2 * STAMP_MARGIN;
  if (width > room) {
    return `“${text}” is ${Math.ceil(width)} pt wide at ${fontSize} pt, and a ${Math.floor(size.width)} pt wide page has room for ${Math.max(0, Math.floor(room))} pt. Use shorter text or a smaller size.`;
  }
  if (fontSize * (CAP_HEIGHT + DESCENDER) > size.height - 2 * STAMP_MARGIN) {
    return `A ${Math.floor(size.height)} pt tall page is too short for ${fontSize} pt text inside the margins.`;
  }
  return null;
}

/**
 * The page number content for every page, or the first page it cannot fit
 * on. Pages left unnumbered get "".
 */
export function pageNumberContents(
  sizes: DisplayedSize[],
  options: PageNumberOptions,
): { ok: true; contents: string[] } | { ok: false; message: string } {
  const texts = pageNumberTexts(sizes.length, options);
  const contents: string[] = [];
  for (const [index, text] of texts.entries()) {
    if (text === null) {
      contents.push("");
      continue;
    }
    const problem = pageNumberFitProblem(text, sizes[index], options.fontSize);
    if (problem) {
      return {
        ok: false,
        message: `Page ${index + 1} cannot fit its number. ${problem}`,
      };
    }
    contents.push(
      pageNumberContent(text, sizes[index], options.position, options.fontSize),
    );
  }
  return { ok: true, contents };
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
  // Keep the capitals inside the top margin, the descenders inside the
  // bottom one.
  const y =
    vertical === "top"
      ? size.height - STAMP_MARGIN - fontSize * CAP_HEIGHT
      : STAMP_MARGIN + fontSize * DESCENDER;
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

/** The watermark keeps this share of the page clear at its edges. */
const WATERMARK_FIT = 0.9;

/**
 * Content stream that draws the watermark centred on the page, in bold,
 * sized to span a share of the page's diagonal (or width, when level) and
 * shrunk if needed so the whole text, turned to its angle, stays on the
 * page: a single letter would otherwise grow taller than the page.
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
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  // The text's box per point of font size, turned to the angle: everything
  // a glyph can draw above and below the baseline, accents included.
  const { top, bottom } = verticalExtent(encoded.codes);
  const unitHeight = top + bottom;
  const fontSize = Math.min(
    (line * WATERMARK_SPAN[options.size]) / unitWidth,
    (size.width * WATERMARK_FIT) / (unitWidth * cos + unitHeight * sin),
    (size.height * WATERMARK_FIT) / (unitWidth * sin + unitHeight * cos),
  );
  const width = unitWidth * fontSize;
  // How far the middle of that box sits above the baseline. Centring the
  // cap height alone left a descender (g, y) hanging off a level watermark
  // that was sized to fit.
  const middle = (fontSize * (top - bottom)) / 2;
  // Start of the baseline, so the box's centre lands on the page's centre.
  const x = size.width / 2 - cos * (width / 2) + sin * middle;
  const y = size.height / 2 - sin * (width / 2) - cos * middle;
  const [r, g, b] = WATERMARK_RGB[options.color];
  return `q /GS1 gs ${num(r)} ${num(g)} ${num(b)} rg BT /F2 1 Tf ${num(cos * fontSize)} ${num(sin * fontSize)} ${num(-sin * fontSize)} ${num(cos * fontSize)} ${num(x)} ${num(y)} Tm ${pdfString(encoded.codes)} Tj ET Q\n`;
}

// ── Page geometry, from qpdf's JSON ──

/** A PDF value as qpdf's JSON v2 writes it: names "/X", references "5 0 R". */
export type QpdfJsonValue =
  | string
  | number
  | boolean
  | null
  | QpdfJsonValue[]
  | { [key: string]: QpdfJsonValue };

type QpdfDict = { [key: string]: QpdfJsonValue };

interface QpdfObject {
  value?: QpdfJsonValue;
  stream?: { dict: QpdfDict; data?: string };
}

/** qpdf objects with the page tree flattened into document order. */
export interface StampPagesJson {
  pages: { object: string }[];
  qpdf: [{ maxobjectid: number }, Record<string, QpdfObject>];
}

const REFERENCE = /^\d+ \d+ R$/;

function isReference(value: QpdfJsonValue | undefined): value is string {
  return typeof value === "string" && REFERENCE.test(value);
}

function isDict(value: QpdfJsonValue | undefined): value is QpdfDict {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Inheritance is followed no further than this (it also stops a cycle). */
const MAX_TREE_DEPTH = 64;

/** A page's visible box in its own user space, and its display rotation. */
export interface PageGeometry {
  /** [left, bottom, right, top]: the CropBox clipped to the MediaBox. */
  box: [number, number, number, number];
  rotate: 0 | 90 | 180 | 270;
  /**
   * Points per user-space unit: the page's /UserUnit, 1 unless it sets one.
   * A page with /UserUnit 3 is drawn three times larger than its box.
   */
  unit: number;
}

/**
 * The size a page is displayed at, in points: its box, turned by its
 * rotation and scaled by its /UserUnit, so margins and font sizes are
 * physical sizes on every page.
 */
export function displayedSize(geometry: PageGeometry): DisplayedSize {
  const [left, bottom, right, top] = geometry.box;
  const width = (right - left) * geometry.unit;
  const height = (top - bottom) * geometry.unit;
  return geometry.rotate === 90 || geometry.rotate === 270
    ? { width: height, height: width }
    : { width, height };
}

/**
 * The matrix from display coordinates in points (origin at the bottom left
 * of the page as the reader sees it) to the page's user space. /Rotate turns
 * the page clockwise for display, so this turns display space back, and
 * /UserUnit scales points back to the page's units.
 */
export function displayMatrix(geometry: PageGeometry): number[] {
  const [left, bottom, right, top] = geometry.box;
  const k = 1 / geometry.unit;
  switch (geometry.rotate) {
    case 90:
      return [0, k, -k, 0, right, bottom];
    case 180:
      return [-k, 0, 0, -k, right, top];
    case 270:
      return [0, -k, k, 0, left, top];
    default:
      return [k, 0, 0, k, left, bottom];
  }
}

class StampJson {
  readonly objects: Record<string, QpdfObject>;
  constructor(json: StampPagesJson) {
    const objects = json?.qpdf?.[1];
    if (
      !Array.isArray(json?.pages) ||
      !objects ||
      typeof objects !== "object"
    ) {
      throw new Error("qpdf did not describe the document's pages.");
    }
    this.objects = objects;
  }

  /** Follow a reference to its value; anything else is itself. */
  resolve(value: QpdfJsonValue | undefined): QpdfJsonValue | undefined {
    return isReference(value) ? this.objects[`obj:${value}`]?.value : value;
  }

  /** A page attribute, inherited from the page tree when the page lacks it. */
  inherited(page: QpdfDict, key: string): QpdfJsonValue | undefined {
    let node: QpdfDict | undefined = page;
    for (let depth = 0; node && depth < MAX_TREE_DEPTH; depth++) {
      if (node[key] !== undefined) return node[key];
      const parent = this.resolve(node["/Parent"]);
      node = isDict(parent) ? parent : undefined;
    }
    return undefined;
  }

  rectangle(value: QpdfJsonValue | undefined) {
    const array = this.resolve(value);
    if (!Array.isArray(array) || array.length !== 4) return null;
    const numbers = array.map((item) => this.resolve(item));
    if (!numbers.every((n) => typeof n === "number" && Number.isFinite(n))) {
      return null;
    }
    const [a, b, c, d] = numbers as number[];
    return [Math.min(a, c), Math.min(b, d), Math.max(a, c), Math.max(b, d)] as [
      number,
      number,
      number,
      number,
    ];
  }

  page(ref: string): QpdfDict {
    const value = this.objects[`obj:${ref}`]?.value;
    if (!isDict(value)) throw new Error("qpdf could not read a page.");
    return value;
  }

  geometry(page: QpdfDict): PageGeometry {
    // Letter, as PDF readers assume for a page with no usable MediaBox.
    const media = this.rectangle(this.inherited(page, "/MediaBox")) ?? [
      0, 0, 612, 792,
    ];
    const crop = this.rectangle(this.inherited(page, "/CropBox")) ?? media;
    const box: [number, number, number, number] = [
      Math.max(crop[0], media[0]),
      Math.max(crop[1], media[1]),
      Math.min(crop[2], media[2]),
      Math.min(crop[3], media[3]),
    ];
    const visible = box[2] > box[0] && box[3] > box[1] ? box : media;
    const rotation = this.resolve(this.inherited(page, "/Rotate"));
    const turned =
      typeof rotation === "number" && Number.isInteger(rotation)
        ? ((rotation % 360) + 360) % 360
        : 0;
    // Readers ignore a rotation that is not a multiple of 90.
    const rotate = (turned % 90 === 0 ? turned : 0) as PageGeometry["rotate"];
    // /UserUnit belongs to the page itself and is not inherited (PDF 1.6,
    // at most 75,000); anything unusable reads as the default.
    const declared = this.resolve(page["/UserUnit"]);
    const unit =
      typeof declared === "number" &&
      Number.isFinite(declared) &&
      declared > 0 &&
      declared <= 75_000
        ? declared
        : 1;
    return { box: visible, rotate, unit };
  }
}

/** Every page's geometry, in page order. */
export function readPageGeometry(json: StampPagesJson): PageGeometry[] {
  const doc = new StampJson(json);
  return json.pages.map(({ object }) => doc.geometry(doc.page(object)));
}

// ── The update ──

function base64(text: string): string {
  // Content streams here are ASCII: text is escaped by pdfString.
  return btoa(text);
}

/** Resource name prefix, unlikely to meet one already on a page. */
const XOBJECT_NAME = "/SuperToolsStamp";

/**
 * A qpdf JSON update that adds `contents[i]` (display-space content, "" for
 * none) to page i. Each stamp becomes a form XObject with its own fonts and
 * opacity, so only the page's /XObject resources and /Contents change.
 */
export function buildStampUpdate(
  json: StampPagesJson,
  contents: string[],
  opacity = 1,
): string {
  const doc = new StampJson(json);
  const geometry = readPageGeometry(json);
  const maxId = json.qpdf[0]?.maxobjectid;
  if (!Number.isInteger(maxId)) {
    throw new Error("qpdf did not report the document's object count.");
  }
  let nextId = maxId + 1;
  const update: Record<string, QpdfObject> = {};
  const add = (object: QpdfObject) => {
    const ref = `${nextId++} 0 R`;
    update[`obj:${ref}`] = object;
    return ref;
  };
  /** The writable copy of an existing dictionary object, or null. */
  const edit = (ref: string): QpdfDict | null => {
    const key = `obj:${ref}`;
    if (!update[key]) {
      const value = doc.objects[key]?.value;
      if (!isDict(value)) return null;
      update[key] = { value: structuredClone(value) };
    }
    return update[key].value as QpdfDict;
  };

  const alpha = round(Math.min(1, Math.max(0, opacity)));
  // Everything every stamp shares is written once: the fonts, the opacity,
  // the stamps' own resources dictionary and the "q" that opens a page.
  let shared: { resources: string; open: string } | null = null;
  const sharedObjects = () => {
    shared ??= {
      resources: add({
        value: {
          "/Font": {
            "/F1": add({
              value: {
                "/Type": "/Font",
                "/Subtype": "/Type1",
                "/BaseFont": "/Helvetica",
                "/Encoding": "/WinAnsiEncoding",
              },
            }),
            "/F2": add({
              value: {
                "/Type": "/Font",
                "/Subtype": "/Type1",
                "/BaseFont": "/Helvetica-Bold",
                "/Encoding": "/WinAnsiEncoding",
              },
            }),
          },
          "/ExtGState": {
            "/GS1": add({
              value: { "/Type": "/ExtGState", "/ca": alpha, "/CA": alpha },
            }),
          },
        },
      }),
      open: add({ stream: { dict: {}, data: base64("q\n") } }),
    };
    return shared;
  };

  const sharedCopies = new WeakMap<QpdfDict, string>();
  /** The page's own resources dictionary, made writable. */
  const pageResources = (page: QpdfDict): QpdfDict => {
    const own = page["/Resources"];
    if (isReference(own)) {
      const target = edit(own);
      if (target) return target;
    } else if (isDict(own)) {
      return own;
    }
    // Inherited (or missing): give the page its own, so the change stays on
    // this page and the rest of the tree is untouched.
    const inherited =
      own === undefined ? doc.inherited(page, "/Resources") : undefined;
    if (isReference(inherited) && edit(inherited)) {
      page["/Resources"] = inherited;
      return edit(inherited) as QpdfDict;
    }
    // A direct dictionary on an ancestor is copied once, into a new object
    // every page that inherits it shares: copying it into each page would
    // grow the update with pages × resources, which a small file can make
    // enormous.
    if (isDict(inherited)) {
      let ref = sharedCopies.get(inherited);
      if (!ref) {
        ref = add({ value: structuredClone(inherited) });
        sharedCopies.set(inherited, ref);
      }
      page["/Resources"] = ref;
      return edit(ref) as QpdfDict;
    }
    const copy: QpdfDict = {};
    page["/Resources"] = copy;
    return copy;
  };

  const counters = new WeakMap<QpdfDict, number>();
  const addXObject = (page: QpdfDict, form: string): string => {
    const resources = pageResources(page);
    let xobjects: QpdfDict | null = null;
    const existing = resources["/XObject"];
    if (isReference(existing)) xobjects = edit(existing);
    else if (isDict(existing)) xobjects = existing;
    if (!xobjects) {
      xobjects = {};
      resources["/XObject"] = xobjects;
    }
    let n = counters.get(xobjects) ?? 1;
    while (xobjects[`${XOBJECT_NAME}${n}`] !== undefined) n++;
    counters.set(xobjects, n + 1);
    const name = `${XOBJECT_NAME}${n}`;
    xobjects[name] = form;
    return name;
  };

  let references = 0;
  /** A page's content streams, as references, whichever form /Contents takes. */
  const contentRefs = (page: QpdfDict): string[] => {
    const value = page["/Contents"];
    const list = isReference(value)
      ? doc.objects[`obj:${value}`]?.stream
        ? [value]
        : doc.resolve(value)
      : value;
    if (isReference(list)) {
      if (++references > MAX_CONTENT_REFS) throw new Error(STAMP_LIMIT_MESSAGE);
      return [list];
    }
    if (!Array.isArray(list)) return [];
    references += list.length;
    if (references > MAX_CONTENT_REFS) throw new Error(STAMP_LIMIT_MESSAGE);
    return list.filter(isReference);
  };

  json.pages.forEach(({ object }, index) => {
    const content = contents[index] ?? "";
    if (!content) return;
    const page = edit(object);
    if (!page) throw new Error("qpdf could not read a page.");
    const { resources, open } = sharedObjects();
    const size = displayedSize(geometry[index]);
    const form = add({
      stream: {
        dict: {
          "/Type": "/XObject",
          "/Subtype": "/Form",
          "/BBox": [0, 0, round(size.width), round(size.height)],
          // Scale terms keep six significant digits: three decimals would put
          // a /UserUnit page's stamp visibly off its box. Preserve the box
          // origin exactly since its rounding error scales with /UserUnit.
          "/Matrix": displayMatrix(geometry[index]).map((n, i) =>
            i < 4 ? Number(n.toPrecision(6)) : n,
          ),
          "/Resources": resources,
        },
        data: base64(content),
      },
    });
    const name = addXObject(page, form);
    const existing = contentRefs(page);
    // The page's own content is wrapped in q … Q, so whatever state it
    // leaves cannot move or recolour the stamp.
    const draw = `q ${name} Do Q\n`;
    page["/Contents"] =
      existing.length > 0
        ? [
            open,
            ...existing,
            add({ stream: { dict: {}, data: base64(`Q\n${draw}`) } }),
          ]
        : [add({ stream: { dict: {}, data: base64(draw) } })];
  });

  return JSON.stringify({ qpdf: [{ jsonversion: 2 }, update] });
}

// ── Running ──

export function buildPagesArgs(inputPath: string, outputPath: string) {
  return [
    "--json-output",
    "--json-key=qpdf",
    "--json-stream-data=none",
    "--",
    inputPath,
    outputPath,
  ];
}

export function buildStampArgs(inputPath: string, outputPath: string) {
  return [
    `--update-from-json=${STAMP_UPDATE_PATH}`,
    "--",
    inputPath,
    outputPath,
  ];
}

// Cap expanded work independently of the original PDF's compressed size.
const MAX_PAGE_JSON = 32 * 1024 * 1024;
const MAX_OBJECTS = 200_000;
const MAX_CONTENT_REFS = 250_000;
export const MAX_STAMP_PAGES = 10_000;
/** A page tree with a loop, a page listed twice, or a branch without pages. */
export const DAMAGED_TREE =
  "This PDF's list of pages is damaged, so its pages cannot be stamped reliably. Open it in a PDF reader, save a copy, and try again with the copy.";
export const STAMP_LIMIT_MESSAGE =
  "This PDF is too complex to stamp. Split it into smaller documents and try again.";

/** Read the tree directly. qpdf's optional pages summary expands shared
 * /Contents arrays once for every page before we can enforce a limit. */
export function parseStampPages(bytes: Uint8Array): StampPagesJson {
  if (bytes.byteLength > MAX_PAGE_JSON) throw new Error(STAMP_LIMIT_MESSAGE);
  const { qpdf } = JSON.parse(new TextDecoder().decode(bytes));
  const json: StampPagesJson = { qpdf, pages: [] };
  const doc = new StampJson(json);
  if (Object.keys(doc.objects).length > MAX_OBJECTS)
    throw new Error(STAMP_LIMIT_MESSAGE);
  const trailer = doc.objects.trailer?.value;
  const root = isDict(trailer) ? doc.resolve(trailer["/Root"]) : null;
  const pending = [isDict(root) ? root["/Pages"] : null];
  const seen = new Set<string>();
  while (pending.length) {
    const ref = pending.pop();
    if (!isReference(ref) || seen.has(ref)) throw new Error(DAMAGED_TREE);
    seen.add(ref);
    const node = doc.page(ref);
    const kids = doc.resolve(node["/Kids"]);
    // A node is a page if it says so, or if it is a leaf that does not claim
    // to be an intermediate node: qpdf's own page list accepts a page that
    // is missing its /Type, and so does every reader.
    if (
      node["/Type"] === "/Page" ||
      (!Array.isArray(kids) && node["/Type"] !== "/Pages")
    ) {
      if (json.pages.length >= MAX_STAMP_PAGES)
        throw new Error(STAMP_LIMIT_MESSAGE);
      json.pages.push({ object: ref });
      continue;
    }
    if (!Array.isArray(kids)) throw new Error(DAMAGED_TREE);
    if (pending.length + seen.size + kids.length > MAX_OBJECTS)
      throw new Error(STAMP_LIMIT_MESSAGE);
    for (let i = kids.length - 1; i >= 0; i--) pending.push(kids[i]);
  }
  if (!json.pages.length) throw new Error("This document has no pages.");
  return json;
}

export type StampOptions = PageNumberOptions | WatermarkOptions;
export type StampPreparation =
  | { ok: true; update: Uint8Array; count: number }
  | { ok: false; message: string };

export function prepareStamp(
  bytes: Uint8Array,
  options: StampOptions,
): StampPreparation {
  const json = parseStampPages(bytes);
  const sizes = readPageGeometry(json).map(displayedSize);
  const planned =
    "template" in options
      ? pageNumberContents(sizes, options)
      : {
          ok: true as const,
          contents: sizes.map((size) => watermarkContent(size, options)),
        };
  if (!planned.ok) return planned;
  const update = buildStampUpdate(
    json,
    planned.contents,
    "opacity" in options ? options.opacity : 1,
  );
  return {
    ok: true,
    update: new TextEncoder().encode(update),
    count: sizes.length,
  };
}

export function readStampPages(bytes: Uint8Array, wording: TransformWording) {
  return runTransform(
    "pages",
    bytes,
    buildPagesArgs(TRANSFORM_INPUT_PATH, TRANSFORM_OUTPUT_PATH),
    wording,
  );
}

export function runStamp(
  bytes: Uint8Array,
  update: Uint8Array,
  wording: TransformWording,
): { promise: Promise<TransformResult>; cancel: () => void } {
  return runTransform(
    "stamp",
    bytes,
    buildStampArgs(TRANSFORM_INPUT_PATH, TRANSFORM_OUTPUT_PATH),
    wording,
    update,
  );
}

/** `report.pdf` -> `report-numbered.pdf`, `report-watermarked.pdf`. */
export function stampedFileName(originalName: string, suffix: string) {
  return `${pdfStem(originalName)}-${suffix}.pdf`;
}
