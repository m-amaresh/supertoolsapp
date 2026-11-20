/**
 * A well-formedness checker and formatter for XML 1.0.
 *
 * This is deliberately not built on DOMParser: unit tests run in Node, which
 * has none, and each browser reports parse errors in its own format (Chrome
 * renders a <parsererror> page, Firefox a different one, Safari another), so
 * line/column reporting would differ by engine. Re-serialising through the DOM
 * would also rewrite entity references, quote styles and the DOCTYPE.
 *
 * Every node keeps its source span, so anything the formatter must not
 * reflow — mixed content, xml:space="preserve" — is copied byte for byte.
 *
 * Out of scope: DTD validation, and expanding entities declared in a DTD.
 */

export interface XmlError {
  message: string;
  line: number;
  column: number;
}

interface Span {
  start: number;
  end: number;
}

export interface XmlAttribute {
  name: string;
  /** The value as written, without quotes and without entity expansion. */
  raw: string;
  quote: '"' | "'";
}

export type XmlNode =
  | (Span & {
      type: "element";
      name: string;
      attributes: XmlAttribute[];
      children: XmlNode[];
      selfClosing: boolean;
      /** Between the end of the start tag and the start of the end tag. */
      content: Span;
    })
  | (Span & { type: "text" })
  | (Span & { type: "cdata" })
  | (Span & { type: "comment" })
  | (Span & { type: "pi" })
  | (Span & { type: "doctype" })
  | (Span & { type: "declaration" });

export interface XmlStats {
  elements: number;
  attributes: number;
  maxDepth: number;
}

export type XmlParseResult =
  | { ok: true; source: string; nodes: XmlNode[]; stats: XmlStats }
  | { ok: false; error: XmlError };

// ── Character classes (XML 1.0 Fifth Edition §2.2, §2.3) ────────────────────

const NAME_START =
  ":A-Z_a-z\\u00C0-\\u00D6\\u00D8-\\u00F6\\u00F8-\\u02FF\\u0370-\\u037D\\u037F-\\u1FFF\\u200C-\\u200D\\u2070-\\u218F\\u2C00-\\u2FEF\\u3001-\\uD7FF\\uF900-\\uFDCF\\uFDF0-\\uFFFD\\u{10000}-\\u{EFFFF}";
