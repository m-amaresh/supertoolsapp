import { createRequire } from "node:module";
import type { BrowserContext, Page } from "playwright-core";

/**
 * Shared plumbing for the browser tests that drive PDF tools: recording the
 * Blobs a page produces, and running the real qpdf in Node to inspect them.
 */

const require = createRequire(import.meta.url);

/**
 * Records every Blob handed to URL.createObjectURL. The produced bytes cannot
 * be fetched back from a blob: URL under the app's `connect-src 'self'`, but
 * reading the Blob objects goes nowhere near the network.
 */
export async function recordBlobs(context: BrowserContext): Promise<void> {
  await context.addInitScript(() => {
    const store: Blob[] = [];
    (window as unknown as { __blobs: Blob[] }).__blobs = store;
    const original = URL.createObjectURL;
    URL.createObjectURL = function record(object: Blob | MediaSource) {
      if (object instanceof Blob) store.push(object);
      return original.call(URL, object);
    };
  });
}

/** Recorded Blobs of one MIME type, oldest first, as buffers. */
export async function blobsOfType(
  target: Page,
  type: string,
): Promise<Buffer[]> {
  const encoded = await target.evaluate(async (wanted) => {
    const blobs = (window as unknown as { __blobs?: Blob[] }).__blobs ?? [];
    const out: string[] = [];
    for (const blob of blobs) {
      if (blob.type !== wanted) continue;
      const bytes = new Uint8Array(await blob.arrayBuffer());
      let binary = "";
      for (const byte of bytes) binary += String.fromCharCode(byte);
      out.push(btoa(binary));
    }
    return out;
  }, type);
  return encoded.map((value) => Buffer.from(value, "base64"));
}

/**
 * Run one qpdf command in a fresh engine. Files are written to its MEMFS by
 * name; `out.pdf` is read back if the command wrote it.
 */
export async function runQpdf(
  files: Record<string, Uint8Array>,
  args: string[],
): Promise<{ code: number; output: string; out: Uint8Array | null }> {
  const initQpdf = require("@neslinesli93/qpdf-wasm");
  const captured: string[] = [];
  const realLog = console.log;
  const realError = console.error;
  console.log = (...parts: unknown[]) => {
    captured.push(parts.map(String).join(" "));
  };
  console.error = console.log;
  try {
    const engine = await initQpdf({ noInitialRun: true });
    captured.length = 0;
    for (const [name, data] of Object.entries(files)) {
      engine.FS.writeFile(name, data);
    }
    const code = engine.callMain(args);
    let out: Uint8Array | null = null;
    try {
      out = engine.FS.readFile("out.pdf");
    } catch {
      out = null;
    }
    return { code, output: captured.join("\n"), out };
  } finally {
    console.log = realLog;
    console.error = realError;
  }
}

/** Encrypt with AES-256. An empty user password makes it owner-only. */
export async function encryptPdf(
  pdf: Uint8Array,
  userPassword: string,
  ownerPassword: string,
): Promise<Buffer> {
  const run = await runQpdf({ "in.pdf": pdf }, [
    "--encrypt",
    `--user-password=${userPassword}`,
    `--owner-password=${ownerPassword}`,
    "--bits=256",
    "--allow-insecure",
    "--",
    "in.pdf",
    "out.pdf",
  ]);
  if (!run.out) throw new Error(`qpdf could not encrypt: ${run.output}`);
  return Buffer.from(run.out);
}

/**
 * The text of a PDF in QDF form, split per page. QDF writes a `%% Page N`
 * comment before each page object, which is what lets a test say which page
 * carries a key rather than only that some page does.
 */
export async function qdfPages(pdf: Uint8Array): Promise<string[]> {
  const run = await runQpdf({ "in.pdf": pdf }, [
    "--qdf",
    "--object-streams=disable",
    "--",
    "in.pdf",
    "out.pdf",
  ]);
  if (!run.out) throw new Error(`qpdf could not rewrite: ${run.output}`);
  const text = Buffer.from(run.out).toString("latin1");
  return text.split(/%% Page \d+\n/).slice(1);
}
