/**
 * Instruments a page for the tests of what it holds and lets go of: reads
 * everything in it, tracks its blob: URLs, workers and zeroed bytes, and holds
 * a finished result (a paste, a file read, a Web Crypto call, a worker's
 * answer) until the test releases it. Pass `instrument` to `addInitScript`.
 */

/** What the page can be made to wait for: each holds a finished result. */
export type Gate =
  "clipboard" | "read" | "encrypt" | "decrypt" | "sign" | "worker";

interface Probe {
  /** Everything a reader, or a script, could find in the page. */
  text: () => string;
  live: () => string;
  /** blob: URLs made and not yet revoked. */
  urls: Set<string>;
  pagehides: number;
  /** What each byte array held before zeros filled it, if they still do. */
  zeroed: () => string[];
  workers: { made: number; ended: number };
  clipboard: string;
  hold: (gate: Gate) => void;
  waiting: (gate: Gate) => number;
  release: (gate: Gate) => void;
}
export type ProbeWindow = typeof window & { __probe: Probe };

/** Runs in the page before its own scripts. */
export function instrument() {
  const held = new Map<string, (() => void)[]>();
  const pass = async (gate: string) => {
    const queue = held.get(gate);
    if (queue) await new Promise<void>((resolve) => queue.push(resolve));
  };
  const filled: { held: string; bytes: Uint8Array }[] = [];
  const probe: Probe = {
    text: () =>
      [
        document.documentElement.outerHTML,
        ...Array.from(
          document.querySelectorAll<HTMLInputElement>("input, textarea"),
          (field) => field.value,
        ),
      ].join("\n"),
    live: () =>
      Array.from(
        document.querySelectorAll("main [aria-live]"),
        (region) => region.textContent,
      ).join(""),
    urls: new Set(),
    pagehides: 0,
    zeroed: () =>
      filled
        .filter(({ bytes }) => bytes.every((byte) => byte === 0))
        .map(({ held: text }) => text),
    workers: { made: 0, ended: 0 },
    clipboard: "",
    hold: (gate) => held.set(gate, []),
    waiting: (gate) => held.get(gate)?.length ?? 0,
    release: (gate) => {
      const queue = held.get(gate) ?? [];
      held.delete(gate);
      for (const go of queue) go();
    },
  };
  Object.assign(window, { __probe: probe });
  window.addEventListener("pagehide", () => {
    probe.pagehides += 1;
  });

  const create = URL.createObjectURL;
  URL.createObjectURL = (object: Blob | MediaSource) => {
    const url = create.call(URL, object);
    probe.urls.add(url);
    return url;
  };
  const revoke = URL.revokeObjectURL;
  URL.revokeObjectURL = (url: string) => {
    probe.urls.delete(url);
    revoke.call(URL, url);
  };

  const fill = Uint8Array.prototype.fill;
  Uint8Array.prototype.fill = function (this: Uint8Array, ...args) {
    if (args[0] === 0)
      filled.push({ held: new TextDecoder().decode(this), bytes: this });
    return fill.apply(this, args);
  } as typeof fill;

  navigator.clipboard.readText = async () => {
    await pass("clipboard");
    return probe.clipboard;
  };
  const arrayBuffer = Blob.prototype.arrayBuffer;
  Blob.prototype.arrayBuffer = async function (this: Blob) {
    const bytes = await arrayBuffer.call(this);
    await pass("read");
    return bytes;
  };
  const readText = Blob.prototype.text;
  Blob.prototype.text = async function (this: Blob) {
    const text = await readText.call(this);
    await pass("read");
    return text;
  };
  const read = ReadableStreamDefaultReader.prototype.read;
  ReadableStreamDefaultReader.prototype.read = async function (
    this: ReadableStreamDefaultReader,
  ) {
    const chunk = await read.call(this);
    await pass("read");
    return chunk;
  } as typeof read;
  // Web Crypto exists only in a secure context, which 127.0.0.1 is.
  const subtle = crypto.subtle as unknown as Record<
    string,
    (...args: unknown[]) => Promise<unknown>
  >;
  for (const name of ["encrypt", "decrypt", "sign"]) {
    const real = subtle[name].bind(crypto.subtle);
    Object.assign(crypto.subtle, {
      [name]: async (...args: unknown[]) => {
        const result = await real(...args);
        await pass(name);
        return result;
      },
    });
  }
  const RealWorker = window.Worker;
  window.Worker = class extends RealWorker {
    constructor(url: string | URL, options?: WorkerOptions) {
      super(url, options);
      probe.workers.made += 1;
    }
    terminate() {
      probe.workers.ended += 1;
      super.terminate();
    }
    set onmessage(handler: ((event: MessageEvent) => void) | null) {
      super.onmessage =
        handler && ((event) => void pass("worker").then(() => handler(event)));
    }
  };
}
