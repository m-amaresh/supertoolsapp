import { base58, createBase58check } from "@scure/base";
import { type ByteTextEncoding, bytesToText, textToBytes } from "./bytes";
import { loadLibrary } from "./load-library";

// Base conversion is quadratic, so @scure/base caps it at these sizes. The
// four checksum bytes of Base58Check count towards the first.
const MAX_BYTES = 2048;
const MAX_CHECK_PAYLOAD_BYTES = MAX_BYTES - 4;
const MAX_ENCODED_LENGTH = 4096;
export type Base58Variant = "base58" | "base58check";

/** Bitcoin alphabet. Each leading zero byte becomes a leading "1". */
export function encodeBase58Bytes(bytes: Uint8Array): string {
  return base58.encode(bytes);
}

export function decodeBase58ToBytes(input: string): Uint8Array {
  const trimmed = input.trim();
  if (trimmed.length > MAX_ENCODED_LENGTH)
    throw new Error("Base58 decoding is limited to 4,096 characters.");
  try {
    return base58.decode(trimmed);
  } catch {
    throw new Error("Invalid Base58 input");
  }
}

/** Base58 of the bytes and the first 4 bytes of their double SHA-256. */
async function base58check() {
  const { sha256 } = await loadLibrary(import("@noble/hashes/sha2.js"));
  return createBase58check(sha256);
}

export async function encodeBase58CheckBytes(
  bytes: Uint8Array,
): Promise<string> {
  return (await base58check()).encode(bytes);
}

export async function decodeBase58CheckToBytes(
  input: string,
): Promise<Uint8Array> {
  if (decodeBase58ToBytes(input).length < 4) {
    throw new Error("Invalid Base58Check payload");
  }
  const coder = await base58check();
  try {
    return coder.decode(input.trim());
  } catch {
    throw new Error("Invalid Base58Check checksum");
  }
}

export async function encodeBase58(
  input: string,
  options: { inputEncoding?: ByteTextEncoding; variant?: Base58Variant } = {},
): Promise<string> {
  const { inputEncoding = "utf8", variant = "base58" } = options;
  const bytes = textToBytes(input, inputEncoding);
  if (
    bytes.length > (variant === "base58" ? MAX_BYTES : MAX_CHECK_PAYLOAD_BYTES)
  )
    throw new Error(
      "Base58 encoding is limited to 2,048 bytes, or 2,044 with a checksum.",
    );
  if (variant === "base58") {
    return encodeBase58Bytes(bytes);
  }
  return encodeBase58CheckBytes(bytes);
}

export async function decodeBase58(
  input: string,
  options: {
    outputEncoding?: ByteTextEncoding;
    variant?: Base58Variant;
  } = {},
): Promise<string> {
  const { outputEncoding = "utf8", variant = "base58" } = options;
  const bytes =
    variant === "base58"
      ? decodeBase58ToBytes(input)
      : await decodeBase58CheckToBytes(input);
  return bytesToText(bytes, outputEncoding);
}
