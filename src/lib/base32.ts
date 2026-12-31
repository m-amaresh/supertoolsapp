import { base32, base32nopad } from "@scure/base";
import { type ByteTextEncoding, bytesToText, textToBytes } from "./bytes";

interface Base32EncodeOptions {
  inputEncoding?: ByteTextEncoding;
  padding?: boolean;
  lowercase?: boolean;
}

interface Base32DecodeOptions {
  outputEncoding?: ByteTextEncoding;
}

function encodeBytes(
  bytes: Uint8Array,
  padding: boolean,
  lowercase: boolean,
): string {
  const text = (padding ? base32 : base32nopad).encode(bytes);
  return lowercase ? text.toLowerCase() : text;
}

export function encodeBase32(
  input: string,
  options: Base32EncodeOptions = {},
): string {
  const { inputEncoding = "utf8", padding = true, lowercase = false } = options;
  const bytes = textToBytes(input, inputEncoding);
  return encodeBytes(bytes, padding, lowercase);
}

// Padding a final quantum of N leftover characters needs (RFC 4648 §6).
const PADDING_FOR_REMAINDER: Record<number, number> = {
  0: 0,
  2: 6,
  4: 4,
  5: 3,
  7: 1,
};

// Strict RFC 4648 decode: rejects lengths no encoder produces, padding
// anywhere but the end (or the wrong amount of it), and leftover bits that
// would otherwise be dropped silently.
/** Decode RFC 4648 Base32 to bytes. Whitespace and case are ignored. */
export function decodeBase32Bytes(input: string): Uint8Array {
  const normalized = input.replace(/\s+/g, "");
  const match = normalized.match(/^([A-Za-z2-7]*)(=*)$/);
  if (!match) {
    throw new Error("Invalid Base32 string");
  }

  const [, body, padding] = match;
  const expectedPadding = PADDING_FOR_REMAINDER[body.length % 8];
  if (expectedPadding === undefined) {
    throw new Error("Invalid Base32 length");
  }
  if (padding.length > 0 && padding.length !== expectedPadding) {
    throw new Error("Invalid Base32 padding");
  }

  try {
    return base32nopad.decode(body.toUpperCase());
  } catch {
    // The alphabet and length are right, so only the spare bits can be wrong.
    throw new Error("Invalid Base32 string: non-zero trailing bits");
  }
}

export function decodeBase32(
  input: string,
  options: Base32DecodeOptions = {},
): string {
  const { outputEncoding = "utf8" } = options;
  return bytesToText(decodeBase32Bytes(input), outputEncoding);
}

export async function fileToBase32(
  file: File,
  options: { padding?: boolean; lowercase?: boolean } = {},
): Promise<string> {
  const buffer = await file.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  return encodeBytes(
    bytes,
    options.padding ?? true,
    options.lowercase ?? false,
  );
}
