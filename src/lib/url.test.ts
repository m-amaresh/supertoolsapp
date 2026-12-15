import { expect, it } from "vitest";
import { decodeUrl, encodeUrl } from "./url";

it("preserves reserved delimiters only in full URI mode", () => {
  expect(encodeUrl("a/b ?", "full")).toBe("a/b%20?");
  expect(encodeUrl("a/b ?", "component")).toBe("a%2Fb%20%3F");
  expect(decodeUrl("%2F", "full")).toBe("%2F");
  expect(decodeUrl("%2F", "component")).toBe("/");
  expect(() => decodeUrl("%FF", "component")).toThrow(/Malformed/);
});

it("explains text that UTF-8 cannot encode", () => {
  for (const mode of ["component", "full"] as const)
    expect(() => encodeUrl("a\uD800", mode)).toThrow(/unpaired surrogate/);
});

it("rejects oversized data before conversion", () => {
  for (const convert of [encodeUrl, decodeUrl])
    expect(() => convert("x".repeat(1_000_001), "component")).toThrow(
      /1,000,000/,
    );
});