const NAME_REST = `${NAME_START}\\-.0-9\\u00B7\\u0300-\\u036F\\u203F-\\u2040`;
const NAME_AT = new RegExp(`[${NAME_START}][${NAME_REST}]*`, "uy");
const NAME_FULL = new RegExp(`^[${NAME_START}][${NAME_REST}]*$`, "u");
// Built from a string so the escapes stay visible: the range includes U+E000,
// an invisible private-use character, and Biome's literal fix embeds it raw.
// biome-ignore lint/complexity/useRegexLiterals: keeps \u escapes readable
const ILLEGAL_CHAR = new RegExp(
  `[^\\t\\n\\r\\u0020-\\uD7FF\\uE000-\\uFFFD\\u{10000}-\\u{10FFFF}]`,
  "u",
);
const WHITESPACE = /[ \t\r\n]/;
const PREDEFINED_ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
};
/** Characters a public identifier may contain (XML 1.0 §2.3, PubidChar). */
const PUBID = /^[ \na-zA-Z0-9\-'()+,./:=?;!*#@$_%]*$/;

const XML_NAMESPACE = "http://www.w3.org/XML/1998/namespace";
const XMLNS_NAMESPACE = "http://www.w3.org/2000/xmlns/";

/** Formatted output larger than this is refused rather than built. */
export const MAX_XML_OUTPUT_CHARS = 10_000_000;

/** Thrown when serializing would produce more than MAX_XML_OUTPUT_CHARS. */
export class XmlOutputTooLargeError extends Error {}

/**
 * An attribute value as an application sees it (XML 1.0 §3.3.3): literal
 * whitespace becomes spaces, and character and predefined entity references
 * are resolved. Other entities are left as written; they need the DTD.
 */
export function attributeValue(raw: string): string {
  return raw
    .replace(/[\t\n]/g, " ")
    .replace(/&(#x[0-9a-fA-F]+|#[0-9]+|[^;&]+);/g, (whole, ref: string) => {
      if (ref.startsWith("#x"))
        return String.fromCodePoint(Number.parseInt(ref.slice(2), 16));
      if (ref.startsWith("#"))
        return String.fromCodePoint(Number.parseInt(ref.slice(1), 10));
      return PREDEFINED_ENTITIES[ref] ?? whole;
    });
}

function isLegalCodePoint(cp: number): boolean {
  return (
    cp === 0x9 ||
    cp === 0xa ||
    cp === 0xd ||
    (cp >= 0x20 && cp <= 0xd7ff) ||
    (cp >= 0xe000 && cp <= 0xfffd) ||
    (cp >= 0x10000 && cp <= 0x10ffff)
  );
}

class XmlSyntaxError extends Error {
  constructor(
    message: string,
    readonly offset: number,
  ) {
    super(message);
  }
}

export function positionOf(
  source: string,
  offset: number,
): { line: number; column: number } {
  let line = 1;
  let lineStart = 0;
  for (let i = 0; i < offset && i < source.length; i++) {
    if (source.charCodeAt(i) === 10) {
      line++;
      lineStart = i + 1;
    }
  }
  // Columns count code points, so an emoji is one column, not two.
  return { line, column: [...source.slice(lineStart, offset)].length + 1 };
}

// ── Parser ─────────────────────────────────────────────────────────────────

interface OpenElement {
  node: Extract<XmlNode, { type: "element" }>;
  /** Prefix → namespace URI in scope, including this element's own. */
  namespaces: Map<string, string>;
}

class Parser {
  private pos = 0;
  private readonly stack: OpenElement[] = [];
  private readonly topLevel: XmlNode[] = [];
  private rootSeen = false;
  private rootClosed = false;
  private doctypeSeen = false;
  /** Entities a DTD may define. Unknown ones are errors only without a DTD. */
  private declaredEntities = new Set<string>();
  private dtdMayDefineEntities = false;
  private sawParameterReference = false;
  private readonly stats: XmlStats = {
    elements: 0,
    attributes: 0,
    maxDepth: 0,
  };

  constructor(private readonly src: string) {}

  parse(): { nodes: XmlNode[]; stats: XmlStats } {
    const illegal = ILLEGAL_CHAR.exec(this.src);
    if (illegal) {
      const cp = illegal[0].codePointAt(0) ?? 0;
      throw new XmlSyntaxError(
        `Character U+${cp.toString(16).toUpperCase().padStart(4, "0")} is not allowed in XML`,
        illegal.index,
      );
    }

    if (this.src.startsWith("<?xml") && this.isDeclarationAt(0)) {
      this.parseDeclaration();
    }

    while (this.pos < this.src.length) {
      if (this.src.startsWith("<!--", this.pos)) this.parseComment();
      else if (this.src.startsWith("<![CDATA[", this.pos)) this.parseCdata();
      else if (this.src.startsWith("<!DOCTYPE", this.pos)) this.parseDoctype();
      else if (this.src.startsWith("<?", this.pos)) this.parsePi();
      else if (this.src.startsWith("</", this.pos)) this.parseEndTag();
      else if (this.src[this.pos] === "<") this.parseStartTag();
      else this.parseText();
    }

    const unclosed = this.stack.at(-1);
    if (unclosed) {
      throw new XmlSyntaxError(
        `<${unclosed.node.name}> is never closed`,
        unclosed.node.start,
      );
    }
    if (!this.rootSeen) {
      throw new XmlSyntaxError("The document has no root element", this.pos);
    }
    return { nodes: this.topLevel, stats: this.stats };
  }

  private add(node: XmlNode) {
    const parent = this.stack.at(-1);
    if (parent) parent.node.children.push(node);
    else this.topLevel.push(node);
  }

  private isDeclarationAt(offset: number): boolean {
    const after = this.src[offset + 5];
    return after === "?" || (after !== undefined && WHITESPACE.test(after));
  }

  private indexOrThrow(token: string, from: number, what: string): number {
    const index = this.src.indexOf(token, from);
    if (index === -1) {
      throw new XmlSyntaxError(`${what} is never closed`, this.pos);
    }
    return index;
  }

  private readName(what: string): string {
    NAME_AT.lastIndex = this.pos;
    const match = NAME_AT.exec(this.src);
    if (!match) {
      const found = this.src[this.pos];
      throw new XmlSyntaxError(
        found === undefined
          ? `Expected ${what}, but the document ends`
          : `Expected ${what}, found "${found}"`,
        this.pos,
      );
    }
    this.pos += match[0].length;
    return match[0];
  }

  private skipWhitespace(): boolean {
    const start = this.pos;
    while (this.pos < this.src.length && WHITESPACE.test(this.src[this.pos])) {
      this.pos++;
    }
    return this.pos > start;
  }

  private parseDeclaration() {
    const start = this.pos;
    const end = this.indexOrThrow("?>", start, "The XML declaration");
    const body = this.src.slice(start + 5, end);
    if (!/^[ \t\n]+version[ \t\n]*=[ \t\n]*(["'])1\.[0-9]+\1/.test(body)) {
      throw new XmlSyntaxError(
        'The XML declaration must start with version="1.x"',
        start,
      );
    }
    // XMLDecl: version, then optionally encoding, then optionally standalone,
    // in that order, each value quoted, and nothing else.
    const grammar =
      /^[ \t\n]+version[ \t\n]*=[ \t\n]*(["'])1\.[0-9]+\1(?:[ \t\n]+encoding[ \t\n]*=[ \t\n]*(["'])[A-Za-z][A-Za-z0-9._-]*\2)?(?:[ \t\n]+standalone[ \t\n]*=[ \t\n]*(["'])(?:yes|no)\3)?[ \t\n]*$/;
    if (!grammar.test(body)) {
      throw new XmlSyntaxError(
        'Malformed XML declaration: after version, only encoding="..." and then standalone="yes" or "no" are allowed, each in quotes',
        start,
      );
    }
    this.pos = end + 2;
    this.add({ type: "declaration", start, end: this.pos });
  }

  private parseComment(record = true) {
    const start = this.pos;
    const end = this.indexOrThrow("-->", start + 4, "A comment");
    const body = this.src.slice(start + 4, end);
    const doubleDash = body.indexOf("--");
    if (doubleDash !== -1 || body.endsWith("-")) {
      throw new XmlSyntaxError(
        'Comments cannot contain "--"',
        start + 4 + (doubleDash === -1 ? body.length - 1 : doubleDash),
      );
    }
    this.pos = end + 3;
    if (record) this.add({ type: "comment", start, end: this.pos });
  }

  private parseCdata() {
    const start = this.pos;
    if (this.stack.length === 0) {
      throw new XmlSyntaxError(
        "CDATA sections are only allowed inside the root element",
        start,
      );
    }
    const end = this.indexOrThrow("]]>", start + 9, "A CDATA section");
    this.pos = end + 3;
    this.add({ type: "cdata", start, end: this.pos });
  }

  private parsePi(record = true) {
    const start = this.pos;
    this.pos += 2;
    const target = this.readName("a processing instruction target");
    if (target.toLowerCase() === "xml") {
      throw new XmlSyntaxError(
        "The XML declaration is only allowed at the very start of the document",
        start,
      );
    }
    const end = this.indexOrThrow("?>", this.pos, "A processing instruction");
    if (end > this.pos && !WHITESPACE.test(this.src[this.pos])) {
      throw new XmlSyntaxError(
        "Expected whitespace after the processing instruction target",
        this.pos,
      );
    }
    this.pos = end + 2;
    if (record) this.add({ type: "pi", start, end: this.pos });
  }

  private parseDoctype() {
    const start = this.pos;
    if (this.doctypeSeen || this.rootSeen) {
      throw new XmlSyntaxError(
        "A DOCTYPE is only allowed once, before the root element",
        start,
      );
    }
    this.doctypeSeen = true;
    this.pos = start + 9;

    NAME_AT.lastIndex = this.pos + 1;
    if (!this.skipWhitespace() || !NAME_AT.test(this.src)) {
      throw new XmlSyntaxError(
        "The DOCTYPE needs the root element name, like <!DOCTYPE note>",
        this.pos,
      );
    }
    NAME_AT.lastIndex = this.pos;
    this.readName("the root element name");

    let external = false;
    const spaced = this.skipWhitespace();
    for (const keyword of ["SYSTEM", "PUBLIC"] as const) {
      if (!spaced || !this.src.startsWith(keyword, this.pos)) continue;
      this.pos += keyword.length;
      external = true;
      if (keyword === "PUBLIC") {
        const literalAt = this.pos;
        const pubid = this.readLiteral(
          "PUBLIC needs a quoted public identifier",
        );
        if (!PUBID.test(pubid)) {
          throw new XmlSyntaxError(
            "The public identifier contains a character that is not allowed",
            literalAt,
          );
        }
        this.readLiteral(
          "PUBLIC needs a quoted system identifier after the public identifier",
        );
      } else {
        this.readLiteral("SYSTEM needs a quoted system identifier");
      }
      this.skipWhitespace();
    }

    if (this.src[this.pos] === "[") {
      this.pos++;
      this.parseInternalSubset(start);
      this.skipWhitespace();
    }
    if (this.src[this.pos] !== ">") {
      throw new XmlSyntaxError('Expected ">" to close the DOCTYPE', this.pos);
    }
    this.pos++;

    // An external subset or parameter entity references can define entities
    // this parser never sees, so unknown references stop being errors.
    this.dtdMayDefineEntities = external || this.sawParameterReference;
    this.add({ type: "doctype", start, end: this.pos });
  }

  /** Whitespace then a quoted literal; returns the text between the quotes. */
  private readLiteral(message: string): string {
    if (!this.skipWhitespace()) throw new XmlSyntaxError(message, this.pos);
    const quote = this.src[this.pos];
    if (quote !== '"' && quote !== "'") {
      throw new XmlSyntaxError(message, this.pos);
    }
    const end = this.src.indexOf(quote, this.pos + 1);
    if (end === -1) {
      throw new XmlSyntaxError("A quoted literal is never closed", this.pos);
    }
    const value = this.src.slice(this.pos + 1, end);
    this.pos = end + 1;
    return value;
  }

  /**
   * The internal subset as tokens: declarations, comments, processing
   * instructions and parameter entity references. Declarations are checked
   * for their keyword and name; content models are not validated.
   */
  private parseInternalSubset(doctypeStart: number) {
    for (;;) {
      this.skipWhitespace();
      const at = this.pos;
      if (at >= this.src.length) {
        throw new XmlSyntaxError(
          "The DOCTYPE internal subset is never closed",
          doctypeStart,
        );
      }
      if (this.src[at] === "]") {
        this.pos++;
        return;
      }
      if (this.src.startsWith("<!--", at)) {
        this.parseComment(false);
      } else if (this.src.startsWith("<?", at)) {
        this.parsePi(false);
      } else if (this.src[at] === "%") {
        this.pos++;
        this.readName("a parameter entity name");
        if (this.src[this.pos] !== ";") {
          throw new XmlSyntaxError(
            'Expected ";" after the parameter entity reference',
            this.pos,
          );
        }
        this.pos++;
        this.sawParameterReference = true;
      } else {
        const keyword = (
          ["ELEMENT", "ATTLIST", "ENTITY", "NOTATION"] as const
        ).find((k) => this.src.startsWith(`<!${k}`, at));
        if (!keyword) {
          throw new XmlSyntaxError(
            "Unexpected content in the DOCTYPE internal subset: expected a declaration, comment, processing instruction or parameter entity reference",
            at,
          );
        }
        this.parseMarkupDeclaration(keyword);
      }
    }
  }

  private parseMarkupDeclaration(keyword: string) {
    const start = this.pos;
    this.pos += 2 + keyword.length;
    if (!this.skipWhitespace()) {
      throw new XmlSyntaxError(
        `Expected whitespace after <!${keyword}`,
        this.pos,
      );
    }
    if (keyword === "ENTITY") {
      const parameter = this.src[this.pos] === "%";
      if (parameter) {
        this.pos++;
        if (!this.skipWhitespace()) {
          throw new XmlSyntaxError(
            'Expected whitespace after "%" in a parameter entity declaration',
            this.pos,
          );
        }
      }
      const name = this.readName("an entity name");
      if (!parameter) this.declaredEntities.add(name);
    } else {
      this.readName(`a name after <!${keyword}`);
    }

    // The rest runs to ">", which may appear inside quoted literals.
    let quote: string | null = null;
    for (; this.pos < this.src.length; this.pos++) {
      const ch = this.src[this.pos];
      if (quote) {
        if (ch === quote) quote = null;
      } else if (ch === '"' || ch === "'") {
        quote = ch;
      } else if (ch === ">") {
        this.pos++;
        return;
      }
    }
    throw new XmlSyntaxError(
      `The <!${keyword} declaration is never closed`,
      start,
    );
  }

  /** Check the entity and character references in text or a value. */
  private checkReferences(from: number, to: number, inAttribute: boolean) {
    for (let i = from; i < to; i++) {
      const ch = this.src[i];
      if (ch === "<" && inAttribute) {
        throw new XmlSyntaxError(
          'Attribute values cannot contain "<"; write &lt;',
          i,
        );
      }
      if (ch !== "&") continue;

      const semi = this.src.indexOf(";", i);
      const ref = semi === -1 || semi > to ? "" : this.src.slice(i + 1, semi);
      const numeric = /^#(?:([0-9]+)|x([0-9a-fA-F]+))$/.exec(ref);
      if (numeric) {
        const cp = numeric[1]
          ? Number.parseInt(numeric[1], 10)
          : Number.parseInt(numeric[2], 16);
        if (!isLegalCodePoint(cp)) {
          throw new XmlSyntaxError(
            `&${ref}; refers to a character that is not allowed in XML`,
            i,
          );
        }
      } else if (ref && NAME_FULL.test(ref)) {
        if (
          !Object.hasOwn(PREDEFINED_ENTITIES, ref) &&
          !this.declaredEntities.has(ref) &&
          !this.dtdMayDefineEntities
        ) {
          throw new XmlSyntaxError(`Undefined entity &${ref};`, i);
        }
      } else {
        throw new XmlSyntaxError('A bare "&" must be written as &amp;', i);
      }
      i = semi;
    }
  }

  private parseText() {
    const start = this.pos;
    const next = this.src.indexOf("<", start);
    const end = next === -1 ? this.src.length : next;
    this.pos = end;

    if (this.stack.length === 0) {
      const stray = this.src.slice(start, end).search(/[^ \t\r\n]/);
      if (stray !== -1) {
        throw new XmlSyntaxError(
          this.rootSeen
            ? "Text is not allowed after the root element"
            : "Text is not allowed before the root element",
          start + stray,
        );
      }
      return; // Whitespace between top-level nodes carries no meaning.
    }

    const cdataEnd = this.src.slice(start, end).indexOf("]]>");
    if (cdataEnd !== -1) {
      throw new XmlSyntaxError(
        'Text cannot contain "]]>"; write ]]&gt;',
        start + cdataEnd,
      );
    }
    this.checkReferences(start, end, false);
    this.add({ type: "text", start, end });
  }

  private parseStartTag() {
    const start = this.pos;
    if (this.rootClosed) {
      this.pos++;
      const name = this.readName("an element name");
      throw new XmlSyntaxError(
        `Only one root element is allowed; found <${name}> after it closed`,
        start,
      );
    }
    this.pos++;
    const name = this.readName("an element name");
    const attributes: XmlAttribute[] = [];
    const attributeOffsets: number[] = [];

    for (;;) {
      const hadSpace = this.skipWhitespace();
      const ch = this.src[this.pos];
      if (ch === undefined) {
        throw new XmlSyntaxError(`The tag <${name}> is never closed`, start);
      }
      if (ch === ">" || this.src.startsWith("/>", this.pos)) break;
      if (!hadSpace) {
        throw new XmlSyntaxError(
          "Expected whitespace before the next attribute",
          this.pos,
        );
      }

      const attrStart = this.pos;
      const attrName = this.readName("an attribute name");
      this.skipWhitespace();
      if (this.src[this.pos] !== "=") {
        throw new XmlSyntaxError(
          `Attribute ${attrName} needs a value, like ${attrName}="..."`,
          attrStart,
        );
      }
      this.pos++;
      this.skipWhitespace();
      const quote = this.src[this.pos];
      if (quote !== '"' && quote !== "'") {
        throw new XmlSyntaxError(
          `The value of ${attrName} must be in quotes`,
          this.pos,
        );
      }
      const valueStart = this.pos + 1;
      const valueEnd = this.src.indexOf(quote, valueStart);
      if (valueEnd === -1) {
        throw new XmlSyntaxError(
          `The value of ${attrName} is never closed`,
          this.pos,
        );
      }
      this.checkReferences(valueStart, valueEnd, true);
      if (attributes.some((a) => a.name === attrName)) {
        throw new XmlSyntaxError(`Duplicate attribute ${attrName}`, attrStart);
      }
      attributes.push({
        name: attrName,
        raw: this.src.slice(valueStart, valueEnd),
        quote,
      });
      attributeOffsets.push(attrStart);
      this.pos = valueEnd + 1;
    }

    const selfClosing = this.src[this.pos] === "/";
    this.pos += selfClosing ? 2 : 1;

    const namespaces = new Map(
      this.stack.at(-1)?.namespaces ?? [["xml", XML_NAMESPACE]],
    );
    this.checkQName(name, start + 1);
    if (name.startsWith("xmlns:")) {
      throw new XmlSyntaxError(
        "The xmlns prefix cannot be used on an element",
        start + 1,
      );
    }

    attributes.forEach((attr, i) => {
      const offset = attributeOffsets[i];
      this.checkQName(attr.name, offset);
      const uri = attributeValue(attr.raw);
      if (attr.name === "xmlns") {
        if (uri === XML_NAMESPACE || uri === XMLNS_NAMESPACE) {
          throw new XmlSyntaxError(
            `${uri} is reserved and cannot be the default namespace`,
            offset,
          );
        }
        namespaces.set("", uri);
        return;
      }
      if (!attr.name.startsWith("xmlns:")) return;
      const prefix = attr.name.slice(6);
      if (prefix === "xmlns") {
        throw new XmlSyntaxError("The xmlns prefix cannot be declared", offset);
      }
      if (prefix === "xml" && uri !== XML_NAMESPACE) {
        throw new XmlSyntaxError(
          `The prefix xml can only be bound to ${XML_NAMESPACE}`,
          offset,
        );
      }
      if (prefix !== "xml" && uri === XML_NAMESPACE) {
        throw new XmlSyntaxError(
          `${XML_NAMESPACE} is reserved for the xml prefix`,
          offset,
        );
      }
      if (uri === XMLNS_NAMESPACE) {
        throw new XmlSyntaxError(
          `${XMLNS_NAMESPACE} is reserved and cannot be bound to a prefix`,
          offset,
        );
      }
      if (uri === "") {
        throw new XmlSyntaxError(
          `The namespace prefix ${prefix} cannot be bound to an empty URI`,
          offset,
        );
      }
      namespaces.set(prefix, uri);
    });

    const resolve = (qname: string, offset: number): string | null => {
      const colon = qname.indexOf(":");
      if (colon === -1) return null;
      const prefix = qname.slice(0, colon);
      const uri = namespaces.get(prefix);
      if (uri === undefined) {
        throw new XmlSyntaxError(
          `The namespace prefix "${prefix}" is not declared`,
          offset,
        );
      }
      return uri;
    };
    resolve(name, start + 1);

    // §6.3: no two attributes may have the same expanded name, which two
    // different prefixes bound to one URI would otherwise allow.
    const expanded = new Map<string, string>();
    attributes.forEach((attr, i) => {
      if (attr.name === "xmlns" || attr.name.startsWith("xmlns:")) return;
      const uri = resolve(attr.name, attributeOffsets[i]);
      const key =
        uri === null
          ? attr.name
          : `{${uri}}${attr.name.slice(attr.name.indexOf(":") + 1)}`;
      const previous = expanded.get(key);
      if (previous !== undefined) {
        throw new XmlSyntaxError(
          `Duplicate attribute ${key}: ${previous} and ${attr.name} resolve to the same name`,
          attributeOffsets[i],
        );
      }
      expanded.set(key, attr.name);
    });

    const node: Extract<XmlNode, { type: "element" }> = {
      type: "element",
      name,
      attributes,
      children: [],
      selfClosing,
      start,
      end: this.pos,
      content: { start: this.pos, end: this.pos },
    };
    this.add(node);
    this.rootSeen = true;
    this.stats.elements++;
    this.stats.attributes += attributes.length;
    this.stats.maxDepth = Math.max(this.stats.maxDepth, this.stack.length + 1);

    if (selfClosing) {
      if (this.stack.length === 0) this.rootClosed = true;
    } else {
      this.stack.push({ node, namespaces });
    }
  }

  /** Namespaces in XML §3: a name has at most one colon, inside it. */
  private checkQName(qname: string, offset: number) {
    const colon = qname.indexOf(":");
    if (colon === -1) return;
    if (
      colon === 0 ||
      colon === qname.length - 1 ||
      qname.includes(":", colon + 1)
    ) {
      throw new XmlSyntaxError(
        `"${qname}" is not a valid qualified name: Namespaces in XML allows at most one colon, between a prefix and a local name`,
        offset,
      );
    }
  }

  private parseEndTag() {
    const start = this.pos;
    this.pos += 2;
    const name = this.readName("an element name");
    this.skipWhitespace();
    if (this.src[this.pos] !== ">") {
      throw new XmlSyntaxError(`Expected ">" to close </${name}>`, this.pos);
    }
    this.pos++;

    const open = this.stack.pop();
    if (!open) {
      throw new XmlSyntaxError(
        `Unexpected closing tag </${name}> with no matching opening tag`,
        start,
      );
    }
    if (open.node.name !== name) {
      const at = positionOf(this.src, open.node.start);
      throw new XmlSyntaxError(
        `Expected </${open.node.name}> (opened at line ${at.line}, column ${at.column}), found </${name}>`,
        start,
      );
    }
    open.node.content = { start: open.node.content.start, end: start };
    open.node.end = this.pos;
    if (this.stack.length === 0) this.rootClosed = true;
  }
}

/**
 * Parse and check an XML document. Line endings are normalised to "\n" first,
 * as XML 1.0 §2.11 requires of every processor, and a leading BOM is dropped.
 */
export function parseXml(input: string): XmlParseResult {
  const source = (
    input.charCodeAt(0) === 0xfeff ? input.slice(1) : input
  ).replace(/\r\n?/g, "\n");
  try {
    const { nodes, stats } = new Parser(source).parse();
    return { ok: true, source, nodes, stats };
  } catch (e) {
    if (e instanceof XmlSyntaxError) {
      return {
        ok: false,
        error: { message: e.message, ...positionOf(source, e.offset) },
      };
    }
    throw e;
  }
}

// ── Formatting ─────────────────────────────────────────────────────────────

export type XmlIndent = "2" | "4" | "tab";

type Element = Extract<XmlNode, { type: "element" }>;

/**
 * Whitespace-only text containing a line break is treated as indentation
 * that formatting may replace. Whitespace without one, like the space in
 * <b>Hello</b> <b>world</b>, may be content, so it is kept.
 */
function isIndentation(node: XmlNode, source: string): boolean {
  if (node.type !== "text") return false;
  const text = source.slice(node.start, node.end);
  return text.includes("\n") && !/[^ \t\n]/.test(text);
}

function startTag(node: Element): string {
  const attrs = node.attributes
    .map((a) => ` ${a.name}=${a.quote}${a.raw}${a.quote}`)
    .join("");
  return `<${node.name}${attrs}${node.selfClosing ? "/>" : ">"}`;
}

function preservesSpace(node: Element, inherited: boolean): boolean {
  const attr = node.attributes.find((a) => a.name === "xml:space");
  const value = attr ? attributeValue(attr.raw) : null;
  if (value === "preserve") return true;
  if (value === "default") return false;
  return inherited;
}

const isMarkup = (node: XmlNode) =>
  node.type === "element" || node.type === "comment" || node.type === "pi";

/**
 * Whether an element's content must be copied as written: everything under
 * xml:space="preserve", content with no child markup at all (text, CDATA or
 * whitespace that may be meaningful), and mixed content, where re-indenting
 * would change the text.
 */
function isVerbatim(node: Element, source: string, preserve: boolean) {
  if (preserve || !node.children.some(isMarkup)) return true;
  return node.children.some(
    (c) =>
      (c.type === "text" && !isIndentation(c, source)) || c.type === "cdata",
  );
}

type Task =
  | { node: XmlNode; depth: number; preserve: boolean }
  | { close: string; depth: number };

// Iterative, not recursive: a 70 KB document can nest 10,000 deep, which is
// far past the browser's call stack.
function serialize(
  nodes: XmlNode[],
  source: string,
  options: { indent: string; newline: string },
): string {
  const out: string[] = [];
  const { indent, newline } = options;
  let length = 0;
  const emit = (depth: number, text: string) => {
    const line = indent.repeat(depth) + text;
    length += line.length + newline.length;
    if (length > MAX_XML_OUTPUT_CHARS) {
      throw new XmlOutputTooLargeError(
        `The output would be over ${(MAX_XML_OUTPUT_CHARS / 1_000_000).toLocaleString()} million characters, usually because of very deep nesting. Try Minify, or a smaller indent.`,
      );
    }
    out.push(line, newline);
  };

  const tasks: Task[] = nodes
    .map((node) => ({ node, depth: 0, preserve: false }))
    .reverse();
  for (let task = tasks.pop(); task; task = tasks.pop()) {
    if ("close" in task) {
      emit(task.depth, task.close);
      continue;
    }
    const { node, depth, preserve } = task;
    if (node.type !== "element") {
      if (!isIndentation(node, source)) {
        emit(depth, source.slice(node.start, node.end));
      }
      continue;
    }

    const open = startTag(node);
    if (node.selfClosing) {
      emit(depth, open);
      continue;
    }
    const close = `</${node.name}>`;
    const keep = preservesSpace(node, preserve);
    if (isVerbatim(node, source, keep)) {
      emit(
        depth,
        open + source.slice(node.content.start, node.content.end) + close,
      );
      continue;
    }

    emit(depth, open);
    tasks.push({ close, depth });
    const children = node.children.filter((c) => !isIndentation(c, source));
    for (let i = children.length - 1; i >= 0; i--) {
      tasks.push({ node: children[i], depth: depth + 1, preserve: keep });
    }
  }

  if (newline) out.pop(); // No trailing newline after the last node.
  return out.join("");
}

/**
 * Pretty-print a parsed document. Throws XmlOutputTooLargeError when the
 * result would exceed MAX_XML_OUTPUT_CHARS.
 */
export function formatXml(
  parsed: Extract<XmlParseResult, { ok: true }>,
  indent: XmlIndent = "2",
): string {
  const unit = indent === "tab" ? "\t" : " ".repeat(Number(indent));
  return serialize(parsed.nodes, parsed.source, {
    indent: unit,
    newline: "\n",
  });
}

/** Drop indentation between tags. Text, comments and preserved blocks stay. */
export function minifyXml(parsed: Extract<XmlParseResult, { ok: true }>) {
  return serialize(parsed.nodes, parsed.source, { indent: "", newline: "" });
}
