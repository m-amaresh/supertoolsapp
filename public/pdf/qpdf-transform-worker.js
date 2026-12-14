/**
 * Single-document transform worker: compress, rotate, strip metadata,
 * organize pages, flatten forms, stamp page numbers and watermarks, and read a
 * document's page list as JSON for the stamping tools.
 *
 * Each of those tools is one qpdf rewrite of one PDF, so they share this
 * runner and differ only in the flags they send. Each operation has its own
 * allowlist, so a request can only ever run the flags that operation's tool
 * would build.
 *
 * Served as a static asset rather than bundled, for the same two reasons as
 * the other qpdf workers: a dedicated worker takes its Content-Security-Policy
 * from its own script URL, so the 'wasm-unsafe-eval' relaxation stays scoped
 * to `/pdf/`, and the Emscripten glue's unreachable Node branch stays out of
 * the bundler.
 *
 * The classic worker owns qpdf I/O and the inspection that must run before
 * a destructive rewrite. It returns structured refusal reasons to src/lib,
 * which interprets the result and supplies all user-facing messages.
 *
 * This is a classic worker: the qpdf glue is a UMD bundle that has to be
 * pulled in with importScripts, and it assigns the factory to `Module`.
 */

importScripts("/pdf/qpdf.js");

const initQpdf = self.Module;

const INPUT_PATH = "in.pdf";
const OUTPUT_PATH = "out.pdf";
const TRAILER_PATH = "trailer.json";
const INFO_UPDATE_PATH = "info-update.json";
const SCRATCH_JSON_PATH = "scratch.json";
const FORM_UPDATE_PATH = "form-update.json";
const STAMP_UPDATE_PATH = "stamp-update.json";

const ROTATE_FOR_PAGES = /^--rotate=(\+90|\+180|-90):([1-9]\d*(?:,[1-9]\d*)*)$/;
const PAGE_LIST = /^[1-9]\d*(?:,[1-9]\d*)*$/;
/** The order buildOrganizeArgs emits its rotations in. */
const ORGANIZE_ANGLES = ["+90", "+180", "-90"];
/** No builder emits more than this many arguments. */
const MAX_ARGS = 16;

const LOSSLESS = [
  "--object-streams=generate",
  "--compress-streams=y",
  "--recompress-flate",
  "--compression-level=9",
];

/**
 * The exact flag lists each operation's argument builder can emit, checked
 * as a whole. Checking flags one by one let through combinations no builder
 * produces — two rotations at once, JPEG quality 1, half of the metadata
 * pair. Keep in sync with the builders named below and with
 * `TransformOperation` in src/lib/qpdf-transform.ts.
 */
const FLAGS_ALLOWED = {
  // buildCompressArgs in src/lib/pdf-compress.ts
  compress: (flags) =>
    sameList(flags, LOSSLESS) ||
    sameList(flags, [...LOSSLESS, "--optimize-images", "--jpeg-quality=75"]) ||
    sameList(flags, [...LOSSLESS, "--optimize-images", "--jpeg-quality=50"]),
  // buildRotateArgs in src/lib/pdf-rotate.ts
  rotate: (flags) =>
    flags.length === 1 &&
    /^--rotate=(?:\+90|\+180|-90)(?::[1-9]\d*(?:,[1-9]\d*)*)?$/.test(flags[0]),
  // buildMetadataArgs in src/lib/pdf-metadata.ts
  metadata: (flags) => sameList(flags, ["--remove-info", "--remove-metadata"]),
  // checkUnencrypted in src/lib/qpdf-transform.ts: inspect only, no output.
  check: (flags) => flags.length === 0,
  // buildOrganizeArgs in src/lib/pdf-organize.ts: up to one rotation per
  // angle, in the order +90, +180, -90, each naming distinct output pages in
  // ascending order, then the page order.
  organize: (flags) => {
    const pagesAt = flags.indexOf("--pages");
    if (pagesAt < 0 || pagesAt > 3) return false;
    if (
      flags.length !== pagesAt + 4 ||
      flags[pagesAt + 1] !== "." ||
      !PAGE_LIST.test(flags[pagesAt + 2]) ||
      flags[pagesAt + 3] !== "--"
    ) {
      return false;
    }
    const outputPages = flags[pagesAt + 2].split(",").length;
    const rotated = new Set();
    let lastAngle = -1;
    for (const flag of flags.slice(0, pagesAt)) {
      const match = ROTATE_FOR_PAGES.exec(flag);
      if (!match) return false;
      const angle = ORGANIZE_ANGLES.indexOf(match[1]);
      if (angle <= lastAngle) return false;
      lastAngle = angle;
      let lastPosition = 0;
      for (const position of match[2].split(",").map(Number)) {
        if (position <= lastPosition || position > outputPages) return false;
        if (rotated.has(position)) return false;
        rotated.add(position);
        lastPosition = position;
      }
    }
    return true;
  },
  // readStampPages in src/lib/pdf-stamp.ts: the page tree and all other objects,
  // without stream data, written as JSON to the output path.
  pages: (flags) =>
    sameList(flags, [
      "--json-output",
      "--json-key=qpdf",
      "--json-stream-data=none",
    ]),
  // buildStampArgs in src/lib/pdf-stamp.ts: apply the update the request
  // carries, which adds each page's stamp as new content.
  stamp: (flags) =>
    sameList(flags, [`--update-from-json=${STAMP_UPDATE_PATH}`]),
  // buildFlattenArgs in src/lib/pdf-flatten.ts
  flatten: (flags) =>
    sameList(flags, ["--generate-appearances", "--flatten-annotations=all"]),
};

