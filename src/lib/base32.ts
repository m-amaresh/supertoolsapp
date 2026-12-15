import { type ByteTextEncoding, bytesToText, textToBytes } from "./bytes";

const BASE32_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
const BASE32_LOOKUP = new Map(
  BASE32_ALPHABET.split("").map((ch, i) => [ch, i]),
);

interface Base32EncodeOptions {
  inputEncoding?: ByteTextEncoding;
  padding?: boolean;
  lowercase?: boolean;
}

interface Base32DecodeOptions {
  outputEncoding?: ByteTextEncoding;
}

// Encode bytes into Base32 by consuming input 5 bits at a time.
// Leftover bits at the end are right-padded with zeros to form the last symbol.
function encodeBytes(
  bytes: Uint8Array,
  padding: boolean,
  lowercase: boolean,
): string {
  let bits = 0;
  let value = 0;
  // A 16 MiB upload produces nearly 27 million symbols. Write ASCII
  // directly instead of building an array of individual strings.
  const alphabet = lowercase ? BASE32_ALPHABET.toLowerCase() : BASE32_ALPHABET;
  const symbols = Math.ceil((bytes.length * 8) / 5);
  const output = new Uint8Array(padding ? Math.ceil(symbols / 8) * 8 : symbols);
  let index = 0;

  for (const byte of bytes) {
    value = (value << 8) | byte;
    bits += 8;

    while (bits >= 5) {
      output[index++] = alphabet.charCodeAt((value >>> (bits - 5)) & 31);
      bits -= 5;
    }
  }

  if (bits > 0) {
    output[index++] = alphabet.charCodeAt((value << (5 - bits)) & 31);
  }

  output.fill("=".charCodeAt(0), index);
  return new TextDecoder().decode(output);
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

  const bytes = new Uint8Array(Math.floor((body.length * 5) / 8));
  let bits = 0;
  let value = 0;
  let index = 0;

  for (const ch of body.toUpperCase()) {
    const mapped = BASE32_LOOKUP.get(ch);
    if (mapped === undefined) {
      throw new Error("Invalid Base32 string");
    }

    value = ((value << 5) | mapped) & 0xfff;
    bits += 5;

    if (bits >= 8) {
      bytes[index++] = (value >>> (bits - 8)) & 0xff;
      bits -= 8;
    }
  }

  if ((value & ((1 << bits) - 1)) !== 0) {
    throw new Error("Invalid Base32 string: non-zero trailing bits");
  }

  return bytes;
}

export function decodeBase32(
  input: string,
  options: Base32DecodeOptions = {},
): string {
  const { outputEncoding = "utf8" } = options;
  return bytesToText(decodeBase32Bytes(input), outputEncoding);
}

export function isValidBase32(input: string): boolean {
  try {
    decodeBase32Bytes(input);
    return true;
  } catch {
    return false;
  }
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
