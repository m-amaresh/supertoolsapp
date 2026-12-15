import {
  type ByteTextEncoding,
  base64ToBase64Url,
  base64ToBytes,
  bytesToBase64,
  bytesToText,
  textToBytes,
} from "./bytes";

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
  const standard = bytesToBase64(bytes);
  return variant === "url" ? base64ToBase64Url(standard) : standard;
}

// atob accepts missing padding and silently drops unused bits. Check against
// the canonical spelling instead. Standard Base64 must be padded; RFC 4648
// lets Base64url omit padding, so URL mode accepts it with or without.
function canonicalSpellings(bytes: Uint8Array, variant: Base64Variant) {
  const padded = bytesToBase64(bytes);
  if (variant === "standard") return [padded];
  const url = padded.replaceAll("+", "-").replaceAll("/", "_");
  return [url, url.replace(/=+$/, "")];
}

function decodeBytes(input: string, variant: Base64Variant): Uint8Array {
  const compact = input.replace(/\s/g, "");
  const standard =
    variant === "url"
      ? compact.replaceAll("-", "+").replaceAll("_", "/")
      : compact;
  let bytes: Uint8Array;
  try {
    bytes = base64ToBytes(standard);
  } catch {
    throw new Error("Invalid Base64 string");
  }
  if (!canonicalSpellings(bytes, variant).includes(compact))
    throw new Error("Invalid Base64 alphabet, padding or trailing bits");
  return bytes;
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
