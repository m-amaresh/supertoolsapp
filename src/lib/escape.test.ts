import { describe, expect, it } from "vitest";
import { EscapeError, escapeString, unescapeString } from "./escape";

describe("escape", () => {
  it("escapes and unescapes html", () => {
    const raw = `<div class="x">Tom & Jerry</div>`;
    const escaped = escapeString(raw, "html");
    expect(escaped).toContain("&lt;div");
    expect(unescapeString(escaped, "html")).toBe(raw);
  });

  it("escapes and unescapes json sequences", () => {
    const raw = 'line1\n"quoted"';
    const escaped = escapeString(raw, "json");
    expect(escaped).toContain("\\n");
    expect(unescapeString(escaped, "json")).toBe(raw);
  });

  it("reports invalid url decode instead of returning it unchanged", () => {
    const malformed = "%E0%A4%A";
    expect(() => unescapeString(malformed, "url")).toThrow(EscapeError);
    expect(() => unescapeString(malformed, "url")).toThrow(
      "Malformed percent-encoded sequence",
    );
  });

  it("escapes and unescapes regex control characters", () => {
    const raw = "a+b?";
    const escaped = escapeString(raw, "regex");
    expect(escaped).toBe("a\\+b\\?");
    expect(unescapeString(escaped, "regex")).toBe(raw);
  });
});

describe("escape: input it cannot represent", () => {
  it("refuses a lone surrogate in URL mode with a typed error", () => {
    expect(() => escapeString("a\uD800b", "url")).toThrow(EscapeError);
    expect(() => escapeString("a\uD800b", "url")).toThrow(
      "Text contains an unpaired surrogate character",
    );
    // Other modes have no trouble with it.
    expect(escapeString("a\uD800b", "regex")).toBe("a\uD800b");
  });

  it.each(["\\x41", "\\uZZZZ", "abc\\", "\\u12"])(
    "refuses the invalid JSON escape in %j",
    (input) => {
      expect(() => unescapeString(input, "json")).toThrow(EscapeError);
      expect(() => unescapeString(input, "json")).toThrow(/Invalid escape/);
    },
  );

  it("still decodes every valid JSON escape", () => {
    expect(unescapeString('\\"\\\\\\/\\b\\f\\n\\r\\t\\u00e9', "json")).toBe(
      '"\\/\b\f\n\r\t\u00e9',
    );
  });
});

describe("escape: HTML character references", () => {
  it.each([
    ["&#60;b&#62;", "<b>"],
    ["&#x3C;&#X3e;", "<>"],
    ["it&apos;s&nbsp;fine", "it's\u00a0fine"],
    ["&copy; &mdash; &hellip;", "\u00a9 \u2014 \u2026"],
    ["&#128512;", "\u{1F600}"],
    ["&#39;quoted&#39;", "'quoted'"],
  ])("decodes %j", (input, expected) => {
    expect(unescapeString(input, "html")).toBe(expected);
  });

  it("leaves names that only Object.prototype knows as written", () => {
    expect(
      unescapeString("&constructor; &toString; &__proto__; &amp;", "html"),
    ).toBe("&constructor; &toString; &__proto__; &");
  });

  it("leaves unknown names and impossible numbers as written", () => {
    expect(unescapeString("&madeup; &#xD800; &#1114112;", "html")).toBe(
      "&madeup; &#xD800; &#1114112;",
    );
  });
});
