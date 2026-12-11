import { describe, expect, it } from "vitest";
import {
  attributeValue,
  formatXml,
  minifyXml,
  parseXml,
  XmlOutputTooLargeError,
  type XmlParseResult,
} from "./xml";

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

describe("effective XML attributes", () => {
  it("accepts long literal namespace URIs without charging them as entity expansion", () => {
    const literal = `urn:${"x".repeat(1_100_000)}`;
    const input = `<a xmlns:p="${literal}"/>`;
    expect(minifyXml(ok(input))).toBe(input);
    const mixed = `<!DOCTYPE a [<!ENTITY suffix "tail">]><a xmlns:p="${literal}&suffix;"/>`;
    expect(minifyXml(ok(mixed))).toBe(mixed);
  });

  it("still bounds the same long text when inserted by an entity", () => {
    const input = `<!DOCTYPE a [<!ENTITY uri "urn:${"x".repeat(1_100_000)}">]><a xmlns:p="&uri;"/>`;
    expect(error(input).message).toMatch(
      /1 million|size limit|entity-expansion/,
    );
  });

  it("resolves nested entities for xml:space while preserving their spelling", () => {
    const input =
      '<!DOCTYPE a [<!ENTITY part "pre&#115;"><!ENTITY s "&part;erve">]><a xml:space="&s;">\n  <b/>\n</a>';
    const parsed = ok(input);
    expect(minifyXml(parsed)).toBe(input);
    expect(formatXml(parsed)).toBe(input.replace("]><a", "]>\n<a"));
  });

  it("normalizes literal whitespace before references and never expands the result twice", () => {
    expect(attributeValue("a\t&#9;&#13;&amp;lt;")).toBe("a \t\r&lt;");
    expect(attributeValue("&constructor;")).toBeNull();
    const input =
      '<!DOCTYPE a [<!ENTITY s "preserve">]><a xml:space="&amp;s;">\n<b/>\n</a>';
    expect(minifyXml(ok(input))).toContain('<a xml:space="&amp;s;"><b/></a>');
  });

  it("compares fully resolved namespace URIs", () => {
    expect(
      error(
        '<!DOCTYPE a [<!ENTITY u "urn:x">]><a xmlns:p="&u;" xmlns:q="urn:x" p:id="1" q:id="2"/>',
      ).message,
    ).toMatch(/Duplicate attribute/);
    ok(
      '<!DOCTYPE a [<!ENTITY u "http://www.w3.org/XML/1998/namespace">]><a xmlns:xml="&u;"/>',
    );
    expect(
      error(
        '<!DOCTYPE a [<!ENTITY u "http://www.w3.org/XML/1998/namespace">]><a xmlns:p="&u;"/>',
      ).message,
    ).toMatch(/reserved for the xml prefix/);
  });

  it("applies defaults to namespaces, but prints only explicit attributes", () => {
    const input =
      '<!DOCTYPE a [<!ATTLIST a xmlns:p CDATA "urn:p">]><a><p:b/></a>';
    const parsed = ok(input);
    expect(minifyXml(parsed)).toBe(input);
    expect(parsed.stats.attributes).toBe(0);
    expect(
      error(
        '<!DOCTYPE a [<!ATTLIST a p:id CDATA "1">]><a xmlns:p="urn:x" xmlns:q="urn:x" q:id="2"/>',
      ).message,
    ).toMatch(/Duplicate attribute/);
  });

  it("honors defaulted and tokenized xml:space and explicit overrides", () => {
    const dtd =
      '<!DOCTYPE a [<!ENTITY s "preserve"><!ATTLIST a xml:space (default|preserve) "  &s;  ">]>';
    const input = `${dtd}<a>\n  <b/>\n</a>`;
    expect(minifyXml(ok(input))).toBe(input);
    expect(minifyXml(ok(`${dtd}<a xml:space="default">\n  <b/>\n</a>`))).toBe(
      `${dtd}<a xml:space="default"><b/></a>`,
    );
    const declared =
      '<!DOCTYPE a [<!ATTLIST a xml:space (default|preserve) #IMPLIED>]><a xml:space="  preserve  ">\n<b/>\n</a>';
    expect(minifyXml(ok(declared))).toBe(declared);
  });

  it("uses the first attribute declaration, including declarations with no default", () => {
    const dtd =
      '<!DOCTYPE a [<!ATTLIST a xml:space CDATA #IMPLIED><!ATTLIST a xml:space CDATA "preserve">]>';
    expect(minifyXml(ok(`${dtd}<a>\n<b/>\n</a>`))).toBe(`${dtd}<a><b/></a>`);
  });

  it("applies defaults within entity replacement content", () => {
    ok(
      '<!DOCTYPE a [<!ENTITY e "<b><p:c/></b>"><!ATTLIST b xmlns:p CDATA "urn:p">]><a>&e;</a>',
    );
  });

  it("does not reuse checks after an unresolved entity is declared", () => {
    expect(
      error(
        '<!DOCTYPE a SYSTEM "x" [<!ENTITY e "&f;"><!ATTLIST a v CDATA "&e;"><!ENTITY f SYSTEM "y">]><a v="&e;"/>',
      ).message,
    ).toMatch(/External entity &f;/);
    const valid =
      '<!DOCTYPE a SYSTEM "x" [<!ENTITY e "&f;"><!ATTLIST a xml:space CDATA "&e;"><!ENTITY f "preserve">]><a>\n<b/>\n</a>';
    expect(minifyXml(ok(valid))).toBe(valid);
  });

  it("keeps unknown xml:space content and distinguishes unknown bindings from missing ones", () => {
    const input =
      '<!DOCTYPE a SYSTEM "x"><a xml:space="&unknown;">\n<b/>\n</a>';
    expect(minifyXml(ok(input))).toBe(input);
    expect(
      error(
        '<!DOCTYPE r SYSTEM "x" [<!ENTITY e "<p:x/>">]><r><a xmlns:p="&unknown;">&e;</a><b>&e;</b></r>',
      ).message,
    ).toMatch(/prefix "p" is not declared/);
  });

  it("bounds semantic expansion without expanding ordinary attribute values", () => {
    const decls = Array.from({ length: 25 }, (_, i) =>
      i === 0 ? '<!ENTITY e0 "x">' : `<!ENTITY e${i} "&e${i - 1};&e${i - 1};">`,
    ).join("");
    expect(
      error(`<!DOCTYPE a [${decls}]><a xml:space="&e24;"/>`).message,
    ).toMatch(/size limit|entity-expansion/);
    ok(`<!DOCTYPE a [${decls}]><a x="&e24;"/>`);
  });
});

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

