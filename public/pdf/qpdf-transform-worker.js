/**
 * Single-document transform worker: compress, rotate, strip metadata,
 * organize pages, flatten forms, stamp page numbers and watermarks.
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
 * It is intentionally a thin runner. It executes qpdf and reports raw exit
 * codes and output; every decision about what that means lives in
 * `src/lib/qpdf-transform.ts` and each tool's module, where it is unit tested.
 * The argument list is built there too and passed in whole.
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
const STAMP_PATH = "stamp.pdf";

const ROTATE_FOR_PAGES = /^--rotate=(?:\+90|\+180|-90):[1-9]\d*(?:,[1-9]\d*)*$/;
const PAGE_LIST = /^[1-9]\d*(?:,[1-9]\d*)*$/;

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
  // angle, each naming output pages, then the page order.
  organize: (flags) => {
    const pagesAt = flags.indexOf("--pages");
    if (pagesAt < 0 || pagesAt > 3) return false;
    const rotations = flags.slice(0, pagesAt);
    const angles = rotations.map((flag) => flag.slice(9, flag.indexOf(":")));
    return (
      rotations.every((flag) => ROTATE_FOR_PAGES.test(flag)) &&
      new Set(angles).size === angles.length &&
      flags.length === pagesAt + 4 &&
      flags[pagesAt + 1] === "." &&
      PAGE_LIST.test(flags[pagesAt + 2]) &&
      flags[pagesAt + 3] === "--"
    );
  },
  // buildStampArgs in src/lib/pdf-stamp.ts: overlay the stamp PDF the
  // request carries, page for page.
  stamp: (flags) =>
    sameList(flags, ["--overlay", STAMP_PATH, "--to=1-z", "--from=1-z", "--"]),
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
  if (!Array.isArray(args) || args.length < 3) return false;
  if (!args.every((arg) => typeof arg === "string")) return false;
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

/** qpdf names objects "5 0 R"; --json-object takes "5,0". */
function objectArg(ref) {
  const match = /^(\d+) (\d+) R$/.exec(ref);
  return match ? `--json-object=${match[1]},${match[2]}` : null;
}

/** Run qpdf's JSON output for the given selectors and parse the file it writes. */
function readJson(qpdf, selectors) {
  const code = qpdf.callMain([
    "--json-output",
    ...selectors,
    "--",
    INPUT_PATH,
    SCRATCH_JSON_PATH,
  ]);
  const output = drainOutput();
  if (!succeeded(code)) throw new Error(output || `qpdf exited ${code}`);
  return JSON.parse(
    new TextDecoder().decode(qpdf.FS.readFile(SCRATCH_JSON_PATH)),
  ).qpdf[1];
}

/**
 * Prepare a form for flattening.
 *
 * qpdf flattens a field by drawing its appearance stream into the page, and
 * generates missing appearances only when the form sets /NeedAppearances. A
 * filled text or choice field with no appearance and no such flag would
 * otherwise vanish: its form goes and nothing is drawn. So when such a field
 * exists, set /NeedAppearances through qpdf's own JSON update and let
 * --generate-appearances draw it. Fields that already have appearances are
 * left to them unless the flag is needed for another field, in which case
 * qpdf regenerates text and choice appearances it understands.
 *
 * Returns the update path to pass, if any, and counts for the result.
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
  const info = { fields: fields.length, generated: 0 };
  if (!form?.hasacroform || form.needappearances) return { info, update: null };

  const filled = fields.filter(
    (field) =>
      (field.istext || field.ischoice) &&
      typeof field.value === "string" &&
      field.value !== "u:" &&
      field.value !== "",
  );
  const refs = [
    ...new Set(filled.map((field) => field.annotation?.object).filter(Boolean)),
  ];
  const selectors = refs.map(objectArg).filter(Boolean);
  if (selectors.length === 0) return { info, update: null };

  const widgets = readJson(qpdf, selectors);
  const missing = refs.filter((ref) => !widgets[`obj:${ref}`]?.value?.["/AP"]);
  if (missing.length === 0) return { info, update: null };

  const rootRef = readJson(qpdf, ["--json-object=trailer"]).trailer?.value?.[
    "/Root"
  ];
  const rootSelector = typeof rootRef === "string" && objectArg(rootRef);
  if (!rootSelector)
    throw new Error("qpdf could not find the document catalog.");
  const rootKey = `obj:${rootRef}`;
  const root = readJson(qpdf, [rootSelector])[rootKey];
  const acroForm = root?.value?.["/AcroForm"];

  let update;
  if (typeof acroForm === "string") {
    const formSelector = objectArg(acroForm);
    if (!formSelector) throw new Error("qpdf could not read the form.");
    const formKey = `obj:${acroForm}`;
    const formObject = readJson(qpdf, [formSelector])[formKey];
    if (!formObject?.value) throw new Error("qpdf could not read the form.");
    formObject.value["/NeedAppearances"] = true;
    update = { [formKey]: formObject };
  } else if (acroForm && typeof acroForm === "object") {
    acroForm["/NeedAppearances"] = true;
    update = { [rootKey]: root };
  } else {
    return { info, update: null };
  }

  qpdf.FS.writeFile(
    FORM_UPDATE_PATH,
    JSON.stringify({ qpdf: [{ jsonversion: 2 }, update] }),
  );
  info.generated = missing.length;
  return { info, update: FORM_UPDATE_PATH };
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

  if (!argsAreWellFormed(data.op, data.args)) {
    post("startup", -1, "Invalid transform arguments", null);
    return;
  }

  // Only a stamp run carries a second document, and it must carry one.
  const hasOverlay = data.overlay instanceof ArrayBuffer;
  if (hasOverlay !== (data.op === "stamp")) {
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
    if (hasOverlay) {
      qpdf.FS.writeFile(STAMP_PATH, new Uint8Array(data.overlay));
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
