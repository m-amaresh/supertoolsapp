import { base64, hex } from "@scure/base";
import { loadLibrary } from "./load-library";

export type ByteTextEncoding = "utf8" | "latin1" | "hex";

export function bytesToHex(bytes: Uint8Array, uppercase = false): string {
  const text = hex.encode(bytes);
  return uppercase ? text.toUpperCase() : text;
}

export function hexToBytes(input: string): Uint8Array {
  const normalized = input.replace(/\s+/g, "");
  if (!/^[0-9a-fA-F]*$/.test(normalized)) {
    throw new Error("Hex input contains invalid characters");
  }
  if (normalized.length % 2 !== 0) {
    throw new Error("Hex input length must be even");
  }
  return hex.decode(normalized);
}

export function textToBytes(
  input: string,
  encoding: ByteTextEncoding,
): Uint8Array {
  if (encoding === "utf8") {
    // TextEncoder would silently write U+FFFD (EF BF BD) for a lone
    // surrogate, so the bytes would not be the text that was entered.
    if (!input.isWellFormed()) {
      throw new Error(
        "Text contains an unpaired surrogate character, which UTF-8 cannot encode.",
      );
    }
    return new TextEncoder().encode(input);
  }
  if (encoding === "latin1") {
    return Uint8Array.from(input, (char) => {
      const code = char.codePointAt(0) ?? 0;
      if (code > 0xff) {
        throw new Error(
          "Input contains characters outside the Latin-1 range (U+0000\u2013U+00FF)",
        );
      }
      return code;
    });
  }
  return hexToBytes(input);
}

export function bytesToText(
  bytes: Uint8Array,
  encoding: ByteTextEncoding,
): string {
  if (encoding === "hex") {
    return bytesToHex(bytes);
  }
  if (encoding === "utf8") {
    try {
      // A BOM is data here. Dropping it would change the bytes on re-encode.
      return new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(
        bytes,
      );
    } catch {
      throw new Error(
        "Invalid UTF-8 bytes. Choose Hex or Latin-1 for binary data.",
      );
    }
  }
  return binaryString(bytes);
}

// TextDecoder("latin1") maps bytes 0x80–0x9f to Windows-1252 characters.
function binaryString(bytes: Uint8Array): string {
  const chunkSize = 8192;
  const parts: string[] = [];
  for (let i = 0; i < bytes.length; i += chunkSize) {
    parts.push(String.fromCharCode(...bytes.subarray(i, i + chunkSize)));
  }
  return parts.join("");
}

export function bytesToBase64(bytes: Uint8Array): string {
  return base64.encode(bytes);
}

/**
 * Lenient, as `atob` is: padding may be missing and spare bits are ignored,
 * because keys and tokens pasted from elsewhere are often written that way.
 * The Base64 tool decodes strictly instead (base64.ts).
 */
export function base64ToBytes(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export function base64ToBase64Url(base64: string): string {
  return base64.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

export function base64UrlToBase64(base64Url: string): string {
  if (!base64Url || !/^[A-Za-z0-9\-_]+$/.test(base64Url)) {
    throw new Error("Invalid base64url payload");
  }
  const base64 = base64Url.replace(/-/g, "+").replace(/_/g, "/");
  const pad = base64.length % 4;
  if (pad === 0) return base64;
  return `${base64}${"=".repeat(4 - pad)}`;
}

// Web Crypto methods require a dedicated ArrayBuffer, not a view that may
// share a larger underlying buffer. This copies into a clean buffer.
export function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const buffer = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(buffer).set(bytes);
  return buffer;
}

/** SHA-256, from @noble/hashes. Loaded on use: every tool imports this file. */
export async function sha256(bytes: Uint8Array): Promise<Uint8Array> {
  const noble = await loadLibrary(import("@noble/hashes/sha2.js"));
  return noble.sha256(bytes);
}
