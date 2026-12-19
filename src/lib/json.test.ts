import { describe, expect, it } from "vitest";
import {
  formatJson,
  shouldShowValidJsonStatus,
  sortJsonKeys,
  stringifySortedJson,
} from "./json";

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

describe("formatJson: Sort Keys orders every key alphabetically", () => {
  it("puts integer-like keys in string order, not numeric order", () => {
    expect(formatJson('{"2":1,"10":2,"1":3,"a":4}', 0, true).output).toBe(
      '{"1":3,"10":2,"2":1,"a":4}',
    );
  });

  it("sorts nested objects and keeps arrays in order, at every indent", () => {
    const input = '{"b":{"20":true,"3":null},"a":[{"y":1,"x":2}],"10":"s"}';
    for (const indent of [0, 2, 4, "\t"] as const) {
      const output = formatJson(input, indent, true).output ?? "";
      const reference = JSON.stringify(
        { a: [{ x: 2, y: 1 }], b: { 20: true, 3: null }, 10: "s" },
        null,
        indent,
      );
      // Same text as JSON.stringify apart from key order, which it cannot keep.
      expect(output.replace(/\s/g, "").length).toBe(
        reference.replace(/\s/g, "").length,
      );
      expect(JSON.parse(output)).toEqual(JSON.parse(input));
      expect(output.indexOf('"10"')).toBeLessThan(output.indexOf('"a"'));
      expect(output.indexOf('"20"')).toBeLessThan(output.indexOf('"3"'));
    }
    expect(formatJson(input, 2, true).output).toBe(
      '{\n  "10": "s",\n  "a": [\n    {\n      "x": 2,\n      "y": 1\n    }\n  ],\n  "b": {\n    "20": true,\n    "3": null\n  }\n}',
    );
  });

  it("keeps empty objects and arrays compact, like JSON.stringify", () => {
    expect(formatJson('{"b":{},"a":[]}', 2, true).output).toBe(
      '{\n  "a": [],\n  "b": {}\n}',
    );
  });

  it("still preserves number tokens", () => {
    expect(formatJson('{"10":1.50,"9":9007199254740993}', 0, true).output).toBe(
      '{"10":1.50,"9":9007199254740993}',
    );
  });
});

describe("stringifySortedJson", () => {
  it("matches JSON.stringify exactly when no key is integer-like", () => {
    const value = {
      b: [1, "two", null, true, { z: [], y: {}, x: [[{}]] }],
      a: { nested: { deeper: 'é\u2028"q"' }, n: -0.5e-7 },
      c: "",
      d: new Date(0),
    };
    const sorted = {
      a: { n: -0.5e-7, nested: { deeper: 'é\u2028"q"' } },
      b: [1, "two", null, true, { x: [[{}]], y: {}, z: [] }],
      c: "",
      d: new Date(0),
    };
    for (const indent of [0, 1, 2, 4, 12, "\t", "--", ""] as const) {
      expect(stringifySortedJson(value, indent)).toBe(
        JSON.stringify(sorted, null, indent),
      );
    }
    expect(stringifySortedJson("text", 2)).toBe('"text"');
    expect(stringifySortedJson(null, 2)).toBe("null");
  });

  it("drops undefined members and writes undefined array items as null", () => {
    expect(stringifySortedJson({ b: undefined, a: [undefined] }, 0)).toBe(
      '{"a":[null]}',
    );
  });
});