function sameList(a, b) {
  return a.length === b.length && a.every((item, index) => item === b[index]);
}

// qpdf captures console methods at factory startup; patch them first to collect output.
let captured = [];
console.log = (...args) => {
  captured.push(args.map(String).join(" "));
};
console.error = (...args) => {
  captured.push(args.map(String).join(" "));
};

function drainOutput() {
  const text = captured.join("\n");
  captured = [];
  return text;
}

// Exit 3 means success with warnings; keep this in sync with isQpdfSuccess.
function succeeded(exitCode) {
  return exitCode === 0 || exitCode === 3;
}

function post(stage, exitCode, output, bytes, info) {
  const message = { stage, exitCode, output, bytes, info };
  self.postMessage(message, bytes ? { transfer: [bytes] } : undefined);
}

/** An allowed flag list, then `--`, then this worker's own two paths. */
function argsAreWellFormed(op, args) {
  if (typeof op !== "string" || !Object.hasOwn(FLAGS_ALLOWED, op)) {
    return false;
  }
  if (!Array.isArray(args) || args.length < 3 || args.length > MAX_ARGS) {
    return false;
  }
  // Index by index, so a sparse array's holes are refused too; every() and
  // the other iteration methods skip them.
  for (let index = 0; index < args.length; index++) {
    if (!Object.hasOwn(args, index) || typeof args[index] !== "string") {
      return false;
    }
  }
  return (
    FLAGS_ALLOWED[op](args.slice(0, -3)) &&
    args[args.length - 3] === "--" &&
    args[args.length - 2] === INPUT_PATH &&
    args[args.length - 1] === OUTPUT_PATH
  );
}

/** Remove only the top-level Info entry, keeping any objects shared elsewhere. */
function removeInfoUpdate(qpdf) {
  // Write structured output to a scratch file. qpdf cannot switch stdout to
  // JSON after the encryption check has already printed there.
  const code = qpdf.callMain([
    "--json-output",
    "--json-object=trailer",
    "--",
    INPUT_PATH,
    TRAILER_PATH,
  ]);
  const output = drainOutput();
  if (!succeeded(code)) return { ok: false, output };

  let json;
  try {
    json = JSON.parse(new TextDecoder().decode(qpdf.FS.readFile(TRAILER_PATH)));
  } catch (error) {
    return {
      ok: false,
      output: `qpdf could not read the PDF trailer: ${error}`,
    };
  }
  const trailer = json?.qpdf?.[1]?.trailer;
  if (
    !trailer?.value ||
    typeof trailer.value !== "object" ||
    Array.isArray(trailer.value)
  ) {
    return { ok: false, output: "qpdf could not read the PDF trailer." };
  }

  delete trailer.value["/Info"];
  return {
    ok: true,
    json: JSON.stringify({ qpdf: [{ jsonversion: 2 }, { trailer }] }),
  };
}

