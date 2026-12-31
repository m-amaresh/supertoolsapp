import { base64, base64url, base64urlnopad } from "@scure/base";
import { type ByteTextEncoding, bytesToText, textToBytes } from "./bytes";

export type Base64Variant = "standard" | "url";

interface EncodeBase64Options {
  inputEncoding?: ByteTextEncoding;
  variant?: Base64Variant;
}

interface DecodeBase64Options {
  outputEncoding?: ByteTextEncoding;
  variant?: Base64Variant;
}

function encodeBytes(bytes: Uint8Array, variant: Base64Variant): string {
  return variant === "url"
    ? base64urlnopad.encode(bytes)
    : base64.encode(bytes);
}

// Strict: a wrong alphabet, wrong padding or non-zero spare bits is an error.
// Standard Base64 must be padded; RFC 4648 lets Base64url omit padding, so
// URL mode accepts it with or without.
function decodeBytes(input: string, variant: Base64Variant): Uint8Array {
  const compact = input.replace(/\s/g, "");
  const url = compact.includes("=") ? base64url : base64urlnopad;
  try {
    return (variant === "url" ? url : base64).decode(compact);
  } catch {
    throw new Error("Invalid Base64 alphabet, padding or trailing bits");
  }
}

export function encodeBase64(
  input: string,
  { inputEncoding = "utf8", variant = "standard" }: EncodeBase64Options = {},
): string {
  return encodeBytes(textToBytes(input, inputEncoding), variant);
}

export function decodeBase64(
  input: string,
  { outputEncoding = "utf8", variant = "standard" }: DecodeBase64Options = {},
): string {
  return bytesToText(decodeBytes(input, variant), outputEncoding);
}

export async function fileToBase64(
  file: Blob,
  variant: Base64Variant = "standard",
): Promise<string> {
  // Encoding the bytes directly avoids splitting a data: URL, which broke on
  // empty files (an empty payload fell back to the whole URL).
  try {
    return encodeBytes(new Uint8Array(await file.arrayBuffer()), variant);
  } catch {
    throw new Error("Failed to read file");
  }
}
