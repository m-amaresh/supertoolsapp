import { describe, expect, it } from "vitest";
import {
  buildCompressArgs,
  COMPRESSION_LEVELS,
  classifyQpdfError,
  compressedFileName,
  compressionOutcome,
  describeOutcome,
  interpretWorkerResponse,
  jpegQuality,
  LOSSLESS_ARGS,
  MAX_PDF_BYTES,
  type PdfCompressWorkerResponse,
  validateRequest,
  validateRequestMetadata,
} from "./pdf-compress";

const pdfBytes = (body = "") =>
  new TextEncoder().encode(`%PDF-1.7\n${body}`) as Uint8Array;

describe("pdf-compress: qpdf argument construction", () => {
  it("ends with -- and the two paths", () => {
    for (const level of COMPRESSION_LEVELS) {
      const args = buildCompressArgs(level, "in.pdf", "out.pdf");
      expect(args.slice(-3)).toEqual(["--", "in.pdf", "out.pdf"]);
    }
  });

  it("always applies the lossless flags", () => {
    for (const level of COMPRESSION_LEVELS) {
      const args = buildCompressArgs(level, "i", "o");
      for (const flag of LOSSLESS_ARGS) expect(args).toContain(flag);
    }
  });

  it("leaves images alone in lossless mode", () => {
    const args = buildCompressArgs("lossless", "i", "o");
    expect(args).not.toContain("--optimize-images");
    expect(args.some((a) => a.startsWith("--jpeg-quality"))).toBe(false);
  });

  it("re-encodes images at quality 75 for balanced and 50 for strong", () => {
    expect(buildCompressArgs("balanced", "i", "o")).toEqual(
      expect.arrayContaining(["--optimize-images", "--jpeg-quality=75"]),
    );
    expect(buildCompressArgs("strong", "i", "o")).toEqual(
      expect.arrayContaining(["--optimize-images", "--jpeg-quality=50"]),
    );
  });

  it("orders the levels from gentlest to strongest", () => {
    expect(jpegQuality("lossless")).toBeNull();
    expect(jpegQuality("balanced")).toBeGreaterThan(
      jpegQuality("strong") ?? Number.POSITIVE_INFINITY,
    );
  });

  it("emits no duplicate flags", () => {
    for (const level of COMPRESSION_LEVELS) {
      const args = buildCompressArgs(level, "i", "o");
      expect(new Set(args).size).toBe(args.length);
    }
  });
});

describe("pdf-compress: qpdf error classification", () => {
  it("reads an invalid password as an encrypted input", () => {
    const result = classifyQpdfError("qpdf: in.pdf: invalid password", 2);
    expect(result.code).toBe("encrypted");
    expect(result.message).toMatch(/Password Remover/);
  });

  it("detects a non-PDF", () => {
    expect(classifyQpdfError("in.pdf: can't find PDF header", 2).code).toBe(
      "not-a-pdf",
    );
  });

  it("detects a damaged file", () => {
    expect(classifyQpdfError("x: in.pdf: can't find startxref", 2).code).toBe(
      "damaged",
    );
  });

  it("falls back to the first line, without the program prefix", () => {
    const result = classifyQpdfError("qpdf: something odd\nmore", 2);
    expect(result.code).toBe("unknown");
    expect(result.message).toBe("something odd");
  });

  it("falls back to the exit code when there is no output at all", () => {
    expect(classifyQpdfError("", 7).message).toMatch(/code 7/);
  });
});

