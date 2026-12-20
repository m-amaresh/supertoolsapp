import { base64ToBytes, bytesToHex } from "./bytes";
import { pemBlocks } from "./pem";

/**
 * ASN.1 DER decoding for inspecting keys, certificates and other
 * structures: a strict, bounded parser (no BER indefinite lengths), a
 * readable summary of each value, names for common and post-quantum object
 * identifiers, and DER found inside BIT STRING and OCTET STRING values.
 * Pure TypeScript, no dependencies.
 */

export type Asn1TagClass = "universal" | "application" | "context" | "private";

export interface Asn1Node {
  /** Byte offset of the tag in the decoded input. */
  offset: number;
  /** Tag and length bytes. */
  headerLength: number;
  /** Content length in bytes. */
  length: number;
  tagClass: Asn1TagClass;
  constructed: boolean;
  tagNumber: number;
  /** "SEQUENCE", "INTEGER", "[0]", "[APPLICATION 3]" … */
  name: string;
  /** A readable summary of a primitive value, if it has one. */
  value?: string;
  /** Elements of a constructed value, or DER found inside a string. */
  children?: Asn1Node[];
  /** True when `children` were decoded from inside a BIT or OCTET STRING. */
  encapsulated?: boolean;
}

export class Asn1Error extends Error {
  readonly offset: number;

  constructor(message: string, offset: number) {
    super(`${message} (at byte ${offset.toLocaleString("en-US")})`);
    this.name = "Asn1Error";
    this.offset = offset;
  }
}

/** The most DER the decoder takes: far more than any key or certificate. */
export const MAX_ASN1_BYTES = 512 * 1024;
/** Nesting deeper than this is refused rather than followed. */
export const MAX_ASN1_DEPTH = 64;
/** Elements decoded before giving up, so a hostile input stays cheap. */
export const MAX_ASN1_NODES = 10_000;

const UNIVERSAL_NAMES: Record<number, string> = {
  1: "BOOLEAN",
  2: "INTEGER",
  3: "BIT STRING",
  4: "OCTET STRING",
  5: "NULL",
  6: "OBJECT IDENTIFIER",
  7: "ObjectDescriptor",
  8: "EXTERNAL",
  9: "REAL",
  10: "ENUMERATED",
  12: "UTF8String",
  13: "RELATIVE-OID",
  16: "SEQUENCE",
  17: "SET",
  18: "NumericString",
  19: "PrintableString",
  20: "T61String",
  21: "VideotexString",
  22: "IA5String",
  23: "UTCTime",
  24: "GeneralizedTime",
  25: "GraphicString",
  26: "VisibleString",
  27: "GeneralString",
  28: "UniversalString",
  30: "BMPString",
};

/**
 * Object identifiers the decoder names: common X.509, RSA, EC and hash
 * identifiers, and the post-quantum ones (NIST's Computer Security Objects
 * Register; X-Wing from draft-connolly-cfrg-xwing-kem).
 */
