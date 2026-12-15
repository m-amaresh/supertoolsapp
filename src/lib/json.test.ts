import { describe, expect, it } from "vitest";
import { formatJson, shouldShowValidJsonStatus, sortJsonKeys } from "./json";

describe("json status", () => {
  it("does not show valid status for oversized input", () => {
    expect(
      shouldShowValidJsonStatus({
        input: '{"a":1}',
        hasError: false,
        oversized: true,
      }),
    ).toBe(false);
  });

  it("shows valid status only for non-empty non-oversized inputs without errors", () => {
    expect(
      shouldShowValidJsonStatus({
        input: '{"a":1}',
        hasError: false,
        oversized: false,
      }),
    ).toBe(true);
  });

  it("sorts keys without losing a __proto__ key", () => {
    const sorted = sortJsonKeys(JSON.parse('{"b":2,"__proto__":{"a":1}}'));
    expect(JSON.stringify(sorted)).toBe('{"__proto__":{"a":1},"b":2}');
    expect(Object.getPrototypeOf(sorted)).toBe(Object.prototype);
  });
});

describe("formatJson", () => {
  it("preserves number tokens when sorting and minifying", () => {
    expect(
      formatJson('{"z":9007199254740993,"a":[1e400,1.2300,-0]}', 0, true)
        .output,
    ).toBe('{"a":[1e400,1.2300,-0],"z":9007199254740993}');
  });
  it("returns an error for excessive nesting and invalid syntax", () => {
    expect(
      formatJson("[".repeat(10000) + "]".repeat(10000), 2, true).error?.message,
    ).toMatch(/nest/i);
    expect(formatJson('{"a":}', 2, false).error).toBeDefined();
    expect(formatJson("null", 2, false).output).toBe("null");
  });
});