describe("review findings", () => {
  // 1. Whitespace that is content must survive Format and Minify.
  it("keeps whitespace-only leaf content", () => {
    const parsed = ok("<r><a>   </a></r>");
    expect(formatXml(parsed)).toBe("<r>\n  <a>   </a>\n</r>");
    expect(minifyXml(parsed)).toBe("<r><a>   </a></r>");
  });

  it("keeps an inline space between sibling elements", () => {
    const input = "<p><b>Hello</b> <b>world</b></p>";
    expect(minifyXml(ok(input))).toBe(input);
    expect(formatXml(ok(input))).toBe(input);
  });

  it("still re-indents whitespace that contains a line break", () => {
    expect(minifyXml(ok("<r>\n  <a/>\n  <b/>\n</r>"))).toBe("<r><a/><b/></r>");
  });

  // 2. Namespace well-formedness (Namespaces in XML 1.0, §3 and §6.3).
  it.each([
    [
      '<a xmlns:p="urn:x" xmlns:q="urn:x" p:id="1" q:id="2"/>',
      /Duplicate attribute \{urn:x\}id/,
    ],
    ['<a xmlns:xml="wrong"/>', /xml can only be bound to/],
    [
      '<a xmlns:p="http://www.w3.org/XML/1998/namespace"/>',
      /reserved for the xml prefix/,
    ],
    ['<a xmlns:xmlns="urn:x"/>', /xmlns prefix cannot be declared/],
    ['<a xmlns="http://www.w3.org/2000/xmlns/"/>', /reserved/],
    ['<a xmlns:p="urn:x"><p:b:c/></a>', /not a valid qualified name/],
    ["<a :b='1'/>", /not a valid qualified name/],
    ["<xmlns:a/>", /cannot be used on an element/],
  ])("rejects namespace error %j", (input, message) => {
    expect(error(input).message).toMatch(message);
  });

  it("accepts the predeclared xml binding and same-URI unprefixed attributes", () => {
    ok('<a xmlns:xml="http://www.w3.org/XML/1998/namespace" xml:lang="en"/>');
    ok('<a xmlns:p="urn:x" id="1" p:id="2"/>');
  });

  // 3. The whole XML declaration is checked.
  it.each([
    '<?xml version="1.0" garbage?><a/>',
    '<?xml version="1.0" encoding=no?><a/>',
    '<?xml version="1.0" standalone="maybe"?><a/>',
    '<?xml version="1.0" standalone="yes" encoding="UTF-8"?><a/>',
    '<?xml encoding="UTF-8"?><a/>',
  ])("rejects malformed declaration %j", (input) => {
    expect(error(input).message).toMatch(/XML declaration/);
  });

  it("accepts every declaration form the grammar allows", () => {
    ok('<?xml version="1.0"?><a/>');
    ok("<?xml version='1.1' encoding='iso-8859-1' standalone='no' ?><a/>");
    ok('<?xml version="1.0" standalone="yes"?><a/>');
  });

  // 4. DOCTYPE grammar, with comments tokenised in the internal subset.
  it.each([
    ["<!DOCTYPE><a/>", /DOCTYPE needs the root element name/],
    ["<!DOCTYPE a [garbage]><a/>", /internal subset/],
    ["<!DOCTYPE a SYSTEM><a/>", /SYSTEM needs a quoted/],
    ['<!DOCTYPE a PUBLIC "bad\\pubid" "x.dtd"><a/>', /public identifier/],
    ["<!DOCTYPE a [<!ELEMENT a ANY>] junk><a/>", /Expected ">"/],
  ])("rejects malformed DOCTYPE %j", (input, message) => {
    expect(error(input).message).toMatch(message);
  });

  it("accepts a bracket inside a comment in the internal subset", () => {
    ok('<!DOCTYPE a [<!-- ] --> <!ENTITY e "x">]><a>&e;</a>');
    ok('<!DOCTYPE a [<!ENTITY e "a > ] b"><?pi ]?>]><a>&e;</a>');
    ok('<!DOCTYPE a SYSTEM "a.dtd"><a/>');
    ok(
      '<!DOCTYPE a PUBLIC "-//X//Y//EN" "a.dtd" [<!ATTLIST a x CDATA #IMPLIED>]><a x="1"/>',
    );
  });

  // 5. Deep nesting must not overflow the call stack.
  it("handles 10,000 nested elements without recursion", () => {
    const nest = (depth: number) =>
      `${"<a>".repeat(depth)}${"</a>".repeat(depth)}`;
    const deep = ok(nest(10_000));
    expect(deep.stats.maxDepth).toBe(10_000);
    expect(minifyXml(deep)).toBe(nest(10_000));
    // Indented, this would be ~200 MB: refused with an explanation, not a
    // stack overflow or a frozen tab.
    expect(() => formatXml(deep)).toThrow(XmlOutputTooLargeError);

    expect(formatXml(ok(nest(1_000))).split("\n")).toHaveLength(1_999);
  });

  // 6. xml:space is compared after resolving references.
  it("resolves references in xml:space", () => {
    const input = '<r><a xml:space="pre&#115;erve">  <b/>  </a></r>';
    expect(minifyXml(ok(input))).toBe(input);
  });
});

