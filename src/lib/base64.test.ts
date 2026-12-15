import { describe, expect, it } from "vitest";
import { decodeBase64, encodeBase64, fileToBase64 } from "./base64";

describe("base64", () => {
  it("round-trips utf8 text", () => {
    const input = "Hello, world ✓";
    const encoded = encodeBase64(input, { inputEncoding: "utf8" });
    expect(decodeBase64(encoded, { outputEncoding: "utf8" })).toBe(input);
  });

  it("supports url-safe variant", () => {
    const input = "hello+/=?";
    const encoded = encodeBase64(input, { variant: "url" });
    expect(encoded).not.toContain("=");
    expect(
      decodeBase64(encoded, { outputEncoding: "utf8", variant: "url" }),
    ).toBe(input);
  });

  it("encodes and decodes hex payloads", () => {
    const hex = "48656c6c6f";
    const encoded = encodeBase64(hex, { inputEncoding: "hex" });
    expect(decodeBase64(encoded, { outputEncoding: "hex" })).toBe(hex);
  });

  it("rejects latin1 out-of-range characters", () => {
    expect(() => encodeBase64("€", { inputEncoding: "latin1" })).toThrow(
      /Latin-1 range/,
    );
  });

  it("decodes valid Base64 and rejects other characters", () => {
    expect(decodeBase64("aGVsbG8=")).toBe("hello");
    expect(() => decodeBase64("aGVsbG8*=")).toThrow(/Base64/);
  });

  it("encodes files, including empty ones", async () => {
    await expect(fileToBase64(new Blob([]))).resolves.toBe("");
    await expect(fileToBase64(new Blob(["hi"]))).resolves.toBe("aGk=");
  });
});

it("uses the chosen alphabet and padding for uploads", async () => {
  const blob = new Blob([Uint8Array.of(251, 255)]);
  expect(await fileToBase64(blob)).toBe("+/8=");
  expect(await fileToBase64(blob, "url")).toBe("-_8");
});

it("rejects non-canonical alphabet, padding and trailing bits", () => {
  for (const [input, variant] of [
    ["Zg", "standard"],
    ["Zh==", "standard"],
    ["Zm9=", "standard"],
    ["+/8", "url"],
    ["_x", "url"],
    ["Zg=", "url"],
    ["Zg===", "url"],
    ["Zh==", "url"],
  ] as const) {
    expect(() =>
      decodeBase64(input, { variant, outputEncoding: "hex" }),
    ).toThrow(/Base64/);
  }
  expect(decodeBase64("Z g==\n")).toBe("f");
});

it("accepts Base64url with or without its padding", () => {
  for (const input of ["Zg", "Zg==", "aGk", "aGk="]) {
    expect(decodeBase64(input, { variant: "url", outputEncoding: "hex" })).toBe(
      input.startsWith("Zg") ? "66" : "6869",
    );
  }
  expect(decodeBase64("-_8=", { variant: "url", outputEncoding: "hex" })).toBe(
    "fbff",
  );
});
