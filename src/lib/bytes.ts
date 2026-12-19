export type ByteTextEncoding = "utf8" | "latin1" | "hex";

export function bytesToHex(bytes: Uint8Array, uppercase = false): string {
  // Avoid keeping millions of individual hex strings for a file upload.
  const hex =
    typeof bytes.toHex === "function" ? bytes.toHex() : hexChunks(bytes);
  return uppercase ? hex.toUpperCase() : hex;
}

function hexChunks(bytes: Uint8Array): string {
  const digits = Array.from({ length: 256 }, (_, n) =>
    n.toString(16).padStart(2, "0"),
  );
  const parts: string[] = [];
  for (let i = 0; i < bytes.length; i += 8192) {
    parts.push(
      Array.from(bytes.subarray(i, i + 8192), (byte) => digits[byte]).join(""),
    );
  }
  return parts.join("");
}

export function hexToBytes(input: string): Uint8Array {
  const normalized = input.replace(/\s+/g, "");
  if (!/^[0-9a-fA-F]*$/.test(normalized)) {
    throw new Error("Hex input contains invalid characters");
  }
  if (normalized.length % 2 !== 0) {
    throw new Error("Hex input length must be even");
  }

  const bytes = new Uint8Array(normalized.length / 2);
  for (let i = 0; i < normalized.length; i += 2) {
    bytes[i / 2] = Number.parseInt(normalized.slice(i, i + 2), 16);
  }
  return bytes;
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
  return typeof bytes.toBase64 === "function"
    ? bytes.toBase64()
    : btoa(binaryString(bytes));
}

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

export async function sha256(bytes: Uint8Array): Promise<Uint8Array> {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) {
    throw new Error("Web Crypto API is not available in this environment");
  }
  return new Uint8Array(await subtle.digest("SHA-256", toArrayBuffer(bytes)));
}