const REFERENCE = /^\d+ \d+ R$/;

/**
 * Every object of a PDF, without stream data, keyed "obj:5 0 R", plus the
 * trailer. One pass whatever the document's size: selecting objects one
 * `--json-object` argument each overflows the engine's argument stack on
 * forms with a few thousand fields.
 */
function readObjects(qpdf, path) {
  const code = qpdf.callMain([
    "--json-output",
    "--json-key=qpdf",
    "--json-stream-data=none",
    "--",
    path,
    SCRATCH_JSON_PATH,
  ]);
  const output = drainOutput();
  if (!succeeded(code)) throw new Error(output || `qpdf exited ${code}`);
  const objects = JSON.parse(
    new TextDecoder().decode(qpdf.FS.readFile(SCRATCH_JSON_PATH)),
  ).qpdf?.[1];
  if (!objects || typeof objects !== "object") {
    throw new Error("qpdf could not read the document's objects.");
  }
  return objects;
}

/** Follow a reference ("5 0 R") to its value; anything else is itself. */
function resolve(objects, value) {
  if (typeof value === "string" && REFERENCE.test(value)) {
    const entry = objects[`obj:${value}`];
    return entry?.value ?? entry?.stream ?? null;
  }
  return value ?? null;
}

/**
 * Whether a stream draws anything qpdf can place: it exists, is not empty,
 * and has a bounding box with an area. qpdf flattens an appearance by
 * scaling its /BBox onto the widget; with no box it draws nothing, and an
 * empty stream draws nothing either. (A compressed stream that decodes to
 * nothing cannot be told apart here without reading every stream.)
 */
function isDrawable(objects, value) {
  if (typeof value !== "string" || !REFERENCE.test(value)) return false;
  const dict = objects[`obj:${value}`]?.stream?.dict;
  if (!dict) return false;
  const length = resolve(objects, dict["/Length"]);
  if (typeof length === "number" && length <= 0) return false;
  const box = resolve(objects, dict["/BBox"]);
  if (!Array.isArray(box) || box.length !== 4) return false;
  const [x1, y1, x2, y2] = box.map((n) => resolve(objects, n));
  if (![x1, y1, x2, y2].every((n) => typeof n === "number")) return false;
  return x1 !== x2 && y1 !== y2;
}

/**
 * The drawable stream dictionary for the current widget state, from a
 * normal (/N) appearance that is a drawable stream, or a state dictionary
 * whose current state (/AS) is one. An empty /AP, one pointing at a missing
 * object, or an empty stream draws nothing.
 */
function drawableAppearance(objects, widgetRef) {
  const widget = resolve(objects, widgetRef);
  const appearance = resolve(objects, widget?.["/AP"]);
  const normal = appearance?.["/N"];
  if (isDrawable(objects, normal)) return resolve(objects, normal).dict;
  const states = resolve(objects, normal);
  const state = resolve(objects, widget?.["/AS"]);
  const selected = typeof state === "string" ? states?.[state] : null;
  return isDrawable(objects, selected) ? resolve(objects, selected).dict : null;
}

/** A field value worth drawing: text, or a list with any selected text. */
function hasValue(value) {
  if (typeof value === "string") {
    return value !== "" && value !== "u:" && value !== "b:";
  }
  return Array.isArray(value) && value.some(hasValue);
}

/** PDFDocEncoding's characters for 0x80–0x9E; 0x9F and 0xAD are unused. */
const PDF_DOC_HIGH =
  "\u2022\u2020\u2021\u2026\u2014\u2013\u0192\u2044\u2039\u203a\u2212\u2030\u201e\u201c\u201d\u2018\u2019\u201a\u2122\ufb01\ufb02\u0141\u0152\u0160\u0178\u017d\u0131\u0142\u0153\u0161\u017e";

/**
 * The text of a qpdf JSON string, or null when it is not text. qpdf writes
 * "u:..." for strings it can show as Unicode and "b:<hex>" for the rest,
 * which includes plain PDFDocEncoding strings with any byte above 0x7F
 * ("(caf\351)" is "b:636166e9"). Those are decoded here: UTF-16 or UTF-8
 * with a byte order mark, otherwise PDFDocEncoding.
 */
