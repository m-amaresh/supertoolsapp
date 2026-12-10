/**
 * PDF compression worker.
 *
 * Served as a static asset rather than bundled, for the same two reasons as
 * the other qpdf workers: a dedicated worker takes its Content-Security-Policy
 * from its own script URL, so the 'wasm-unsafe-eval' relaxation stays scoped
 * to `/pdf/`, and the Emscripten glue's unreachable Node branch stays out of
 * the bundler.
 *
 * It is intentionally a thin runner. It executes qpdf and reports raw exit
 * codes and output; every decision about what that means lives in
 * `src/lib/pdf-compress.ts`, where it is unit tested. The argument list is
 * built there too and passed in whole.
 *
 * This is a classic worker: the qpdf glue is a UMD bundle that has to be
 * pulled in with importScripts, and it assigns the factory to `Module`.
 */

importScripts("/pdf/qpdf.js");

const initQpdf = self.Module;

const INPUT_PATH = "in.pdf";
const OUTPUT_PATH = "out.pdf";

/**
 * Every flag `buildCompressArgs` can emit. Anything else is refused, so the
 * worker cannot be talked into running some other qpdf operation.
 */
const ALLOWED_FLAG =
  /^(?:--object-streams=generate|--compress-streams=y|--recompress-flate|--compression-level=9|--optimize-images|--jpeg-quality=\d{1,3})$/;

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

/** Flags from the allowlist, then `--`, then this worker's own two paths. */
function argsAreWellFormed(args) {
  if (!Array.isArray(args) || args.length < 4) return false;
  if (!args.every((arg) => typeof arg === "string")) return false;
  const flags = args.slice(0, -3);
  return (
    flags.every((flag) => ALLOWED_FLAG.test(flag)) &&
    args[args.length - 3] === "--" &&
    args[args.length - 2] === INPUT_PATH &&
    args[args.length - 1] === OUTPUT_PATH
  );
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

  if (!argsAreWellFormed(data.args)) {
    post("startup", -1, "Invalid compression arguments", null);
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
    // reported as itself rather than as a failed compression.
    const inspectCode = qpdf.callMain(["--show-encryption", "--", INPUT_PATH]);
    const inspectOutput = drainOutput();

    if (
      !succeeded(inspectCode) ||
      !/file is not encrypted/i.test(inspectOutput)
    ) {
      post("inspect", inspectCode, inspectOutput, null);
      return;
    }

    const compressCode = qpdf.callMain(data.args);
    const compressOutput = drainOutput();

    if (!succeeded(compressCode)) {
      post("compress", compressCode, compressOutput, null);
      return;
    }

    // Copy out of WASM memory so the transferred buffer is standalone.
    const result = qpdf.FS.readFile(OUTPUT_PATH);
    const copy = new Uint8Array(result.length);
    copy.set(result);

    post("compress", compressCode, compressOutput, copy.buffer);
  } catch (error) {
    const detail = drainOutput();
    const message = error?.message ? error.message : String(error);
    post("startup", -1, detail ? `${message}\n${detail}` : message, null);
  }
};