describe("second review findings", () => {
  // 1. Any amount of whitespace may follow DOCTYPE.
  it("accepts DOCTYPE with several spaces or a newline and indent", () => {
    ok("<!DOCTYPE  a><a/>");
    ok("<!DOCTYPE\n    a\n    SYSTEM\n    'a.dtd'\n><a/>");
  });

  // 2. Prefix and local part are each an NCName.
  it.each([
    '<a xmlns:p="urn:p"><p:1bad/></a>',
    '<a xmlns:p="urn:p" p:1bad="x"/>',
    '<a xmlns:p="urn:p" p:-x="1"/>',
  ])("rejects an invalid local name in %j", (input) => {
    expect(error(input).message).toMatch(/not a valid qualified name/);
  });

  // 3. Declaration bodies follow their grammar.
  it.each([
    [
      "<!DOCTYPE a [<!ENTITY e>]><a>&e;</a>",
      /entity value or an external identifier/,
    ],
    ['<!DOCTYPE a [<!ENTITY e "x" junk>]><a/>', /Expected ">"/],
    ['<!DOCTYPE a [<!ENTITY e "%x;">]><a/>', /Parameter entity references/],
    ['<!DOCTYPE a [<!ENTITY % p SYSTEM "p" NDATA n>]><a/>', /NDATA/],
    ["<!DOCTYPE a [<!ELEMENT a garbage>]><a/>", /content model/],
    ["<!DOCTYPE a [<!ELEMENT a (b|c,d)>]><a/>", /mix "\|" and ","/],
    ["<!DOCTYPE a [<!ELEMENT a (#PCDATA|b)>]><a/>", /must end with "\)\*"/],
    ["<!DOCTYPE a [<!ELEMENT a ()>]><a/>", /Expected an element name/],
    ["<!DOCTYPE a [<!ATTLIST a x>]><a/>", /attribute type/],
    ["<!DOCTYPE a [<!ATTLIST a x CDATA>]><a/>", /default/],
    ['<!DOCTYPE a [<!ATTLIST a x CDATA "<">]><a/>', /cannot contain "<"/],
    ["<!DOCTYPE a [<!ATTLIST a x (a|) #IMPLIED>]><a/>", /name token/],
    ["<!DOCTYPE a [<!NOTATION n>]><a/>", /SYSTEM or PUBLIC/],
    [
      `<!DOCTYPE a [<!ELEMENT a ${"(".repeat(5000)}b${")".repeat(5000)}>]><a/>`,
      /nested too deeply/,
    ],
  ])("rejects malformed declaration %#", (input, message) => {
    expect(error(input).message).toMatch(message);
  });

  it("accepts every declaration form", () => {
    ok(`<!DOCTYPE doc [
  <!ELEMENT doc (head?, (p | list)*, foot+)>
  <!ELEMENT head EMPTY>
  <!ELEMENT p (#PCDATA | em | strong)*>
  <!ELEMENT em (#PCDATA)>
  <!ELEMENT list ANY>
  <!ELEMENT foot ( #PCDATA )>
  <!ENTITY e "Acme &amp; Co">
  <!ATTLIST doc
      id ID #REQUIRED
      refs IDREFS #IMPLIED
      kind (a | b-1 | 2c) "a"
      fmt NOTATION (gif | png) #IMPLIED
      lang CDATA #FIXED 'en'
      note CDATA "x &amp; &#60; &e;">
  <!ENTITY ext SYSTEM "ext.xml">
  <!ENTITY pic SYSTEM "pic.gif" NDATA gif>
  <!ENTITY % pe PUBLIC "-//X//EN" "pe.dtd">
  <!NOTATION gif PUBLIC "-//GIF//EN">
  <!NOTATION png SYSTEM "png">
]><doc id="x"/>`);
  });

  // 4. Exactly one external identifier.
  it("rejects a DOCTYPE with both SYSTEM and PUBLIC", () => {
    expect(
      error('<!DOCTYPE a SYSTEM "one.dtd" PUBLIC "id" "two.dtd"><a/>').message,
    ).toMatch(/Expected ">"/);
  });
});