describe("pdf-compress: worker response interpretation", () => {
  const response = (
    overrides: Partial<PdfCompressWorkerResponse>,
  ): PdfCompressWorkerResponse => ({
    stage: "run",
    exitCode: 0,
    output: "",
    bytes: null,
    ...overrides,
  });

  it("reports a startup failure as an engine problem", () => {
    const result = interpretWorkerResponse(
      response({ stage: "startup", exitCode: -1, output: "boom" }),
    );
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.code).toBe("worker-failed");
  });

  it("refuses a file qpdf could not open without a password", () => {
    const result = interpretWorkerResponse(
      response({
        stage: "inspect",
        exitCode: 2,
        output: "qpdf: in.pdf: invalid password",
      }),
    );
    expect(!result.ok && result.code).toBe("encrypted");
  });

  it("refuses a file that opens but is still encrypted", () => {
    const result = interpretWorkerResponse(
      response({
        stage: "inspect",
        exitCode: 0,
        output: "R = 6\nP = -4\nUser password = ",
      }),
    );
    expect(!result.ok && result.code).toBe("encrypted");
  });

  it("treats a stalled inspect pass as an engine problem", () => {
    const result = interpretWorkerResponse(
      response({
        stage: "inspect",
        exitCode: 0,
        output: "File is not encrypted",
      }),
    );
    expect(!result.ok && result.code).toBe("worker-failed");
  });

  it("returns the compressed bytes on success", () => {
    const bytes = new Uint8Array([1, 2, 3]).buffer;
    const result = interpretWorkerResponse(response({ bytes }));
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(Array.from(result.bytes)).toEqual([1, 2, 3]);
      expect(result.warnings).toEqual([]);
    }
  });

  it("accepts exit code 3 and surfaces its warnings", () => {
    const result = interpretWorkerResponse(
      response({
        exitCode: 3,
        output:
          "WARNING: in.pdf: file is damaged\nqpdf: operation succeeded with warnings",
        bytes: new Uint8Array([1]).buffer,
      }),
    );
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.warnings).toEqual(["file is damaged"]);
  });

  it("fails when the compress pass produced no bytes", () => {
    expect(interpretWorkerResponse(response({})).ok).toBe(false);
    expect(
      interpretWorkerResponse(response({ bytes: new ArrayBuffer(0) })).ok,
    ).toBe(false);
  });

  it("classifies a failed compress pass", () => {
    const result = interpretWorkerResponse(
      response({ exitCode: 2, output: "x: in.pdf: can't find startxref" }),
    );
    expect(!result.ok && result.code).toBe("damaged");
  });
});

describe("pdf-compress: size outcome", () => {
  it("reports a real saving", () => {
    const outcome = compressionOutcome(1000, 400);
    expect(outcome).toMatchObject({
      saved: 600,
      percent: 60,
      smaller: true,
      marginal: false,
    });
  });

  it("floors the percentage so a near-total saving never reads as 100%", () => {
    expect(compressionOutcome(1000, 1).percent).toBe(99);
  });

  it("flags a saving under 2% as marginal", () => {
    expect(compressionOutcome(1000, 990).marginal).toBe(true);
    expect(compressionOutcome(1000, 980).marginal).toBe(false);
  });

  it("treats an equal or larger output as not smaller", () => {
    for (const after of [1000, 1200]) {
      const outcome = compressionOutcome(1000, after);
      expect(outcome.smaller).toBe(false);
      expect(outcome.percent).toBe(0);
      expect(outcome.marginal).toBe(false);
    }
  });

  it("describes each case in one line", () => {
    expect(describeOutcome(compressionOutcome(2048, 1024))).toBe(
      "2.0 KB → 1.0 KB, 50% smaller",
    );
    expect(describeOutcome(compressionOutcome(100_000, 99_900))).toMatch(
      /under 1% smaller$/,
    );
    expect(describeOutcome(compressionOutcome(100, 120))).toMatch(
      /no smaller than the original$/,
    );
  });
});

describe("pdf-compress: output naming", () => {
  it("names the output after the input", () => {
    expect(compressedFileName("report.pdf")).toBe("report-compressed.pdf");
  });

  it("is case-insensitive about the extension", () => {
    expect(compressedFileName("Scan.PDF")).toBe("Scan-compressed.pdf");
  });

  it("handles a name with no extension or no name", () => {
    expect(compressedFileName("notes")).toBe("notes-compressed.pdf");
    expect(compressedFileName("   ")).toBe("document-compressed.pdf");
    expect(compressedFileName(".pdf")).toBe("document-compressed.pdf");
  });
});

describe("pdf-compress: validation", () => {
  it("accepts a well-sized file before reading it", () => {
    expect(validateRequestMetadata(1024)).toBeNull();
  });

  it("rejects an empty or oversized file before reading it", () => {
    expect(validateRequestMetadata(0)?.code).toBe("empty-file");
    expect(validateRequestMetadata(MAX_PDF_BYTES + 1)?.code).toBe("too-large");
  });

  it("accepts PDF bytes", () => {
    expect(validateRequest(pdfBytes())).toBeNull();
  });

  it("rejects bytes that are not a PDF", () => {
    expect(validateRequest(new TextEncoder().encode("hello"))?.code).toBe(
      "not-a-pdf",
    );
  });
});
