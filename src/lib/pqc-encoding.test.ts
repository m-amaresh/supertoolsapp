import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  byteCount,
  decodePqcBytes,
  decodePqcForLength,
  encodePqcBytes,
  formatDurationMs,
  NOBLE_POST_QUANTUM_VERSION,
  PqcEncodingError,
} from "./pqc-encoding";

const bytes = Uint8Array.from({ length: 48 }, (_, i) => i * 5);

describe("encodePqcBytes and decodePqcBytes", () => {
  it.each(["hex", "base64"] as const)("round-trips %s", (encoding) => {
    const text = encodePqcBytes(bytes, encoding);
    expect(decodePqcBytes(text, encoding)).toEqual(bytes);
  });

  it("writes lowercase hex and padded Base64", () => {
    expect(encodePqcBytes(Uint8Array.of(0xab, 0xcd), "hex")).toBe("abcd");
    expect(encodePqcBytes(Uint8Array.of(1), "base64")).toBe("AQ==");
  });

  it("ignores whitespace and accepts uppercase hex", () => {
    expect(decodePqcBytes(" AB\ncd\t", "hex")).toEqual(
      Uint8Array.of(0xab, 0xcd),
    );
  });

  it.each([
    ["hex", "abz"],
    ["hex", "abc"],
    ["base64", "AQ="],
    ["base64", "A-B_"],
    ["base64", "AR=="],
  ] as const)("refuses %s %j", (encoding, text) => {
    expect(() => decodePqcBytes(text, encoding)).toThrow(PqcEncodingError);
  });
});

describe("decodePqcForLength", () => {
  it.each(["hex", "base64"] as const)(
    "reads %s at the expected length",
    (encoding) => {
      const result = decodePqcForLength(encodePqcBytes(bytes, encoding), 48);
      expect(result).toEqual({
        state: "match",
        bytes,
        encoding,
        ambiguous: false,
      });
    },
  );

  it("flags hex-only text that only fits as Base64", () => {
    const result = decodePqcForLength("0".repeat(64), 48);
    expect(result.state === "match" && result.ambiguous).toBe(true);
  });

  it("reports the length and encoding of a wrong-size value", () => {
    expect(decodePqcForLength("abcd", 48)).toEqual({
      state: "length",
      found: 2,
      encoding: "hex",
    });
  });

  it("reports text that is neither encoding", () => {
    expect(decodePqcForLength("not a value!", 48)).toEqual({
      state: "neither",
    });
  });
});

describe("byteCount and formatDurationMs", () => {
  it("counts bytes in words", () => {
    expect(byteCount(1)).toBe("1 byte");
    expect(byteCount(49856)).toBe("49,856 bytes");
  });

  it.each([
    [0.4234, "0.42 ms"],
    [3.14, "3.1 ms"],
    [1234.5, "1235 ms"],
    [-1, "—"],
    [Number.NaN, "—"],
  ])("formats %d as %s", (ms, text) => {
    expect(formatDurationMs(ms)).toBe(text);
  });
});

describe("NOBLE_POST_QUANTUM_VERSION", () => {
  it("names the exact version package.json pins", () => {
    const pkg = JSON.parse(
      readFileSync(join(__dirname, "../../package.json"), "utf8"),
    ) as { dependencies: Record<string, string> };
    expect(pkg.dependencies["@noble/post-quantum"]).toBe(
      NOBLE_POST_QUANTUM_VERSION,
    );
  });
});