describe("third review findings: entity handling", () => {
  // 1. Entity availability changes at the parameter reference, not after.
  it("allows entities a referenced parameter entity may declare", () => {
    ok(`<!DOCTYPE a [
  <!ENTITY % p "<!ENTITY e 'x'>">
  %p;
  <!ATTLIST a x CDATA "&e;">
]>
<a/>`);
  });

  it("still requires declarations before a parameter reference", () => {
    expect(
      error(`<!DOCTYPE a [
  <!ATTLIST a x CDATA "&e;">
  <!ENTITY % p "<!ENTITY e 'x'>">
  %p;
]><a/>`).message,
    ).toMatch(/Undefined entity &e;/);
  });

  it("does not relax declarations when standalone is yes", () => {
    expect(
      error(
        '<?xml version="1.0" standalone="yes"?><!DOCTYPE a SYSTEM "a.dtd"><a>&e;</a>',
      ).message,
    ).toMatch(/Undefined entity &e;/);
  });

  // 2. Entity types are kept and their restrictions enforced.
  it.each([
    [
      '<!DOCTYPE a [<!ENTITY e SYSTEM "x">]><a x="&e;"/>',
      /External entity &e; cannot be used in an attribute value/,
    ],
    ['<!DOCTYPE a [<!ENTITY e SYSTEM "x">]><a/>', null],
    [
      '<!DOCTYPE a [<!ENTITY e SYSTEM "x" NDATA n><!NOTATION n SYSTEM "x">]><a>&e;</a>',
      /Unparsed entity &e;/,
    ],
    [
      '<!DOCTYPE a [<!ENTITY e SYSTEM "x" NDATA n><!NOTATION n SYSTEM "x">]><a x="&e;"/>',
      /Unparsed entity &e;/,
    ],
    [
      '<!DOCTYPE a [<!ENTITY e SYSTEM "x"><!ENTITY f "&e;">]><a x="&f;"/>',
      /External entity &e;/,
    ],
    [
      '<!DOCTYPE a [<!ENTITY e SYSTEM "x"><!ATTLIST a x CDATA "&e;">]><a/>',
      /External entity &e;/,
    ],
    ['<!DOCTYPE a [<!ENTITY e "<b/>">]><a x="&e;"/>', /contains "<"/],
    ['<!DOCTYPE a [<!ENTITY e "&#60;">]><a x="&e;"/>', /contains "<"/],
    ['<!DOCTYPE a [<!ENTITY e "&e;">]><a>&e;</a>', /refers to itself/],
    [
      '<!DOCTYPE a [<!ENTITY e "&f;"><!ENTITY f "&e;">]><a x="&e;"/>',
      /refers to itself/,
    ],
    [
      '<!DOCTYPE a [<!ENTITY e "<b>">]><a>&e;</a>',
      /In entity &e;: <b> is never closed/,
    ],
    ['<!DOCTYPE a [<!ENTITY e "a & b">]><a/>', /A bare "&"/],
    [
      '<!DOCTYPE a [<!ENTITY e "&#38;nope;">]><a>&e;</a>',
      /In entity &e;: Undefined entity &nope;/,
    ],
  ])("enforces entity rules in %j", (input, message) => {
    if (message === null) ok(input);
    else expect(error(input).message).toMatch(message);
  });

  it("accepts well-formed internal entities in content and attributes", () => {
    ok(`<!DOCTYPE a [
  <!ENTITY name "Ada">
  <!ENTITY greet "Hello, &name; <b>&#38;amp;</b>">
  <!ENTITY lt2 "&#38;#60;">
  <!ENTITY ext SYSTEM "x.xml">
]>
<a title="&name; &lt2;">&greet; &ext;</a>`);
  });

  it("checks each entity once, so nested expansion stays linear", () => {
    const levels = 30;
    const decls = Array.from({ length: levels }, (_, i) =>
      i === 0
        ? '<!ENTITY e0 "lol">'
        : `<!ENTITY e${i} "${`&e${i - 1};`.repeat(10)}">`,
    ).join("");
    const started = performance.now();
    ok(`<!DOCTYPE a [${decls}]><a x="&e${levels - 1};">&e${levels - 1};</a>`);
    expect(performance.now() - started).toBeLessThan(1_000);
  });
});