export const OID_NAMES: Readonly<Record<string, string>> = {
  "1.2.840.113549.1.1.1": "rsaEncryption",
  "1.2.840.113549.1.1.10": "RSASSA-PSS",
  "1.2.840.113549.1.1.11": "sha256WithRSAEncryption",
  "1.2.840.113549.1.1.12": "sha384WithRSAEncryption",
  "1.2.840.113549.1.1.13": "sha512WithRSAEncryption",
  "1.2.840.113549.1.9.1": "emailAddress",
  "1.2.840.10045.2.1": "ecPublicKey",
  "1.2.840.10045.3.1.7": "prime256v1 (P-256)",
  "1.2.840.10045.4.3.2": "ecdsa-with-SHA256",
  "1.2.840.10045.4.3.3": "ecdsa-with-SHA384",
  "1.2.840.10045.4.3.4": "ecdsa-with-SHA512",
  "1.3.132.0.34": "secp384r1 (P-384)",
  "1.3.132.0.35": "secp521r1 (P-521)",
  "1.3.101.110": "X25519",
  "1.3.101.111": "X448",
  "1.3.101.112": "Ed25519",
  "1.3.101.113": "Ed448",
  "2.5.4.3": "commonName",
  "2.5.4.5": "serialNumber",
  "2.5.4.6": "countryName",
  "2.5.4.7": "localityName",
  "2.5.4.8": "stateOrProvinceName",
  "2.5.4.10": "organizationName",
  "2.5.4.11": "organizationalUnitName",
  "2.5.29.14": "subjectKeyIdentifier",
  "2.5.29.15": "keyUsage",
  "2.5.29.17": "subjectAltName",
  "2.5.29.19": "basicConstraints",
  "2.5.29.31": "cRLDistributionPoints",
  "2.5.29.32": "certificatePolicies",
  "2.5.29.35": "authorityKeyIdentifier",
  "2.5.29.37": "extKeyUsage",
  "1.3.6.1.5.5.7.1.1": "authorityInfoAccess",
  "1.3.6.1.5.5.7.3.1": "serverAuth",
  "1.3.6.1.5.5.7.3.2": "clientAuth",
  "1.3.6.1.5.5.7.48.1": "ocsp",
  "1.3.6.1.5.5.7.48.2": "caIssuers",
  "1.3.6.1.4.1.11129.2.4.2": "signedCertificateTimestampList",
  "2.16.840.1.101.3.4.2.1": "sha256",
  "2.16.840.1.101.3.4.2.2": "sha384",
  "2.16.840.1.101.3.4.2.3": "sha512",
  "2.16.840.1.101.3.4.2.8": "sha3-256",
  "2.16.840.1.101.3.4.2.10": "sha3-512",
  "2.16.840.1.101.3.4.2.11": "shake128",
  "2.16.840.1.101.3.4.2.12": "shake256",
  "2.16.840.1.101.3.4.3.17": "ML-DSA-44",
  "2.16.840.1.101.3.4.3.18": "ML-DSA-65",
  "2.16.840.1.101.3.4.3.19": "ML-DSA-87",
  "2.16.840.1.101.3.4.3.20": "SLH-DSA-SHA2-128s",
  "2.16.840.1.101.3.4.3.21": "SLH-DSA-SHA2-128f",
  "2.16.840.1.101.3.4.3.22": "SLH-DSA-SHA2-192s",
  "2.16.840.1.101.3.4.3.23": "SLH-DSA-SHA2-192f",
  "2.16.840.1.101.3.4.3.24": "SLH-DSA-SHA2-256s",
  "2.16.840.1.101.3.4.3.25": "SLH-DSA-SHA2-256f",
  "2.16.840.1.101.3.4.3.26": "SLH-DSA-SHAKE-128s",
  "2.16.840.1.101.3.4.3.27": "SLH-DSA-SHAKE-128f",
  "2.16.840.1.101.3.4.3.28": "SLH-DSA-SHAKE-192s",
  "2.16.840.1.101.3.4.3.29": "SLH-DSA-SHAKE-192f",
  "2.16.840.1.101.3.4.3.30": "SLH-DSA-SHAKE-256s",
  "2.16.840.1.101.3.4.3.31": "SLH-DSA-SHAKE-256f",
  "2.16.840.1.101.3.4.3.32": "HashML-DSA-44 with SHA-512",
  "2.16.840.1.101.3.4.3.33": "HashML-DSA-65 with SHA-512",
  "2.16.840.1.101.3.4.3.34": "HashML-DSA-87 with SHA-512",
  "2.16.840.1.101.3.4.4.1": "ML-KEM-512",
  "2.16.840.1.101.3.4.4.2": "ML-KEM-768",
  "2.16.840.1.101.3.4.4.3": "ML-KEM-1024",
  "1.3.6.1.4.1.62253.25722": "X-Wing",
};

/** Post-quantum algorithm identifiers, for a note in the summary. */
export function isPostQuantumOid(oid: string): boolean {
  return (
    (oid.startsWith("2.16.840.1.101.3.4.3.") ||
      oid.startsWith("2.16.840.1.101.3.4.4.") ||
      oid === "1.3.6.1.4.1.62253.25722") &&
    oid in OID_NAMES
  );
}

const PREVIEW_BYTES = 32;

