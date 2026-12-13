import { describe, expect, it } from "vitest";
import {
  generateBulkNanoids,
  generateNanoid,
  NANOID_ALPHABETS,
  nanoidEntropyBits,
} from "./nanoid";

describe("nanoid", () => {
  it("defines alphabets of distinct characters with the expected sizes", () => {
    const sizes = {
      urlSafe: 64,
      alphanumeric: 62,
      lowercase: 36,
      hex: 16,
      numbers: 10,
    };
    for (const [key, alphabet] of Object.entries(NANOID_ALPHABETS)) {
      expect(new Set(alphabet).size).toBe(alphabet.length);
      expect(alphabet.length).toBe(sizes[key as keyof typeof sizes]);
    }
    expect([...NANOID_ALPHABETS.urlSafe].sort().join("")).toBe(
      [..."-0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ_abcdefghijklmnopqrstuvwxyz"]
        .sort()
        .join(""),
    );
  });

  it("generates the default 21-character URL-safe format", () => {
    const id = generateNanoid({ size: 21, alphabet: "urlSafe" });
    expect(id).toMatch(/^[A-Za-z0-9_-]{21}$/);
  });

  it("keeps to the chosen alphabet and size", () => {
    expect(generateNanoid({ size: 40, alphabet: "hex" })).toMatch(
      /^[0-9a-f]{40}$/,
    );
    expect(generateNanoid({ size: 8, alphabet: "numbers" })).toMatch(/^\d{8}$/);
    expect(generateNanoid({ size: 12, alphabet: "lowercase" })).toMatch(
      /^[0-9a-z]{12}$/,
    );
    expect(generateNanoid({ size: 12, alphabet: "alphanumeric" })).toMatch(
      /^[0-9A-Za-z]{12}$/,
    );
  });

  it("uses every character of the alphabet", () => {
    const seen = new Set(generateNanoid({ size: 256, alphabet: "hex" }));
    expect(seen.size).toBe(16);
  });

  it("validates size and count", () => {
    expect(() => generateNanoid({ size: 1, alphabet: "urlSafe" })).toThrow(
      /between 2 and 256/,
    );
    expect(() => generateNanoid({ size: 257, alphabet: "urlSafe" })).toThrow(
      /between 2 and 256/,
    );
    expect(() =>
      generateBulkNanoids(0, { size: 21, alphabet: "urlSafe" }),
    ).toThrow(/between 1 and 1000/);
    expect(() =>
      generateBulkNanoids(1001, { size: 21, alphabet: "urlSafe" }),
    ).toThrow(/between 1 and 1000/);
  });

  it("produces unique values in a batch", () => {
    const batch = generateBulkNanoids(500, { size: 21, alphabet: "urlSafe" });
    expect(batch).toHaveLength(500);
    expect(new Set(batch).size).toBe(500);
  });

  it("reports entropy", () => {
    expect(nanoidEntropyBits({ size: 21, alphabet: "urlSafe" })).toBe(126);
    expect(nanoidEntropyBits({ size: 32, alphabet: "hex" })).toBe(128);
  });
});