describe("fourth review findings", () => {
  // 1. Deep entity chains end in a handled error, not a stack overflow.
  it("reports a 4,000-deep entity chain as an error", () => {
    const depth = 4_000;
    const decls = Array.from({ length: depth }, (_, i) =>
      i === 0 ? '<!ENTITY e0 "x">' : `<!ENTITY e${i} "&e${i - 1};">`,
    ).join("");
    const content = error(`<!DOCTYPE a [${decls}]><a>&e${depth - 1};</a>`);
    expect(content.message).toMatch(/nested more than 256 levels/);
    expect(content.message.length).toBeLessThan(200);
    const attribute = error(`<!DOCTYPE a [${decls}]><a x="&e${depth - 1};"/>`);
    expect(attribute.message).toMatch(/nested more than 256 levels/);
  });

  it("accepts a chain within the limit", () => {
    const decls = Array.from({ length: 200 }, (_, i) =>
      i === 0 ? '<!ENTITY e0 "x">' : `<!ENTITY e${i} "&e${i - 1};">`,
    ).join("");
    ok(`<!DOCTYPE a [${decls}]><a x="&e199;">&e199;</a>`);
  });

  // 2. Namespace-dependent checks run for each distinct scope.
  it("checks an entity's prefixes in every scope it is used in", () => {
    expect(
      error(`<!DOCTYPE r [<!ENTITY e "<p:x/>">]>
<r>
  <a xmlns:p="urn:p">&e;</a>
  <b>&e;</b>
</r>`),
    ).toMatchObject({ message: /prefix "p" is not declared/, line: 4 });
  });

  it("re-checks expanded attribute names under new bindings", () => {
    expect(
      error(`<!DOCTYPE r [<!ENTITY e "<x p:a='1' q:a='2'/>">]>
<r>
  <a xmlns:p="urn:1" xmlns:q="urn:2">&e;</a>
  <b xmlns:p="urn:same" xmlns:q="urn:same">&e;</b>
</r>`).message,
    ).toMatch(/Duplicate attribute \{urn:same\}a/);
  });

  it("tracks prefixes through nested entities and local declarations", () => {
    ok(`<!DOCTYPE r [
  <!ENTITY self "<p:x xmlns:p='urn:p'/>">
  <!ENTITY inner "<p:y/>">
  <!ENTITY wrap "<w xmlns:p='urn:p'>&inner;</w>">
]>
<r>&self;&wrap;</r>`);
    expect(
      error(`<!DOCTYPE r [
  <!ENTITY inner "<p:y/>">
  <!ENTITY outer "<w>&inner;</w>">
]>
<r><a xmlns:p="urn:p">&outer;</a><b>&outer;</b></r>`).message,
    ).toMatch(/prefix "p" is not declared/);
  });

  it("bounds re-checking across many scopes", () => {
    const entity = "<p:x/>".repeat(60_000);
    const scopes = Array.from(
      { length: 20_000 },
      (_, i) => `<a xmlns:p="urn:${i}">&e;</a>`,
    ).join("");
    const started = performance.now();
    const result = parseXml(
      `<!DOCTYPE r [<!ENTITY e "${entity}">]><r>${scopes}</r>`,
    );
    // Takes ~2s locally but over 5s on a busy CI runner. Without the
    // MAX_ENTITY_CHECK_CHARS budget it runs past a minute, so 15s still
    // catches a lost bound without flaking on slow hardware.
    expect(performance.now() - started).toBeLessThan(15_000);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.message).toMatch(/entity-expansion/);
    // Vitest's default 5s timeout also fails a synchronous test that runs long.
  }, 20_000);
});