function hexPreview(bytes: Uint8Array): string {
  const head = bytesToHex(bytes.subarray(0, PREVIEW_BYTES));
  return bytes.length > PREVIEW_BYTES ? `${head}…` : head;
}

function plural(n: number, word: string): string {
  return `${n.toLocaleString("en-US")} ${word}${n === 1 ? "" : "s"}`;
}

/** Dotted form of an OBJECT IDENTIFIER's content; throws if malformed. */
export function decodeOid(content: Uint8Array, offset = 0): string {
  if (content.length === 0)
    throw new Asn1Error("Empty object identifier", offset);
  const arcs: bigint[] = [];
  let value = 0n;
  for (let i = 0; i < content.length; i++) {
    const byte = content[i];
    if (value === 0n && byte === 0x80) {
      throw new Asn1Error("Object identifier arc has a leading zero", offset);
    }
    value = (value << 7n) | BigInt(byte & 0x7f);
    if ((byte & 0x80) === 0) {
      arcs.push(value);
      value = 0n;
    } else if (i === content.length - 1) {
      throw new Asn1Error("Object identifier ends mid-arc", offset);
    }
  }
  const first = arcs[0];
  const head =
    first < 40n
      ? [0n, first]
      : first < 80n
        ? [1n, first - 40n]
        : [2n, first - 80n];
  return [...head, ...arcs.slice(1)].map(String).join(".");
}

function decodeInteger(content: Uint8Array): string {
  if (content.length === 0) return "(empty)";
  const negative = (content[0] & 0x80) !== 0;
  if (content.length <= 6) {
    let n = 0;
    for (const byte of content) n = n * 256 + byte;
    if (negative) n -= 2 ** (8 * content.length);
    return String(n);
  }
  if (negative) {
    // The magnitude is not the stored width; say what the width is.
    return `negative ${hexPreview(content)} (${content.length * 8}-bit two's complement)`;
  }
  // Significant bits: skip leading zero bytes, then the first byte's
  // leading zero bits, as Python's int.bit_length() counts them.
  let first = 0;
  while (first < content.length - 1 && content[first] === 0) first++;
  const bits = (content.length - first) * 8 - (Math.clz32(content[first]) - 24);
  return `${hexPreview(content)} (${plural(bits, "bit")})`;
}

/**
 * A string type's content as text: BMPString as UTF-16BE, UTF8String with
 * a leading U+FEFF kept, the others one byte per character. Shared with
 * the TLS certificate decoder, so both read the same bytes the same way.
 */
export function decodeText(tagNumber: number, content: Uint8Array): string {
  if (tagNumber === 30) {
    // BMPString: UTF-16BE.
    const units: string[] = [];
    for (let i = 0; i + 1 < content.length; i += 2) {
      units.push(String.fromCharCode((content[i] << 8) | content[i + 1]));
    }
    return units.join("");
  }
  // The string's length is explicit, so a leading U+FEFF is a character,
  // not a byte-order mark to drop.
  if (tagNumber === 12) {
    return new TextDecoder("utf-8", { ignoreBOM: true }).decode(content);
  }
  // One byte per character (Latin-1), without spreading a large array.
  return new TextDecoder("latin1").decode(content);
}

/**
 * Escapes characters that render as nothing (zero-width, direction marks,
 * U+FEFF) so a string's summary shows they are there.
 */
function showInvisible(text: string): string {
  return text.replace(
    /[\u00ad\u061c\u180e\u200b-\u200f\u202a-\u202e\u2060-\u2064\ufeff]/g,
    (ch) => `\\u${ch.charCodeAt(0).toString(16).padStart(4, "0")}`,
  );
}

function describeTime(tagNumber: number, text: string): string {
  const m =
    tagNumber === 23
      ? /^(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})?Z$/.exec(text)
      : /^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})?(\.\d+)?Z$/.exec(text);
  if (!m) return JSON.stringify(text);
  const year =
    tagNumber === 23 ? (Number(m[1]) < 50 ? `20${m[1]}` : `19${m[1]}`) : m[1];
  // GeneralizedTime may carry fractional seconds; keep them as written.
  return `${year}-${m[2]}-${m[3]} ${m[4]}:${m[5]}:${m[6] ?? "00"}${m[7] ?? ""} UTC`;
}

