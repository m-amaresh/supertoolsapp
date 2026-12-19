import { expect, it } from "vitest";
import { convertCaseMultiline } from "./case";

it("keeps line boundaries and splits acronyms and camel case", () => {
  expect(
    convertCaseMultiline("XMLParser\r\nparseHTTPResponse\rtestID", "snake"),
  ).toBe("xml_parser\r\nparse_http_response\rtest_id");
  expect(convertCaseMultiline("A".repeat(50000), "snake")).toBe(
    "a".repeat(50000),
  );
});

it.each([
  ["camel", "hello world-foo_bar", "helloWorldFooBar"],
  ["pascal", "hello world-foo_bar", "HelloWorldFooBar"],
  ["snake", "hello world-foo_bar", "hello_world_foo_bar"],
  ["kebab", "hello world-foo_bar", "hello-world-foo-bar"],
  ["constant", "hello world-foo_bar", "HELLO_WORLD_FOO_BAR"],
  ["upper", "hello world-foo_bar", "HELLO WORLD-FOO_BAR"],
  ["lower", "Hello World-Foo_Bar", "hello world-foo_bar"],
  ["title", "hello wORLD-foo_bar", "Hello World-foo_bar"],
  ["camel", "parseHTTPResponse", "parseHttpResponse"],
  ["kebab", "XMLParser", "xml-parser"],
  ["constant", "userID2fa", "USER_ID2FA"],
] as const)("%s of %j is %j", (mode, input, expected) => {
  expect(convertCaseMultiline(input, mode)).toBe(expected);
});

it.each([
  ["snake", "caféPrice", "café_price"],
  ["snake", "naïveÉcole straße", "naïve_école_straße"],
  ["kebab", "ÜberCool", "über-cool"],
  ["camel", "Ελληνικά λέξη", "ελληνικάΛέξη"],
  ["pascal", "\u{10428}elta value", "\u{10400}eltaValue"],
  ["title", "\u{10428}elta value", "\u{10400}elta Value"],
  ["snake", "e\u0301coleNormale", "e\u0301cole_normale"],
] as const)("handles non-ASCII letters: %s of %j", (mode, input, expected) => {
  expect(convertCaseMultiline(input, mode)).toBe(expected);
});