function textOf(value) {
  if (typeof value !== "string") return null;
  if (value.startsWith("u:")) return value.slice(2);
  if (!value.startsWith("b:")) return null;
  const hex = value.slice(2);
  if (hex.length % 2 !== 0 || /[^0-9a-f]/i.test(hex)) return null;
  const bytes = new Uint8Array(hex.length / 2);
  for (let i = 0; i < bytes.length; i++) {
    bytes[i] = Number.parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  try {
    if (bytes[0] === 0xfe && bytes[1] === 0xff) {
      return new TextDecoder("utf-16be", { fatal: true }).decode(
        bytes.subarray(2),
      );
    }
    if (bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) {
      return new TextDecoder("utf-8", { fatal: true }).decode(
        bytes.subarray(3),
      );
    }
  } catch {
    return null;
  }
  let text = "";
  for (const byte of bytes) {
    if (byte < 0x80) text += String.fromCharCode(byte);
    else if (byte <= 0x9e) text += PDF_DOC_HIGH[byte - 0x80];
    else if (byte === 0xa0) text += "\u20ac";
    else if (byte === 0x9f || byte === 0xad) return null;
    else text += String.fromCharCode(byte);
  }
  return text;
}

/** CP1252's characters in 0x80–0x9F, which WinAnsiEncoding adds to Latin-1. */
const WIN_ANSI_EXTRAS = new Set("€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ");

/**
 * The first character qpdf could not draw in a field's font, or null. qpdf
 * writes "?" for any character the font's encoding lacks: with
 * /WinAnsiEncoding that is anything outside Western European, and with the
 * standard encoding a form font gets by default, anything outside ASCII.
 */
function firstUndrawable(text, winAnsi) {
  for (const character of text) {
    const code = character.codePointAt(0);
    if (code === 9 || code === 10 || code === 13) continue;
    if (code >= 0x20 && code <= 0x7e) continue;
    if (
      winAnsi &&
      ((code >= 0xa0 && code <= 0xff) || WIN_ANSI_EXTRAS.has(character))
    ) {
      continue;
    }
    return character;
  }
  return null;
}

// qpdf uses 11pt when a field requests automatic sizing (0 Tf).
function drawingStyle(objects, da, ref, fonts) {
  const widget = resolve(objects, ref);
  const text = textOf(resolve(objects, da));
  const match = text && /\/([^\s/[\]()<>{}%]+)\s+([\d.]+)\s+Tf/.exec(text);
  const name = match ? `/${match[1]}` : null;
  const stream = drawableAppearance(objects, ref);
  const resources = resolve(objects, stream?.["/Resources"]);
  const local = resolve(objects, resources?.["/Font"]);
  const font = resolve(objects, local?.[name] ?? fonts?.[name]);
  return {
    winAnsi: resolve(objects, font?.["/Encoding"]) === "/WinAnsiEncoding",
    font,
    size: Number(match?.[2]) || 11,
    box: resolve(objects, stream?.["/BBox"] ?? widget?.["/Rect"]),
  };
}

function risksClipping(objects, style, text) {
  const { font, size, box } = style;
  if (!Array.isArray(box) || box.length !== 4) return true;
  const coords = box.map((n) => resolve(objects, n));
  if (!coords.every(Number.isFinite)) return true;
  const [left, bottom, right, top] = coords;
  const available = Math.abs(right - left) - 1;
  if (Math.abs(top - bottom) < size) return true;
  const widths = resolve(objects, font?.["/Widths"]);
  const first = resolve(objects, font?.["/FirstChar"]);
  const base = resolve(objects, font?.["/BaseFont"]);
  const standardWidths = self.pdfFonts.widths[base];
  let advance = 0;
  for (const ch of text) {
    const point = ch.codePointAt(0);
    const code = self.pdfFonts.extra[point] ?? point;
    const declared =
      Array.isArray(widths) && Number.isInteger(first)
        ? resolve(objects, widths[code - first])
        : null;
    const standard =
      typeof standardWidths === "number"
        ? standardWidths
        : standardWidths?.[code];
    // A conservative estimate when no advance is available.
    advance +=
      Number.isFinite(declared) && declared >= 0 ? declared : standard || 1015;
    if (advance * size > available * 1000) return true;
  }
  return false;
}

const HIDDEN = 2;
const NO_VIEW = 32;

// Follow the actual tree, including leaves with missing or indirect /Type.
function* documentPages(objects) {
  const root = resolve(objects, objects.trailer?.value?.["/Root"]);
  const stack = [root?.["/Pages"]];
  const seen = new Set();
  while (stack.length) {
    const ref = stack.pop();
    // qpdf repairs duplicate pages. Inspect each shared node once.
    if (seen.has(ref)) continue;
    seen.add(ref);
    const page = resolve(objects, ref);
    if (!page) throw new Error("Missing page in PDF page tree.");
    const kids = resolve(objects, page["/Kids"]);
    if (Array.isArray(kids) && resolve(objects, page["/Type"]) !== "/Page") {
      for (const kid of kids) stack.push(kid);
    } else yield page;
  }
}

/**
 * What flattening left on the pages: form widgets, and annotations someone
 * would see (not hidden, not a link, not the popup window of a comment)
 * that had no appearance to draw, so they are still annotations.
 */
function countLeftovers(objects) {
  let widgets = 0;
  let annotations = 0;
  for (const page of documentPages(objects)) {
    const list = resolve(objects, page["/Annots"]);
    if (!Array.isArray(list)) continue;
    for (const item of list) {
      const annotation = resolve(objects, item);
      if (!annotation || typeof annotation !== "object") continue;
      const subtype = resolve(objects, annotation["/Subtype"]);
      if (subtype === "/Widget") {
        widgets += 1;
        continue;
      }
      if (subtype === "/Link" || subtype === "/Popup") continue;
      const flags = resolve(objects, annotation["/F"]);
      if (typeof flags === "number" && flags & (HIDDEN | NO_VIEW)) continue;
      annotations += 1;
    }
  }
  return { widgets, annotations };
}

const MULTILINE = 1 << 12;
const PASSWORD = 1 << 13;
const COMBO = 1 << 17;

// /Opt can be inherited from a parent field. A pair is [export, display].
// qpdf draws the export string, even when the viewer shows another label.
function hasDistinctLabels(objects, field) {
  let node = resolve(objects, field.object);
  for (let depth = 0; node && depth < 64; depth++) {
    const options = resolve(objects, node["/Opt"]);
    if (Array.isArray(options)) {
      return options.some((entry) => {
        const pair = resolve(objects, entry);
        return (
          Array.isArray(pair) &&
          (pair.length !== 2 ||
            resolve(objects, pair[0]) !== resolve(objects, pair[1]))
        );
      });
    }
    node = resolve(objects, node["/Parent"]);
  }
  return false;
}

// Widget-only children share the field that owns their value. Standalone
// widgets remain separate even if both names are blank or identical.
function buttonOwner(objects, ref) {
  for (let depth = 0; depth < 64; depth++) {
    const node = resolve(objects, ref);
    if (
      !node?.["/Parent"] ||
      node["/V"] !== undefined ||
      node["/T"] !== undefined ||
      node["/Kids"] !== undefined
    )
      break;
    ref = node["/Parent"];
  }
  return ref;
}

function buttonState(value) {
  if (typeof value !== "string" || value.startsWith("/")) return value;
  const label = textOf(value);
  if (label === "") return "/Off";
  return label === null ? value : `/${label}`;
}

function checkButtons(objects, fields, unsupported) {
  const groups = new Map();
  for (const field of fields) {
    if (field.fieldtype !== "/Btn") continue;
    const id = buttonOwner(objects, field.object);
    const group = groups.get(id) ?? [];
    group.push(field);
    groups.set(id, group);
  }
  for (const group of groups.values()) {
    const field = group[0];
    const value = buttonState(field.value);
    const selected = value && value !== "/Off";
    let matched = false;
    let invalid = false;
    for (const item of group) {
      const state = buttonState(
        resolve(objects, item.annotation?.appearancestate),
      );
      if (!state || state === "/Off") continue;
      if (
        (value && state !== value) ||
        !drawableAppearance(objects, item.annotation.object)
      )
        invalid = true;
      if (state === value) matched = true;
    }
    if (invalid || (selected && !matched)) {
      unsupported.push({ name: field.fullname, reason: "button" });
    }
  }
}

// NoView is different from Hidden. qpdf's "all" can make print-only
// annotations visible in every viewer, even on pages without a form.
function hasNoViewAnnotation(objects) {
  for (const page of documentPages(objects)) {
    const list = resolve(objects, page["/Annots"]);
    if (!Array.isArray(list)) continue;
    for (const item of list) {
      const annotation = resolve(objects, item);
      const flags = resolve(objects, annotation?.["/F"]);
      if (
        typeof flags === "number" &&
        flags & NO_VIEW &&
        !(flags & HIDDEN) &&
        (resolve(objects, annotation["/Subtype"]) === "/Widget" ||
          annotation["/AP"])
      )
        return true;
    }
  }
  return false;
}

/**
 * Prepare a form for flattening, or say why it cannot be flattened faithfully.
 *
 * qpdf flattens a field by drawing its appearance stream into the page, and
 * generates missing appearances only when the form sets /NeedAppearances. A
 * filled text or choice field with no usable appearance would otherwise
 * vanish, so when one exists, set /NeedAppearances through qpdf's own JSON
 * update, remove the unusable /AP (qpdf cannot redraw into a stream with no
 * bounding box), and let --generate-appearances draw it.
 *
 * With /NeedAppearances set, qpdf redraws every text and choice field, not
 * only the missing ones. Before letting it, every filled one is checked for
 * risks including unmasked passwords, lost line breaks or selections,
 * export codes replacing display labels and unsupported characters.
 * qpdf never draws checkboxes or radio buttons, so a ticked one without an
 * appearance for its state is refused too: the tick would be lost.
 *
 * Returns the update path to pass, if any, and counts for the result:
 * `generated` counts the filled fields that had to be drawn, and
 * `unsupported` the fields that could not be flattened faithfully, each with
 * its name and reason.
 */
function prepareFlatten(qpdf) {
  // To a file, not stdout: qpdf cannot switch stdout to JSON once the
  // encryption check has printed there.
  const code = qpdf.callMain([
    "--json",
    "--json-key=acroform",
    "--",
    INPUT_PATH,
    SCRATCH_JSON_PATH,
  ]);
  const output = drainOutput();
  if (!succeeded(code)) throw new Error(output || `qpdf exited ${code}`);
  const form = JSON.parse(
    new TextDecoder().decode(qpdf.FS.readFile(SCRATCH_JSON_PATH)),
  ).acroform;
  const fields = Array.isArray(form?.fields) ? form.fields : [];
  const info = {
    fields: fields.length,
    generated: 0,
    remaining: 0,
    annotations: 0,
    unsupported: [],
  };
  const objects = readObjects(qpdf, INPUT_PATH);
  if (hasNoViewAnnotation(objects)) {
    info.unsupported.push({ name: "", reason: "no-view" });
    return { info, update: null };
  }
  if (!form?.hasacroform || fields.length === 0) return { info, update: null };
  const unresolved = new Set();
  for (const field of fields) {
    if (!field.istext && !field.ischoice && field.fieldtype !== "/Btn")
      continue;
    const raw = field.value;
    field.value = resolve(objects, raw);
    if (raw != null && field.value === null) {
      if (field.fieldtype === "/Btn")
        info.unsupported.push({ name: field.fullname, reason: "binary" });
      else unresolved.add(field);
    }
    if (Array.isArray(field.value))
      field.value = field.value.map((item) => resolve(objects, item));
  }
  checkButtons(objects, fields, info.unsupported);
  const rootRef = objects.trailer?.value?.["/Root"];
  const rootKey = `obj:${rootRef}`;
  const root = typeof rootRef === "string" ? objects[rootKey] : null;
  if (!root?.value)
    throw new Error("qpdf could not find the document catalog.");
  const acroFormValue = root.value["/AcroForm"];
  const acroForm = resolve(objects, acroFormValue);
  const fonts = resolve(
    objects,
    resolve(objects, acroForm?.["/DR"])?.["/Font"],
  );

  /** The /DA a field draws with: its own, a parent's, or the form's. */
  const appearanceString = (field) => {
    let node = resolve(objects, field.object);
    for (let depth = 0; node && depth < 64; depth++) {
      if (node["/DA"] !== undefined) return node["/DA"];
      node = resolve(objects, node["/Parent"]);
    }
    const widget = resolve(objects, field.annotation?.object);
    return widget?.["/DA"] ?? acroForm?.["/DA"];
  };
  const drawn = []; // text and choice fields qpdf may redraw
  const missing = []; // ...of which these have no usable appearance
  for (const field of fields) {
    const ref = field.annotation?.object;
    if (typeof ref !== "string" || !REFERENCE.test(ref)) continue;
    if (!(field.istext || field.ischoice)) continue;
    drawn.push(field);
    if (!drawableAppearance(objects, ref)) missing.push(field);
  }

  const redraws = missing.length > 0 || form.needappearances === true;
  if (redraws) {
    if (!self.pdfFonts) importScripts("/pdf/qpdf-fonts.js");
    for (const field of drawn) {
      if (unresolved.has(field)) {
        info.unsupported.push({ name: field.fullname, reason: "binary" });
        continue;
      }
      const flags = typeof field.fieldflags === "number" ? field.fieldflags : 0;
      const list = field.ischoice && !(flags & COMBO);
      if (!hasValue(field.value) && !list) continue;
      if (field.istext && flags & PASSWORD) {
        info.unsupported.push({ name: field.fullname, reason: "password" });
        continue;
      }
      if (field.istext && flags & MULTILINE) {
        info.unsupported.push({ name: field.fullname, reason: "multiline" });
        continue;
      }
      if (field.ischoice && hasDistinctLabels(objects, field)) {
        info.unsupported.push({ name: field.fullname, reason: "labels" });
        continue;
      }
      // A list with several items chosen has an array for a value. qpdf
      // draws its options with none of them marked as chosen.
      if (field.ischoice && Array.isArray(field.value)) {
        info.unsupported.push({ name: field.fullname, reason: "multi-select" });
        continue;
      }
      // A list box draws its options as well as the choice; a combo box and
      // a text field draw the value.
      const texts = hasValue(field.value) ? [textOf(field.value)] : [];
      if (list && Array.isArray(field.choices)) {
        for (const choice of field.choices) texts.push(choice);
      }
      const style = drawingStyle(
        objects,
        appearanceString(field),
        field.annotation.object,
        fonts,
      );
      for (const text of texts) {
        if (text === null) {
          info.unsupported.push({ name: field.fullname, reason: "binary" });
          break;
        }
        const character =
          typeof text === "string"
            ? firstUndrawable(text, style.winAnsi)
            : null;
        if (character) {
          info.unsupported.push({
            name: field.fullname,
            reason: "characters",
            character,
          });
          break;
        }
        if (field.istext && risksClipping(objects, style, text)) {
          info.unsupported.push({ name: field.fullname, reason: "clipping" });
          break;
        }
      }
    }
  }
  if (info.unsupported.length > 0) return { info, update: null };
  if (!redraws) return { info, update: null };

  // Set /NeedAppearances, and drop each unusable /AP so qpdf draws a fresh
  // appearance rather than failing to redraw into a stream with no box.
  const update = {};
  const editable = (ref) => {
    const key = `obj:${ref}`;
    if (!update[key]) {
      const entry = objects[key];
      if (!entry?.value || typeof entry.value !== "object") return null;
      update[key] = entry;
    }
    return update[key].value;
  };
  if (form.needappearances !== true) {
    if (typeof acroFormValue === "string" && REFERENCE.test(acroFormValue)) {
      const formObject = editable(acroFormValue);
      if (!formObject) throw new Error("qpdf could not read the form.");
      formObject["/NeedAppearances"] = true;
    } else if (acroFormValue && typeof acroFormValue === "object") {
      editable(rootRef)["/AcroForm"]["/NeedAppearances"] = true;
    } else {
      return { info, update: null };
    }
  }
  for (const field of missing) {
    const widget = editable(field.annotation.object);
    if (widget && widget["/AP"] !== undefined) delete widget["/AP"];
  }

  qpdf.FS.writeFile(
    FORM_UPDATE_PATH,
    JSON.stringify({ qpdf: [{ jsonversion: 2 }, update] }),
  );
  info.generated = missing.filter((field) => hasValue(field.value)).length;
  return { info, update: FORM_UPDATE_PATH };
}

/** Request fields each operation may carry; anything else is refused. */
function requestIsWellFormed(data) {
  if (!data || typeof data !== "object") return false;
  if (!(data.bytes instanceof ArrayBuffer)) return false;
  const keys = Object.keys(data);
  const allowed =
    data.op === "stamp"
      ? ["op", "bytes", "args", "update"]
      : ["op", "bytes", "args"];
  if (!keys.every((key) => allowed.includes(key))) return false;
  // Only a stamp run carries an update, and it must carry one.
  return data.op === "stamp" ? data.update instanceof ArrayBuffer : true;
}

self.onmessage = async (event) => {
  // Dedicated worker messages have an empty origin.
  if (event.origin !== "" && event.origin !== self.location.origin) {
    return;
  }

  const data = event.data;
  if (!data || !(data.bytes instanceof ArrayBuffer)) {
    post("startup", -1, "Invalid request payload", null);
    return;
  }

  if (!requestIsWellFormed(data) || !argsAreWellFormed(data.op, data.args)) {
    post("startup", -1, "Invalid transform arguments", null);
    return;
  }

  try {
    const qpdf = await initQpdf({
      locateFile: () => "/pdf/qpdf.wasm",
      noInitialRun: true,
    });

    drainOutput(); // discard any startup chatter
    qpdf.FS.writeFile(INPUT_PATH, new Uint8Array(data.bytes));
    if (data.op === "stamp") {
      qpdf.FS.writeFile(STAMP_UPDATE_PATH, new Uint8Array(data.update));
    }

    // Pass 1: refuse encrypted input, so "remove the password first" can be
    // reported as itself rather than as a failed rewrite.
    const inspectCode = qpdf.callMain(["--show-encryption", "--", INPUT_PATH]);
    const inspectOutput = drainOutput();

    if (
      !succeeded(inspectCode) ||
      !/file is not encrypted/i.test(inspectOutput)
    ) {
      post("inspect", inspectCode, inspectOutput, null);
      return;
    }

    if (data.op === "check") {
      post("checked", inspectCode, inspectOutput, null);
      return;
    }

    let runArgs = data.args;
    let info;
    if (data.op === "flatten") {
      let prepared;
      try {
        prepared = prepareFlatten(qpdf);
      } catch (error) {
        post("run", -1, error?.message ? error.message : String(error), null);
        return;
      }
      info = prepared.info;
      if (info.unsupported.length) {
        post("refused", -1, "", null, info);
        return;
      }
      if (prepared.update) {
        runArgs = [`--update-from-json=${prepared.update}`, ...data.args];
      }
    }
    if (data.op === "metadata") {
      // --remove-info deliberately keeps /ModDate, so a "metadata remover"
      // built on it alone leaves a timestamp behind. Remove the Info
      // trailer entry first through qpdf's JSON update.
      const update = removeInfoUpdate(qpdf);
      if (!update.ok) {
        post("run", -1, update.output, null);
        return;
      }
      qpdf.FS.writeFile(INFO_UPDATE_PATH, update.json);
      runArgs = [`--update-from-json=${INFO_UPDATE_PATH}`, ...data.args];
    }

    const runCode = qpdf.callMain(runArgs);
    const runOutput = drainOutput();

    if (!succeeded(runCode)) {
      post("run", runCode, runOutput, null);
      return;
    }

    if (data.op === "flatten") {
      // Count what flattening left interactive, so a field qpdf could not
      // draw is refused, and a comment with nothing to draw is reported,
      // rather than either being passed off as flattened.
      try {
        const left = countLeftovers(readObjects(qpdf, OUTPUT_PATH));
        info.remaining = left.widgets;
        info.annotations = left.annotations;
      } catch (error) {
        post("run", -1, error?.message ? error.message : String(error), null);
        return;
      }
    }

    // Copy out of WASM memory so the transferred buffer is standalone.
    const result = qpdf.FS.readFile(OUTPUT_PATH);
    const copy = new Uint8Array(result.length);
    copy.set(result);

    post("run", runCode, runOutput, copy.buffer, info);
  } catch (error) {
    const detail = drainOutput();
    const message = error?.message ? error.message : String(error);
    post("startup", -1, detail ? `${message}\n${detail}` : message, null);
  }
};