function summarise(
  tagNumber: number,
  content: Uint8Array,
  offset: number,
): string | undefined {
  switch (tagNumber) {
    case 1:
      return content.length === 1 ? (content[0] ? "TRUE" : "FALSE") : undefined;
    case 2:
    case 10:
      return decodeInteger(content);
    case 3:
      return content.length
        ? `${plural(content.length - 1, "byte")}, ${plural(content[0], "unused bit")}${content.length > 1 ? `: ${hexPreview(content.subarray(1))}` : ""}`
        : "(empty)";
    case 4:
      return `${plural(content.length, "byte")}${content.length ? `: ${hexPreview(content)}` : ""}`;
    case 5:
      return undefined;
    case 6: {
      const oid = decodeOid(content, offset);
      const name = OID_NAMES[oid];
      return name ? `${oid} (${name})` : oid;
    }
    case 23:
    case 24:
      return describeTime(tagNumber, decodeText(tagNumber, content));
    case 12:
    case 18:
    case 19:
    case 20:
    case 22:
    case 26:
    case 30:
      return showInvisible(JSON.stringify(decodeText(tagNumber, content)));
    default:
      return content.length ? hexPreview(content) : undefined;
  }
}

interface ParseState {
  bytes: Uint8Array;
  nodes: number;
  warnings: string[];
  /**
   * Plain reading: no value summaries and no looking for DER inside BIT and
   * OCTET STRINGs. For code that reads the fields itself (certificates).
   */
  plain?: boolean;
}

function readNode(
  state: ParseState,
  start: number,
  end: number,
  depth: number,
): Asn1Node {
  const { bytes } = state;
  if (++state.nodes > MAX_ASN1_NODES) {
    throw new Asn1Error(
      `More than ${MAX_ASN1_NODES.toLocaleString("en-US")} elements; stopped`,
      start,
    );
  }
  if (depth > MAX_ASN1_DEPTH) {
    throw new Asn1Error(`Nested deeper than ${MAX_ASN1_DEPTH} levels`, start);
  }
  let i = start;
  const first = bytes[i++];
  const tagClass = (
    ["universal", "application", "context", "private"] as const
  )[first >> 6];
  const constructed = (first & 0x20) !== 0;
  let tagNumber = first & 0x1f;
  if (tagNumber === 0x1f) {
    // High-tag-number form: base-128 digits.
    tagNumber = 0;
    for (;;) {
      if (i >= end) throw new Asn1Error("Tag runs past the end", start);
      const b = bytes[i++];
      tagNumber = tagNumber * 128 + (b & 0x7f);
      if (tagNumber > 0xffffff)
        throw new Asn1Error("Tag number too large", start);
      if ((b & 0x80) === 0) break;
    }
  }
  if (i >= end) throw new Asn1Error("Missing length", start);
  let length = bytes[i++];
  if (length === 0x80) {
    throw new Asn1Error("Indefinite length: this is BER, not DER", start);
  }
  if (length > 0x80) {
    const count = length & 0x7f;
    if (count > 4) throw new Asn1Error("Length field too long", start);
    if (i + count > end) throw new Asn1Error("Length runs past the end", start);
    length = 0;
    for (let k = 0; k < count; k++) length = length * 256 + bytes[i++];
    if (length < 0x80 || bytes[i - count] === 0) {
      state.warnings.push(
        `Byte ${start.toLocaleString("en-US")}: the length is not in its shortest form, which DER requires.`,
      );
    }
  }
  const headerLength = i - start;
  if (i + length > end) {
    throw new Asn1Error(
      `Content of ${plural(length, "byte")} runs past the end`,
      start,
    );
  }
  const name =
    tagClass === "universal"
      ? (UNIVERSAL_NAMES[tagNumber] ?? `[UNIVERSAL ${tagNumber}]`)
      : tagClass === "context"
        ? `[${tagNumber}]`
        : `[${tagClass.toUpperCase()} ${tagNumber}]`;
  const node: Asn1Node = {
    offset: start,
    headerLength,
    length,
    tagClass,
    constructed,
    tagNumber,
    name,
  };
  const contentStart = i;
  const contentEnd = i + length;
  if (constructed) {
    node.children = readSequence(state, contentStart, contentEnd, depth + 1);
    return node;
  }
  if (state.plain) return node;
  const content = bytes.subarray(contentStart, contentEnd);
  if (tagClass === "universal") {
    node.value = summarise(tagNumber, content, start);
    const inner =
      tagNumber === 3 && content.length > 1 && content[0] === 0
        ? contentStart + 1
        : tagNumber === 4
          ? contentStart
          : -1;
    if (inner >= 0) {
      const found = tryEncapsulated(state, inner, contentEnd, depth + 1);
      if (found) {
        node.children = found;
        node.encapsulated = true;
      }
    }
  } else if (content.length) {
    node.value = hexPreview(content);
  }
  return node;
}

