/**
 * Single-document transform worker: compress, rotate, strip metadata.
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
const INFO_UPDATE_PATH = "info-update.json";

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

function post(stage, exitCode, output, bytes) {
  const message = { stage, exitCode, output, bytes };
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

/**
 * qpdf JSON (v2) that empties the document's Info dictionary, so that
 * --remove-info, which keeps a non-empty Info's /ModDate, drops it entirely.
 *
 * The reference is read from `--show-object=trailer` rather than from qpdf's
 * JSON output: a JSON run after anything else in the same engine has written
 * to stdout fails ("called setSave on standard output after standard output
 * has already been used"), and the encryption check always runs first.
 *
 * The format requires /Info to be an indirect reference. A file with none
 * has no Info dictionary to empty, and gets an update that changes nothing.
 */
function emptyInfoUpdate(qpdf) {
  const code = qpdf.callMain(["--show-object=trailer", "--", INPUT_PATH]);
  const output = drainOutput();
  if (!succeeded(code)) return { ok: false, output };
  const reference = /\/Info\s+(\d+)\s+(\d+)\s+R/.exec(output);
  const objects = reference
    ? { [`obj:${reference[1]} ${reference[2]} R`]: { value: {} } }
    : {};
  return {
    ok: true,
    json: JSON.stringify({ qpdf: [{ jsonversion: 2 }, objects] }),
  };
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

  try {
    const qpdf = await initQpdf({
      locateFile: () => "/pdf/qpdf.wasm",
      noInitialRun: true,
    });

    drainOutput(); // discard any startup chatter
    qpdf.FS.writeFile(INPUT_PATH, new Uint8Array(data.bytes));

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
    if (data.op === "metadata") {
      // --remove-info deliberately keeps /ModDate, so a "metadata remover"
      // built on it alone leaves a timestamp behind. Empty the Info
      // dictionary first, via qpdf's JSON update, and it goes entirely.
      const update = emptyInfoUpdate(qpdf);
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

    post("run", runCode, runOutput, copy.buffer);
  } catch (error) {
    const detail = drainOutput();
    const message = error?.message ? error.message : String(error);
    post("startup", -1, detail ? `${message}\n${detail}` : message, null);
  }
};
