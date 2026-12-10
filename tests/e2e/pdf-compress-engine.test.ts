import { createRequire } from "node:module";
import { deflateSync } from "node:zlib";
import { describe, expect, it } from "vitest";

import {
  buildCompressArgs,
  COMPRESSION_LEVELS,
  type PdfCompressionLevel,
} from "../../src/lib/pdf-compress";
import { makePdf } from "./make-pdf";

/**
 * Runs `buildCompressArgs` against the real qpdf the app ships.
 *
 * The unit suite proves the function emits the flags it intends to. Only the
 * engine can prove they are accepted, that the output still parses, and that
 * the levels actually order by size on a document with an image in it.
 *
 * Lives in the e2e suite because it instantiates the WASM engine. It needs no
 * browser and no server.
 */

const require = createRequire(import.meta.url);

type Qpdf = {
  callMain: (args: string[]) => number;
  FS: {
    writeFile: (path: string, data: Uint8Array) => void;
    readFile: (path: string) => Uint8Array;
  };
};

const succeeded = (code: number) => code === 0 || code === 3;

/** A fresh engine per call: MEMFS persists across `callMain` invocations. */
async function loadQpdf(): Promise<{ qpdf: Qpdf; output: () => string }> {
  const initQpdf = require("@neslinesli93/qpdf-wasm");
  let captured: string[] = [];
  const realLog = console.log;
  const realError = console.error;
  console.log = (...args: unknown[]) => {
    captured.push(args.map(String).join(" "));
  };
  console.error = (...args: unknown[]) => {
    captured.push(args.map(String).join(" "));
  };
  try {
    const qpdf: Qpdf = await initQpdf({ noInitialRun: true });
    captured = [];
    return {
      qpdf,
      output: () => {
        const text = captured.join("\n");
        captured = [];
        return text;
      },
    };
  } finally {
    console.log = realLog;
    console.error = realError;
  }
}

/**
 * A one-page PDF holding a 256×256 RGB gradient stored with the weakest
 * Flate level — the shape `--optimize-images` exists for.
 */
function makeImagePdf(): Buffer {
  const size = 256;
  const raw = Buffer.alloc(size * size * 3);
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const i = (y * size + x) * 3;
      raw[i] = x;
      raw[i + 1] = y;
      raw[i + 2] = (x * y) >> 8;
    }
  }
  const image = deflateSync(raw, { level: 1 });
  const content = "q 200 0 0 200 0 0 cm /Im1 Do Q\n";

  const objects: Buffer[] = [
    Buffer.from("<</Type/Catalog/Pages 2 0 R>>", "latin1"),
    Buffer.from("<</Type/Pages/Kids[3 0 R]/Count 1>>", "latin1"),
    Buffer.from(
      "<</Type/Page/Parent 2 0 R/MediaBox[0 0 200 200]/Contents 4 0 R/Resources<</XObject<</Im1 5 0 R>>>>>>",
      "latin1",
    ),
    Buffer.from(
      `<</Length ${content.length}>>\nstream\n${content}endstream`,
      "latin1",
    ),
    Buffer.concat([
      Buffer.from(
        `<</Type/XObject/Subtype/Image/Width ${size}/Height ${size}/ColorSpace/DeviceRGB/BitsPerComponent 8/Filter/FlateDecode/Length ${image.length}>>\nstream\n`,
        "latin1",
      ),
      image,
      Buffer.from("\nendstream", "latin1"),
    ]),
  ];

  const parts = [Buffer.from("%PDF-1.4\n", "latin1")];
  let length = parts[0].length;
  const offsets: number[] = [];
  objects.forEach((body, index) => {
    offsets.push(length);
    const chunk = Buffer.concat([
      Buffer.from(`${index + 1} 0 obj\n`, "latin1"),
      body,
      Buffer.from("\nendobj\n", "latin1"),
    ]);
    parts.push(chunk);
    length += chunk.length;
  });

  let xref = `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const offset of offsets) {
    xref += `${String(offset).padStart(10, "0")} 00000 n \n`;
  }
  xref += `trailer<</Size ${objects.length + 1}/Root 1 0 R>>\nstartxref\n${length}\n%%EOF\n`;
  parts.push(Buffer.from(xref, "latin1"));
  return Buffer.concat(parts);
}

async function compress(
  input: Buffer,
  level: PdfCompressionLevel,
): Promise<{ bytes: Uint8Array; pages: number }> {
  const { qpdf, output } = await loadQpdf();
  qpdf.FS.writeFile("in.pdf", new Uint8Array(input));

  const code = qpdf.callMain(buildCompressArgs(level, "in.pdf", "out.pdf"));
  const log = output();
  expect(succeeded(code), `qpdf exited ${code}: ${log}`).toBe(true);
  const bytes = qpdf.FS.readFile("out.pdf");

  // The output must still be a PDF qpdf reads cleanly, page count intact.
  qpdf.FS.writeFile("check.pdf", bytes);
  const checkCode = qpdf.callMain(["--show-npages", "--", "check.pdf"]);
  const pages = Number.parseInt(output().trim(), 10);
  expect(succeeded(checkCode)).toBe(true);

  return { bytes, pages };
}

describe("pdf-compress engine: qpdf accepts every level", () => {
  for (const level of COMPRESSION_LEVELS) {
    it(`${level} produces a readable PDF with every page`, async () => {
      const { pages } = await compress(makePdf("C", 5), level);
      expect(pages).toBe(5);
    });
  }
});

describe("pdf-compress engine: savings", () => {
  it("shrinks uncompressed text streams losslessly", async () => {
    const input = makePdf("Some repetitive page text ", 40);
    const { bytes } = await compress(input, "lossless");
    expect(bytes.length).toBeLessThan(input.length);
  });

  it("orders the levels by size on a document with an image", async () => {
    const input = makeImagePdf();
    const lossless = (await compress(input, "lossless")).bytes.length;
    const balanced = (await compress(input, "balanced")).bytes.length;
    const strong = (await compress(input, "strong")).bytes.length;

    // Lossless is no guarantee of a smaller file: here recompressing the
    // image gains almost nothing, and the xref stream it adds costs more.
    // That is the case the UI's "no smaller, keep your original" path covers.
    expect(Math.abs(lossless - input.length)).toBeLessThan(input.length * 0.01);
    expect(balanced).toBeLessThan(input.length / 2);
    expect(balanced).toBeLessThan(lossless);
    expect(strong).toBeLessThan(balanced);
  });
});
