import { describe, expect, it } from "vitest";
import { formatXml, minifyXml, parseXml, type XmlParseResult } from "./xml";

function ok(input: string): Extract<XmlParseResult, { ok: true }> {
  const result = parseXml(input);
  if (!result.ok) {
    throw new Error(
      `Expected valid XML, got ${result.error.message} at ${result.error.line}:${result.error.column}`,
    );
  }
  return result;
}

function error(input: string) {
  const result = parseXml(input);
  if (result.ok) throw new Error("Expected a parse error");
  return result.error;
}

describe("parseXml well-formedness", () => {
  it("accepts a typical document with prolog, namespaces and entities", () => {
    const result = ok(
      `<?xml version="1.0" encoding="UTF-8"?>
<!-- feed -->
<!DOCTYPE feed>
<feed xmlns="http://www.w3.org/2005/Atom" xmlns:x="urn:x">
  <title type='text'>Tom &amp; Jerry &#169; &#x1F600;</title>
  <x:item x:id="1"><![CDATA[<raw> & stuff]]></x:item>
  <?render fast?>
  <empty/>
</feed>
`,
    );
    expect(result.stats).toEqual({ elements: 4, attributes: 4, maxDepth: 2 });
  });

  it.each([
    [
      "<a><b></a>",
      /Expected <\/b> \(opened at line 1, column 4\), found <\/a>/,
      1,
      7,
    ],
    ["<a>", /<a> is never closed/, 1, 1],
    ["</a>", /Unexpected closing tag <\/a>/, 1, 1],
    ["<a></a><b/>", /Only one root element/, 1, 8],
    ["hello<a/>", /Text is not allowed before the root/, 1, 1],
    ["<a/>\n  junk", /Text is not allowed after the root/, 2, 3],
    ["", /no root element/, 1, 1],
    ['<a x="1" x="2"/>', /Duplicate attribute x/, 1, 10],
    ['<a x="1"y="2"/>', /whitespace before the next attribute/, 1, 9],
    ["<a x/>", /Attribute x needs a value/, 1, 4],
    ["<a x=1/>", /must be in quotes/, 1, 6],
    ['<a x="<"/>', /cannot contain "<"/, 1, 7],
    ["<a>Tom & Jerry</a>", /bare "&"/, 1, 8],
    ["<a>&nbsp;</a>", /Undefined entity &nbsp;/, 1, 4],
    ["<a>&#0;</a>", /not allowed in XML/, 1, 4],
    ["<a>x ]]> y</a>", /cannot contain "]]>"/, 1, 6],
    ["<a><!-- a -- b --></a>", /cannot contain "--"/, 1, 11],
    ["<![CDATA[x]]><a/>", /only allowed inside the root/, 1, 1],
    ['<a/><?xml version="1.0"?>', /only allowed at the very start/, 1, 5],
    ['  <?xml version="1.0"?><a/>', /only allowed at the very start/, 1, 3],
    ["<p:a/>", /prefix "p" is not declared/, 1, 2],
    ['<a xmlns:p=""/>', /cannot be bound to an empty URI/, 1, 4],
    ["<1a/>", /Expected an element name/, 1, 2],
    ["<a>\u0001</a>", /U\+0001 is not allowed/, 1, 4],
    ["<a><!-- open", /comment is never closed/, 1, 4],
  ])("rejects %j", (input, message, line, column) => {
    const e = error(input);
    expect(e.message).toMatch(message);
    expect({ line: e.line, column: e.column }).toEqual({ line, column });
  });

  it("allows entities a DTD declares, and any entity when a DTD is external", () => {
    ok('<!DOCTYPE a [<!ENTITY co "Acme">]><a>&co;</a>');
    ok(
      '<!DOCTYPE html PUBLIC "-//W3C//DTD XHTML 1.0//EN" "x.dtd"><html>&nbsp;</html>',
    );
    expect(
      error('<!DOCTYPE a [<!ENTITY co "Acme">]><a>&other;</a>').message,
    ).toMatch(/Undefined entity/);
  });

  it("scopes namespace prefixes to the declaring element", () => {
    ok('<a xmlns:p="urn:p"><p:b p:c="1"/></a>');
    expect(error('<a><b xmlns:p="urn:p"/><p:c/></a>').message).toMatch(
      /prefix "p" is not declared/,
    );
  });

  it("counts columns in code points and normalises CRLF", () => {
    const e = error("<a>\r\n😀 & x</a>");
    expect({ line: e.line, column: e.column }).toEqual({ line: 2, column: 3 });
  });

  it("drops a leading BOM", () => {
    expect(formatXml(ok("\uFEFF<a/>"))).toBe("<a/>");
  });
});

describe("formatXml", () => {
  it("indents element-only content and keeps text inline", () => {
    const input = `<?xml version="1.0"?><root><a   x='1'  y="2">text</a><b><c/></b><d></d></root>`;
    expect(formatXml(ok(input))).toBe(
      `<?xml version="1.0"?>
<root>
  <a x='1' y="2">text</a>
  <b>
    <c/>
  </b>
  <d></d>
</root>`,
    );
  });

  it("supports four spaces and tabs", () => {
    const parsed = ok("<a><b/></a>");
    expect(formatXml(parsed, "4")).toBe("<a>\n    <b/>\n</a>");
    expect(formatXml(parsed, "tab")).toBe("<a>\n\t<b/>\n</a>");
  });

  it("copies mixed content verbatim", () => {
    const input = "<doc><p>Hello <b>bold</b>  world</p></doc>";
    expect(formatXml(ok(input))).toBe(
      "<doc>\n  <p>Hello <b>bold</b>  world</p>\n</doc>",
    );
  });

  it("honours xml:space, including inheritance and reset", () => {
    const input =
      '<a><pre xml:space="preserve">\n  <x/>\n</pre><q><r/></q></a>';
    expect(formatXml(ok(input))).toBe(
      '<a>\n  <pre xml:space="preserve">\n  <x/>\n</pre>\n  <q>\n    <r/>\n  </q>\n</a>',
    );
  });

  it("keeps entity references, CDATA and comments exactly", () => {
    const input =
      "<a><!-- note --><b>&lt;&#169;</b><c><![CDATA[ <x> ]]></c></a>";
    expect(formatXml(ok(input))).toBe(
      "<a>\n  <!-- note -->\n  <b>&lt;&#169;</b>\n  <c><![CDATA[ <x> ]]></c>\n</a>",
    );
  });

  it("is idempotent", () => {
    const once = formatXml(
      ok('<?xml version="1.0"?><!--c--><r><a>1</a><b x="y"><c/></b></r>'),
    );
    expect(formatXml(ok(once))).toBe(once);
  });
});

describe("minifyXml", () => {
  it("removes whitespace between tags only", () => {
    const input = `<?xml version="1.0"?>
<root>
  <a> keep  this </a>
  <!-- note -->
  <p>mixed <b>content</b> stays</p>
</root>`;
    expect(minifyXml(ok(input))).toBe(
      '<?xml version="1.0"?><root><a> keep  this </a><!-- note --><p>mixed <b>content</b> stays</p></root>',
    );
  });

  it("round-trips with formatXml", () => {
    const input = "<r><a>1</a><b><c/></b></r>";
    expect(minifyXml(ok(formatXml(ok(input))))).toBe(input);
  });
});
