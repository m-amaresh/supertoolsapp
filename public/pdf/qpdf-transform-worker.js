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

/**
 * Every flag each operation's argument builder can emit. Anything else is
 * refused, so the worker cannot be talked into some other qpdf operation.
 * Keep in sync with `TransformOperation` in src/lib/qpdf-transform.ts.
 */
const ALLOWED = {
  // buildCompressArgs in src/lib/pdf-compress.ts
  compress:
    /^(?:--object-streams=generate|--compress-streams=y|--recompress-flate|--compression-level=9|--optimize-images|--jpeg-quality=\d{1,3})$/,
  // buildRotateArgs in src/lib/pdf-rotate.ts
  rotate: /^--rotate=[+-](?:90|180|270)(?::\d+(?:,\d+)*)?$/,
  // buildMetadataArgs in src/lib/pdf-metadata.ts
  metadata: /^(?:--remove-info|--remove-metadata)$/,
};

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
function argsAreWellFormed(op, args) {
  if (!Object.hasOwn(ALLOWED, op)) return false;
  if (!Array.isArray(args) || args.length < 4) return false;
  if (!args.every((arg) => typeof arg === "string")) return false;
  const flags = args.slice(0, -3);
  return (
    flags.every((flag) => ALLOWED[op].test(flag)) &&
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

    const runCode = qpdf.callMain(data.args);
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
