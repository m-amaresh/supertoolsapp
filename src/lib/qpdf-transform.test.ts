import { describe, expect, it } from "vitest";
import { flattenRefusalMessage } from "./pdf-flatten-issues";
import {
  classifyTransformError,
  encryptedMessage,
  interpretTransformResponse,
  pdfStem,
  type TransformWorkerResponse,
} from "./qpdf-transform";

const WORDING = { verb: "rotate", noun: "Rotation" };

const response = (
  overrides: Partial<TransformWorkerResponse>,
): TransformWorkerResponse => ({
  stage: "run",
  exitCode: 0,
  output: "",
  bytes: null,
  ...overrides,
});

describe("qpdf-transform: shared interpretation", () => {
  it("words the encrypted refusal for the tool", () => {
    expect(encryptedMessage(WORDING)).toMatch(/then rotate the result here/);
    const result = interpretTransformResponse(
      response({
        stage: "inspect",
        exitCode: 2,
        output: "x: invalid password",
      }),
      WORDING,
    );
    expect(!result.ok && result.message).toMatch(/rotate the result/);
  });

  it("words an empty output for the tool", () => {
    const result = interpretTransformResponse(response({}), WORDING);
    expect(!result.ok && result.message).toBe(
      "Rotation finished but produced no output.",
    );
  });

  it("redacts secrets before anything reaches the UI", () => {
    const result = interpretTransformResponse(
      response({
        stage: "inspect",
        exitCode: 0,
        output: "R = 6\nuser password = hunter2",
      }),
      WORDING,
    );
    expect(!result.ok && result.detail).not.toContain("hunter2");
  });

  it("treats a check that passed as success with no bytes", () => {
    const result = interpretTransformResponse(
      response({ stage: "checked", output: "File is not encrypted" }),
      WORDING,
    );
    expect(result.ok).toBe(true);
  });

  it("classifies a non-PDF", () => {
    expect(
      classifyTransformError("in.pdf: not a PDF file", 2, WORDING).code,
    ).toBe("not-a-pdf");
  });
});

describe("qpdf-transform: pdfStem", () => {
  it("strips the extension and falls back for empty names", () => {
    expect(pdfStem(" report.PDF ")).toBe("report");
    expect(pdfStem("")).toBe("document");
    expect(pdfStem(".pdf")).toBe("document");
  });
});

describe("qpdf-transform: info passthrough", () => {
  it("carries the worker's flatten counts on success", () => {
    const result = interpretTransformResponse(
      response({
        bytes: new Uint8Array([1]).buffer,
        info: { fields: 3, generated: 1, remaining: 0 },
      }),
      WORDING,
    );
    expect(result.ok && result.info).toEqual({
      fields: 3,
      generated: 1,
      remaining: 0,
    });
  });

  it("omits info when the worker sends none", () => {
    const result = interpretTransformResponse(
      response({ bytes: new Uint8Array([1]).buffer }),
      WORDING,
    );
    expect(result.ok && "info" in result).toBe(false);
  });
});

it("reports preflight refusals without creating a PDF", () => {
  const refusal = interpretTransformResponse(
    response({
      stage: "refused",
      exitCode: -1,
      info: {
        fields: 3,
        generated: 0,
        remaining: 0,
        unsupported: [
          { name: "pin", reason: "password" },
          { name: "address", reason: "multiline" },
          { name: "product", reason: "labels" },
          { name: "", reason: "no-view" },
        ],
      },
    }),
    { verb: "flatten", noun: "Flattening", refusal: flattenRefusalMessage },
  );
  expect(refusal.ok).toBe(false);
  if (!refusal.ok) {
    expect(refusal.message).toContain("“pin” would show a password");
    expect(refusal.message).toContain(
      "“address” would squeeze multi-line text",
    );
    expect(refusal.message).toContain(
      "“product” would show a choice's internal code",
    );
    expect(refusal.message).toContain("hidden from screen view");
  }
});
