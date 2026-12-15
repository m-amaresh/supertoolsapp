import { describe, expect, it } from "vitest";
import { bytesToHex, bytesToText, textToBytes } from "./bytes";

describe("byte conversions", () => {
  it("round-trips a leading UTF-8 byte order mark as data", () => {
    const text = "\uFEFFhello";
    expect(bytesToText(textToBytes(text, "utf8"), "utf8")).toBe(text);
  });

  it("reports malformed UTF-8 instead of inserting replacement characters", () => {
    expect(() => bytesToText(Uint8Array.of(0xff), "utf8")).toThrow(/UTF-8/);
    expect(bytesToText(Uint8Array.of(0xff), "latin1")).toBe("ÿ");
  });

  it("preserves every Latin-1 byte across chunk boundaries", () => {
    const bytes = Uint8Array.from({ length: 16385 }, (_, i) => i % 256);
    expect(textToBytes(bytesToText(bytes, "latin1"), "latin1")).toEqual(bytes);
    expect(bytesToHex(bytes, true)).toBe(
      Buffer.from(bytes).toString("hex").toUpperCase(),
    );
  });
});
