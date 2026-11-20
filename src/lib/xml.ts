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
const PREDEFINED_ENTITIES = new Set(["amp", "lt", "gt", "quot", "apos"]);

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
  /** Namespace prefixes in scope, including this element's declarations. */
  prefixes: Set<string>;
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
    if (!/^\s+version\s*=\s*(["'])1\.\d+\1/.test(body)) {
      throw new XmlSyntaxError(
        'The XML declaration must start with version="1.x"',
        start,
      );
    }
    this.pos = end + 2;
    this.add({ type: "declaration", start, end: this.pos });
  }

  private parseComment() {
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
    this.add({ type: "comment", start, end: this.pos });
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

  private parsePi() {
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
    this.add({ type: "pi", start, end: this.pos });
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

    // Find the closing ">", skipping quoted literals and the internal subset.
    let i = start + 9;
    let subsetStart = -1;
    let subsetEnd = -1;
    let quote: string | null = null;
    for (; i < this.src.length; i++) {
      const ch = this.src[i];
      if (quote) {
        if (ch === quote) quote = null;
      } else if (ch === '"' || ch === "'") {
        quote = ch;
      } else if (ch === "[" && subsetStart === -1) {
        subsetStart = i;
      } else if (ch === "]" && subsetStart !== -1 && subsetEnd === -1) {
        subsetEnd = i;
      } else if (ch === ">" && (subsetStart === -1 || subsetEnd !== -1)) {
        break;
      }
    }
    if (i >= this.src.length) {
      throw new XmlSyntaxError("The DOCTYPE is never closed", start);
    }

    const head = this.src.slice(
      start + 9,
      subsetStart === -1 ? i : subsetStart,
    );
    const subset =
      subsetStart === -1 ? "" : this.src.slice(subsetStart + 1, subsetEnd);
    for (const match of subset.matchAll(/<!ENTITY\s+([^\s%]\S*)/g)) {
      this.declaredEntities.add(match[1]);
    }
    // An external subset or parameter entities can define entities this
    // parser never sees, so unknown references stop being provable errors.
    this.dtdMayDefineEntities =
      /\b(SYSTEM|PUBLIC)\b/.test(head) || subset.includes("%");

    this.pos = i + 1;
    this.add({ type: "doctype", start, end: this.pos });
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
          !PREDEFINED_ENTITIES.has(ref) &&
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

    const inherited = this.stack.at(-1)?.prefixes ?? new Set(["xml", "xmlns"]);
    const prefixes = new Set(inherited);
    for (const attr of attributes) {
      if (attr.name.startsWith("xmlns:")) {
        if (attr.raw === "") {
          throw new XmlSyntaxError(
            `The namespace prefix ${attr.name.slice(6)} cannot be bound to an empty URI`,
            attributeOffsets[attributes.indexOf(attr)],
          );
        }
        prefixes.add(attr.name.slice(6));
      }
    }
    const checkPrefix = (qname: string, offset: number) => {
      const colon = qname.indexOf(":");
      if (colon === -1) return;
      const prefix = qname.slice(0, colon);
      if (!prefixes.has(prefix)) {
        throw new XmlSyntaxError(
          `The namespace prefix "${prefix}" is not declared`,
          offset,
        );
      }
    };
    checkPrefix(name, start + 1);
    attributes.forEach((a, i) => {
      checkPrefix(a.name, attributeOffsets[i]);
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
      this.stack.push({ node, prefixes });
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

function isWhitespaceText(node: XmlNode, source: string): boolean {
  return (
    node.type === "text" && !/[^ \t\n]/.test(source.slice(node.start, node.end))
  );
}

function startTag(node: Element): string {
  const attrs = node.attributes
    .map((a) => ` ${a.name}=${a.quote}${a.raw}${a.quote}`)
    .join("");
  return `<${node.name}${attrs}${node.selfClosing ? "/>" : ">"}`;
}

function preservesSpace(node: Element, inherited: boolean): boolean {
  const attr = node.attributes.find((a) => a.name === "xml:space");
  if (attr?.raw === "preserve") return true;
  if (attr?.raw === "default") return false;
  return inherited;
}

/**
 * Whether an element's content must be copied verbatim: whitespace is
 * significant under xml:space="preserve", and in mixed content (text beside
 * child elements) re-indenting would change the text.
 */
function isVerbatim(node: Element, source: string, preserve: boolean) {
  if (preserve) return true;
  const hasText = node.children.some(
    (c) =>
      (c.type === "text" && !isWhitespaceText(c, source)) || c.type === "cdata",
  );
  const hasMarkup = node.children.some(
    (c) => c.type === "element" || c.type === "comment" || c.type === "pi",
  );
  return hasText && hasMarkup;
}

function serialize(
  nodes: XmlNode[],
  source: string,
  options: { indent: string; newline: string },
): string {
  const out: string[] = [];
  const { indent, newline } = options;

  const walk = (node: XmlNode, depth: number, preserve: boolean) => {
    const pad = indent.repeat(depth);
    if (node.type !== "element") {
      if (isWhitespaceText(node, source)) return;
      out.push(pad + source.slice(node.start, node.end), newline);
      return;
    }

    const open = startTag(node);
    if (node.selfClosing) {
      out.push(pad + open, newline);
      return;
    }
    const close = `</${node.name}>`;
    const keep = preservesSpace(node, preserve);
    const children = node.children.filter((c) => !isWhitespaceText(c, source));

    if (isVerbatim(node, source, keep)) {
      const inner = source.slice(node.content.start, node.content.end);
      out.push(pad + open + inner + close, newline);
    } else if (children.length === 0) {
      out.push(pad + open + close, newline);
    } else if (children.every((c) => c.type === "text" || c.type === "cdata")) {
      // Text-only content stays on the tag's line, exactly as written.
      const inner = source.slice(node.content.start, node.content.end);
      out.push(pad + open + inner + close, newline);
    } else {
      out.push(pad + open, newline);
      for (const child of children) walk(child, depth + 1, keep);
      out.push(pad + close, newline);
    }
  };

  for (const node of nodes) walk(node, 0, false);
  if (newline) out.pop(); // No trailing newline after the last node.
  return out.join("");
}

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

/** Drop whitespace between tags. Text, comments and preserved blocks stay. */
export function minifyXml(parsed: Extract<XmlParseResult, { ok: true }>) {
  return serialize(parsed.nodes, parsed.source, { indent: "", newline: "" });
}
