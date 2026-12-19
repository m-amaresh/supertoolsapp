import { base64ToBytes } from "./bytes";

/** A PEM block that cannot be decoded. */
export class PemError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PemError";
  }
}

export interface PemBlock {
  /** The label after BEGIN: "CERTIFICATE", "PRIVATE KEY". */
  label: string;
  /** What sits between the BEGIN and END lines, RFC 1421 headers removed. */
  body: string;
}

/**
 * Every `-----BEGIN X----- … -----END X-----` block in the text, in order.
 * END must name the same label as BEGIN. Headers before the Base64 (the
 * Proc-Type and DEK-Info of an encrypted key) are removed from the body.
 */
export function pemBlocks(text: string): PemBlock[] {
  const blocks: PemBlock[] = [];
  for (const match of text.matchAll(
    /-----BEGIN ([A-Z0-9 ]+)-----([\s\S]*?)-----END \1-----/g,
  )) {
    const body = match[2].replace(/^[\s\S]*?\n\s*\n/, (headers) =>
      headers.includes(":") ? "" : headers,
    );
    blocks.push({ label: match[1].trim(), body });
  }
  return blocks;
}

/**
 * A block's body as bytes. Whitespace anywhere (line breaks, CRLF,
 * indentation) is ignored and the final padding may be left off, exactly
 * as atob reads Base64; anything else is refused with a message that names
 * the block, rather than the browser's own wording.
 */
export function decodePemBody(body: string, label: string): Uint8Array {
  const compact = body.replace(/[\t\n\f\r ]+/g, "");
  if (compact.length === 0) {
    throw new PemError(`The ${label} block is empty.`);
  }
  // RFC 4648 Base64, padded or not: whole quads, then 2 or 3 characters
  // (padded to 4 with "=" or not). A remainder of 1 cannot encode a byte.
  const valid =
    /^[A-Za-z0-9+/]*$/.test(compact.replace(/={1,2}$/, "")) &&
    (/=$/.test(compact)
      ? compact.length % 4 === 0 && !/[A-Za-z0-9+/]=[A-Za-z0-9+/]/.test(compact)
      : compact.length % 4 !== 1);
  if (!valid) {
    throw new PemError(`The ${label} block is not valid Base64.`);
  }
  return base64ToBytes(compact);
}
