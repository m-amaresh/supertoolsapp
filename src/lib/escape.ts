export type EscapeMode = "html" | "json" | "url" | "regex";

/** Input the chosen mode cannot escape or unescape; the page shows it. */
export class EscapeError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "EscapeError";
  }
}

const HTML_ESCAPE_MAP: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};

/**
 * Named references decoded on Unescape: the five the escaper writes and
 * the common ones people paste. Others are left as written.
 */
const HTML_NAMED: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: "\u00a0",
  copy: "\u00a9",
  reg: "\u00ae",
  trade: "\u2122",
  hellip: "\u2026",
  mdash: "\u2014",
  ndash: "\u2013",
  lsquo: "\u2018",
  rsquo: "\u2019",
  ldquo: "\u201c",
  rdquo: "\u201d",
  laquo: "\u00ab",
  raquo: "\u00bb",
  middot: "\u00b7",
  bull: "\u2022",
  deg: "\u00b0",
  plusmn: "\u00b1",
  times: "\u00d7",
  divide: "\u00f7",
  sect: "\u00a7",
  para: "\u00b6",
  cent: "\u00a2",
  pound: "\u00a3",
  euro: "\u20ac",
  yen: "\u00a5",
};

/** A numeric reference's character, or null for no valid code point. */
function fromCodePointReference(digits: string, radix: number): string | null {
  const code = Number.parseInt(digits, radix);
  if (
    !Number.isSafeInteger(code) ||
    code > 0x10ffff ||
    (code >= 0xd800 && code <= 0xdfff)
  ) {
    return null;
  }
  return String.fromCodePoint(code);
}

const REGEX_SPECIAL = /[.*+?^${}()|[\]\\]/g;

// Escape special characters for a given context so they render as literals.
export function escapeString(input: string, mode: EscapeMode): string {
  if (!input) return "";

  switch (mode) {
    case "html":
      return input.replace(/[&<>"']/g, (ch) => HTML_ESCAPE_MAP[ch] || ch);

    case "json":
      return JSON.stringify(input).slice(1, -1);

    case "url":
      // Percent-encoding works on UTF-8, which cannot hold a lone surrogate.
      if (!input.isWellFormed()) {
        throw new EscapeError("Text contains an unpaired surrogate character");
      }
      return encodeURIComponent(input);

    case "regex":
      return input.replace(REGEX_SPECIAL, "\\$&");
  }
}

// Reverse escape sequences back to their original characters.
export function unescapeString(input: string, mode: EscapeMode): string {
  if (!input) return "";

  switch (mode) {
    case "html":
      return input.replace(
        /&(?:#(\d{1,8})|#[xX]([0-9a-fA-F]{1,7})|([a-zA-Z]+));/g,
        (entity, decimal?: string, hex?: string, name?: string) => {
          if (decimal) return fromCodePointReference(decimal, 10) ?? entity;
          if (hex) return fromCodePointReference(hex, 16) ?? entity;
          // Own keys only: "constructor" and "toString" are not entities,
          // whatever Object.prototype says.
          return name && Object.hasOwn(HTML_NAMED, name)
            ? HTML_NAMED[name]
            : entity;
        },
      );

    // Handle all JSON escape sequences defined in RFC 8259 §7.
    case "json":
      return input.replace(
        /\\(?:["\\/bfnrt]|u[0-9a-fA-F]{4}|.?)/gs,
        (seq, offset: number) => {
          switch (seq[1]) {
            case '"':
              return '"';
            case "\\":
              return "\\";
            case "/":
              return "/";
            case "b":
              return "\b";
            case "f":
              return "\f";
            case "n":
              return "\n";
            case "r":
              return "\r";
            case "t":
              return "\t";
            case "u":
              if (seq.length === 6) {
                return String.fromCharCode(parseInt(seq.slice(2), 16));
              }
              break;
          }
          throw new EscapeError(
            `Invalid escape ${JSON.stringify(seq)} at character ${offset + 1}. JSON allows \\" \\\\ \\/ \\b \\f \\n \\r \\t and \\uXXXX.`,
          );
        },
      );

    case "url":
      try {
        return decodeURIComponent(input);
      } catch {
        throw new EscapeError("Malformed percent-encoded sequence");
      }

    case "regex":
      return input.replace(/\\([.*+?^${}()|[\]\\])/g, "$1");
  }
}

export const ESCAPE_MODE_LABELS: Record<EscapeMode, string> = {
  html: "HTML Entities",
  json: "JSON",
  url: "URL (Percent)",
  regex: "Regex",
};