function readSequence(
  state: ParseState,
  start: number,
  end: number,
  depth: number,
): Asn1Node[] {
  const nodes: Asn1Node[] = [];
  let i = start;
  while (i < end) {
    const node = readNode(state, i, end, depth);
    nodes.push(node);
    i = node.offset + node.headerLength + node.length;
  }
  return nodes;
}

/**
 * DER inside a BIT STRING or OCTET STRING, as in SubjectPublicKeyInfo and
 * PKCS#8. Only taken when it starts like a structure (SEQUENCE, SET, an
 * OCTET STRING or a context tag) and decodes to exactly the content, so
 * raw key bytes are left as bytes.
 */
function tryEncapsulated(
  state: ParseState,
  start: number,
  end: number,
  depth: number,
): Asn1Node[] | undefined {
  if (end - start < 2) return undefined;
  const first = state.bytes[start];
  if (![0x30, 0x31, 0x04, 0x80, 0xa0].includes(first)) return undefined;
  const trial: ParseState = {
    bytes: state.bytes,
    nodes: state.nodes,
    warnings: [],
  };
  try {
    const nodes = readSequence(trial, start, end, depth);
    // A primitive first element must be the whole content: one TLV.
    if ((first === 0x04 || first === 0x80) && nodes.length !== 1) {
      return undefined;
    }
    state.nodes = trial.nodes;
    state.warnings.push(...trial.warnings);
    return nodes;
  } catch {
    return undefined;
  }
}

/**
 * The one DER element that starts at `offset`, read plainly: its tag, length
 * and children, without value summaries or guesses at DER nested inside
 * strings. Bytes after the element are left alone. Bounded like parseDer
 * (depth and element count). Throws `Asn1Error`.
 */
export function readDerElement(bytes: Uint8Array, offset = 0): Asn1Node {
  if (offset >= bytes.length) {
    throw new Asn1Error("No bytes to decode", offset);
  }
  const state: ParseState = { bytes, nodes: 0, warnings: [], plain: true };
  return readNode(state, offset, bytes.length, 1);
}

export interface Asn1Parse {
  nodes: Asn1Node[];
  /** DER rules broken in ways that still decode, such as long lengths. */
  warnings: string[];
  /** Total elements decoded. */
  count: number;
  /** Deepest nesting reached, counting the top level as 1. */
  depth: number;
}

function measureDepth(nodes: Asn1Node[]): number {
  let deepest = 0;
  for (const node of nodes) {
    deepest = Math.max(
      deepest,
      1 + (node.children ? measureDepth(node.children) : 0),
    );
  }
  return deepest;
}

/** Decodes DER bytes into a tree. Throws `Asn1Error` with the offset. */
export function parseDer(bytes: Uint8Array): Asn1Parse {
  if (bytes.length === 0) throw new Asn1Error("No bytes to decode", 0);
  if (bytes.length > MAX_ASN1_BYTES) {
    throw new Asn1Error(
      `${plural(bytes.length, "byte")} is more than the ${(MAX_ASN1_BYTES / 1024).toFixed(0)} KB limit`,
      0,
    );
  }
  const state: ParseState = { bytes, nodes: 0, warnings: [] };
  const nodes = readSequence(state, 0, bytes.length, 1);
  return {
    nodes,
    warnings: state.warnings,
    count: state.nodes,
    depth: measureDepth(nodes),
  };
}

