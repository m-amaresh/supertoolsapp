import { createRequire } from "node:module";
import { deflateSync } from "node:zlib";
import { describe, expect, it } from "vitest";

import { buildImagePdf, layoutPage } from "../../src/lib/images-to-pdf";
import { buildMetadataArgs } from "../../src/lib/pdf-metadata";
import { buildRotateArgs } from "../../src/lib/pdf-rotate";
import { makePdf, makeTaggedPdf } from "./make-pdf";

/**
 * Drives the rotate and metadata argv, and the images-to-PDF writer's output,
 * through the real qpdf the app ships.
 *
 * Unit tests prove the strings and bytes are what the code intends. Only the
 * engine proves qpdf accepts the flags and that the hand-written PDF is one a
 * strict parser reads without repairing it — a writer whose xref offsets were
 * slightly off would still open in forgiving viewers and pass every unit test.
 */

const require = createRequire(import.meta.url);

type Qpdf = {
  callMain: (args: string[]) => number;
  FS: {
    writeFile: (path: string, data: Uint8Array) => void;
    readFile: (path: string) => Uint8Array;
  };
};

/** Run one qpdf command in a fresh engine; returns exit code, output, out.pdf. */
async function qpdf(
  input: Uint8Array,
  args: string[],
): Promise<{ code: number; output: string; bytes: Uint8Array | null }> {
  const initQpdf = require("@neslinesli93/qpdf-wasm");
  const captured: string[] = [];
  const realLog = console.log;
  const realError = console.error;
  console.log = (...parts: unknown[]) => {
    captured.push(parts.map(String).join(" "));
  };
  console.error = console.log;
  try {
    const engine: Qpdf = await initQpdf({ noInitialRun: true });
    captured.length = 0;
    engine.FS.writeFile("in.pdf", input);
    const code = engine.callMain(args);
    let bytes: Uint8Array | null = null;
    try {
      bytes = engine.FS.readFile("out.pdf");
    } catch {
      bytes = null;
    }
    return { code, output: captured.join("\n"), bytes };
  } finally {
    console.log = realLog;
    console.error = realError;
  }
}

/** Uncompressed, readable text of a PDF, for asserting on its objects. */
async function qdfText(pdf: Uint8Array): Promise<string> {
  const { code, bytes } = await qpdf(pdf, [
    "--qdf",
    "--object-streams=disable",
    "--",
    "in.pdf",
    "out.pdf",
  ]);
  expect(code).toBe(0);
  return Buffer.from(bytes ?? []).toString("latin1");
}

describe("pdf-rotate engine", () => {
  it("adds to each page's existing rotation", async () => {
    const run = await qpdf(
      makeTaggedPdf(),
      buildRotateArgs("right", [1, 2], 2, "in.pdf", "out.pdf"),
    );
    expect(run.code).toBe(0);
    const text = await qdfText(run.bytes as Uint8Array);
    expect(text.match(/\/Rotate \d+/g)).toEqual(["/Rotate 90", "/Rotate 180"]);
  });

  it("turns only the listed pages, and left means -90", async () => {
    const run = await qpdf(
      new Uint8Array(makePdf("R", 3)),
      buildRotateArgs("left", [2], 3, "in.pdf", "out.pdf"),
    );
    expect(run.code).toBe(0);
    const text = await qdfText(run.bytes as Uint8Array);
    expect(text.match(/\/Rotate \d+/g)).toEqual(["/Rotate 270"]);
  });
});

describe("pdf-metadata engine", () => {
  // The worker empties the Info dictionary before running these flags; the
  // full path is driven in pdf-more-tools.test.ts. This pins down why.
  it("--remove-info alone keeps /ModDate, which the worker has to handle", async () => {
    const run = await qpdf(
      makeTaggedPdf(),
      buildMetadataArgs("in.pdf", "out.pdf"),
    );
    expect(run.code).toBe(0);
    const after = await qdfText(run.bytes as Uint8Array);
    expect(after).not.toContain("Jane Doe");
    expect(after).not.toContain("Secret plan");
    expect(after).not.toMatch(/\/Metadata\b/);
    expect(after).toContain("/ModDate");
  });
});

describe("images-to-pdf engine", () => {
  it("writes a PDF qpdf checks clean, with the right pages and sizes", async () => {
    const width = 64;
    const height = 32;
    const rgb = Buffer.alloc(width * height * 3, 200);
    const image = {
      kind: "flate" as const,
      bytes: new Uint8Array(deflateSync(rgb)),
      width,
      height,
    };
    const pdf = buildImagePdf([
      { image, layout: layoutPage(width, height, "fit") },
      { image, layout: layoutPage(width, height, "a4") },
      { image, layout: layoutPage(height, width, "letter") },
    ]);

    // --check decodes every Flate stream and exits non-zero on any problem,
    // including an xref table it had to reconstruct.
    const check = await qpdf(pdf, ["--check", "--", "in.pdf"]);
    expect(check.output).not.toMatch(/WARNING/i);
    expect(check.code).toBe(0);

    const pages = await qpdf(pdf, ["--show-npages", "--", "in.pdf"]);
    expect(pages.output.trim()).toBe("3");

    // QDF spreads arrays over several lines; collapse them to compare.
    const text = (await qdfText(pdf)).replace(/\s+/g, " ");
    expect(text).toContain("/MediaBox [ 0 0 48 24 ]");
    expect(text).toContain("/MediaBox [ 0 0 841.89 595.28 ]");
    expect(text).toContain("/MediaBox [ 0 0 612 792 ]");
  });
});
