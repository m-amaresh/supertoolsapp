import {
  type ByteTextEncoding,
  bytesToHex,
  bytesToText,
  hexToBytes,
  textToBytes,
} from "./bytes";

interface EncodeHexOptions {
  inputEncoding?: ByteTextEncoding;
  uppercase?: boolean;
}

interface DecodeHexOptions {
  outputEncoding?: ByteTextEncoding;
}

export function encodeHex(
  input: string,
  options: EncodeHexOptions = {},
): string {
  const { inputEncoding = "utf8", uppercase = false } = options;
  return bytesToHex(textToBytes(input, inputEncoding), uppercase);
}

export function decodeHex(
  input: string,
  options: DecodeHexOptions = {},
): string {
  const { outputEncoding = "utf8" } = options;
  return bytesToText(hexToBytes(input), outputEncoding);
}

export async function fileToHex(
  file: File,
  options: { uppercase?: boolean } = {},
): Promise<string> {
  const buffer = await file.arrayBuffer();
  return bytesToHex(new Uint8Array(buffer), options.uppercase ?? false);
}