export type Asn1InputFormat = "pem" | "base64" | "hex" | "binary";

export interface Asn1Input {
  bytes: Uint8Array;
  format: Asn1InputFormat;
  /** The PEM label, such as CERTIFICATE or PUBLIC KEY. */
  label?: string;
  /** PEM blocks found; only the first is decoded. */
  blocks?: number;
}

function strictBase64(text: string, what: string): Uint8Array {
  const compact = text.replace(/\s+/g, "");
  if (!/^[A-Za-z0-9+/]*={0,2}$/.test(compact) || compact.length % 4 !== 0) {
    throw new Asn1Error(`${what} is not valid Base64`, 0);
  }
  return base64ToBytes(compact);
}

/**
 * Text to DER bytes: a PEM block (the first, if there are several), hex
 * (spaces and colons allowed, as tools print it) or Base64. Throws
 * `Asn1Error`.
 */
export function decodeAsn1Text(text: string): Asn1Input {
  const trimmed = text.trim();
  if (!trimmed) throw new Asn1Error("Nothing to decode", 0);
  if (trimmed.includes("-----BEGIN ")) {
    // pemBlocks also drops RFC 1421 headers (Proc-Type and the like).
    const blocks = pemBlocks(trimmed);
    if (blocks.length === 0) {
      throw new Asn1Error("A PEM block has no matching END line", 0);
    }
    const { label, body } = blocks[0];
    return {
      bytes: strictBase64(body, `The ${label} block`),
      format: "pem",
      label,
      blocks: blocks.length,
    };
  }
  const hexText = trimmed.replace(/[\s:]+/g, "");
  if (/^[0-9a-fA-F]+$/.test(hexText) && hexText.length % 2 === 0) {
    const bytes = new Uint8Array(hexText.length / 2);
    for (let i = 0; i < bytes.length; i++) {
      bytes[i] = Number.parseInt(hexText.slice(i * 2, i * 2 + 2), 16);
    }
    return { bytes, format: "hex" };
  }
  return { bytes: strictBase64(trimmed, "This"), format: "base64" };
}

/** A file's bytes: PEM text if it looks like PEM, otherwise raw DER. */
export function decodeAsn1File(bytes: Uint8Array): Asn1Input {
  const head = new TextDecoder("latin1").decode(bytes.subarray(0, 64));
  if (head.trimStart().startsWith("-----BEGIN ")) {
    return decodeAsn1Text(new TextDecoder("utf-8").decode(bytes));
  }
  return { bytes, format: "binary" };
}

/**
 * The tree as plain text, one element per line, like `openssl asn1parse`:
 * offset, header and content length, depth-indented name and value.
 */
export function formatAsn1(nodes: Asn1Node[]): string {
  const lines: string[] = [];
  const walk = (list: Asn1Node[], depth: number) => {
    for (const node of list) {
      const where = `${String(node.offset).padStart(6)}: hl=${node.headerLength} l=${String(node.length).padStart(5)}`;
      const marker = node.encapsulated ? " (contains DER)" : "";
      lines.push(
        `${where}  ${"  ".repeat(depth)}${node.name}${node.value ? ` ${node.value}` : ""}${marker}`,
      );
      if (node.children) walk(node.children, depth + 1);
    }
  };
  walk(nodes, 0);
  return lines.join("\n");
}

/**
 * A sample to decode: the SubjectPublicKeyInfo of an ML-DSA-44 public key
 * (the first key of NIST's ACVP ML-DSA keyGen vectors), as PEM.
 */
export const ASN1_SAMPLE_PEM = [
  "-----BEGIN PUBLIC KEY-----",
  "MIIFMjALBglghkgBZQMEAxEDggUhAFtoLy3YmFORazQuY5Rat+KQc+OBOodmv9++",
  "6an5AKVmg0ljSyxTb4Bvy/CoZ54RhZHFAcIUxKT+9YtvkbF8fVIDmTzoOjn7/i4T",
  "tGi2Ob6v+M92QqO4vvLGEM2XCS70yvMsRToHNzxglxEh3OnE6uSlsu9rt5eBc3SK",
  "vPjzLlhZk2nvWQ0ouP+22qbAC54uH56QNG97fH7M51/fDUMMrkUeMnfI/UhV+Of2",
  "mXfrOyInbENH3ro8jYNXWjKccKbrjX9aRMjjpISH5J9/oGEHlfq9C420g50E9mWy",
  "8+VCPi/+O9ZC/FmsMR+RmRIRWBIYxRC7kGJr+iCXA4STOC8pYmKoaimGFol3tAGO",
  "qJaX/QyTv6srhMaUcDrtADJGUoP/fPlmOp7ACDLOBPmyvZ8YTRIMyQ15HD0nZis+",
  "9z6pkx7SNh644wJFBvupX2GCAB4EIPuECl1vbj9pAywNFMeonEHRmbDodJZ0ZEmr",
  "aXRtfLg2cN0J2sOWj2ydV9mXEePBdq4pcWgH0WLOnsstUSL8LrxiOozlU4x3Mx1e",
  "5gMqvh+N0/VXfG59FgI4JOvr8AsuoEXLo4MLhW2HWdxEdNEEzHn33RMaD9lV3iHh",
  "c/8B4sKtwTKzy9X1yrgpxBTA/BaYooPWTzgciPag4XfixHrzrABIOTA3g6pcUxOD",
  "BZ3aXkLv+qWy7eWWCaviiApJNzNJ1+HGPzEqy6GmL4ZLoCS0kzAtrNQW8mPVtfmd",
  "Ri9sjQiDEyy+suJlgjLna5OgkSzSQ8gsgEWt1zGhh4u0a08zS21XajxwiwnPrMb9",
  "hhYNuy6IKH72zCen4oLq+SCf90osaJLziv2JL147I2bk9bGgYLAWnq0+PmE8VYgK",
  "bjLxVhsyqfhoK3pcPVk+rCwsjlsPST7tDB2XDwufkwk3Qy5AgJI8o1uaGg14s+/3",
  "YbOMcrh9LPu9hixlYSEsrmEtShZeAo8r+DushuW8/Ute4LI594p9kia3rIN3whaG",
  "4LtsTWAnSGuhSURKVkGThGQw0TcUXfi8DLHTpBQCXPOkvFYiHNQ2C+EChQ/TapFq",
  "O16WvO5LdAQsOytWjF19xMGcqX4cTFbH1+Oi6WhG2lujW1mYus4bj/+usuHR9Ukr",
  "rAlTYUu2lIFUHiA2LJtunCXrtHNWvQoSIc2J9exV1j7OloFpNQ75jERzqWwnR8KB",
  "aVbR9lYu/SSYE1U43wVYTgFNM0HBoNU/PHJ2aA3EvMfgxdhff2g65f5UE0qPPu+Z",
  "tNSiXhwz3CmYDY84omY+jsiQnjpRYFR5t1DZb7KG3C897ef/Bq3GEAiCeK+NVy8U",
  "7JPydZ0AL1WZvMK5QaXHgR5w7dXyEuc2EdN/BnD8KxY4vDYxD5c3YovCfF6hMIaj",
  "2gf7cPBCUN7MH1nuWyreGD0HDqgQ9VXREsfC3SyiE7GAbcXrLQOVjFnf3xAmduNZ",
  "ktsinFaQ+T9BcLghkKY0fz9Vehjf3QqzzrGB3L+t4ltOdTMDGx3d/m57UAOG7zrx",
  "N18dGIvbgXAPHOpt63W9TJCiCf59R8/ztLyS33CgeyG3jxjsMr+iMtqdPqLlGpAX",
  "KqqX6wdGG0aKBHSSZ6FPBbm32VfUB1QvviH6DZpau0yC3dhLEClj+86swxI2kU5P",
  "5T1bjKEm977HFI7FiwsIiRXGGAq6uJXxBsmCkLxQCzabxwDGp2cVUWPXbojWiDeV",
  "5iIiqsTUdwhsbLOKuyVMyuAYRs9o5atWPNqAmrvLjqjC+DxevQA=",
  "-----END PUBLIC KEY-----",
].join("\n");
