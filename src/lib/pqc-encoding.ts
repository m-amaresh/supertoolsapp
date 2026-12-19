import { base64ToBytes, bytesToBase64, bytesToHex, hexToBytes } from "./bytes";

/**
 * Text encodings for the raw keys, ciphertexts and signatures the
 * post-quantum tools exchange, shared by ML-KEM, ML-DSA and SLH-DSA.
 */

export type PqcEncoding = "hex" | "base64";

/**
 * The pinned @noble/post-quantum version, as the tools' footnotes name it.
 * A unit test keeps it equal to package.json, so bumping the pin updates
 * the copy.
 */
export const NOBLE_POST_QUANTUM_VERSION = "0.8.0";

/** Text that is not valid hex or canonical Base64. */
export class PqcEncodingError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PqcEncodingError";
  }
}

/** Lowercase hex, or standard padded Base64 (RFC 4648 §4). */
export function encodePqcBytes(
  bytes: Uint8Array,
  encoding: PqcEncoding,
): string {
  return encoding === "hex" ? bytesToHex(bytes) : bytesToBase64(bytes);
}

/**
 * Text back to bytes. Whitespace (line breaks from a copied key) is ignored;
 * anything else outside the encoding's alphabet is refused, as is Base64
 * with the wrong padding or stray bits. Throws `PqcEncodingError`.
 */
export function decodePqcBytes(
  text: string,
  encoding: PqcEncoding,
): Uint8Array {
  const compact = text.replace(/\s+/g, "");
  if (encoding === "hex") {
    try {
      return hexToBytes(compact);
    } catch (e) {
      throw new PqcEncodingError(
        e instanceof Error ? e.message : "Invalid hex",
      );
    }
  }
  if (!/^[A-Za-z0-9+/]*={0,2}$/.test(compact) || compact.length % 4 !== 0) {
    throw new PqcEncodingError(
      "Base64 input must use A–Z, a–z, 0–9, + and / with = padding.",
    );
  }
  const bytes = base64ToBytes(compact);
  // Strict (RFC 4648 §3.5): refuse non-zero bits in the final character's
  // unused padding, which atob ignores, so one value has one spelling.
  if (bytesToBase64(bytes) !== compact) {
    bytes.fill(0);
    throw new PqcEncodingError(
      "This Base64 is not canonical: its last character has stray bits.",
    );
  }
  return bytes;
}

export type PqcLengthDecode =
  | {
      state: "match";
      bytes: Uint8Array;
      encoding: PqcEncoding;
      /**
       * The text was all hex digits but only its Base64 reading has the
       * right length: possibly hex that is too short.
       */
      ambiguous: boolean;
    }
  /** Valid text of another length: the length as read, and how. */
  | { state: "length"; found: number; encoding: PqcEncoding }
  | { state: "neither" };

/**
 * Pasted text to bytes, taking hex or Base64, whichever gives the expected
 * length. A complete value is never ambiguous: n bytes are 2n hex digits,
 * and those digits read as Base64 are 1.5n bytes. Truncated hex can be,
 * since hex digits are also Base64; `ambiguous` marks that case. Decoded
 * bytes that are not returned are zeroed.
 */
export function decodePqcForLength(
  text: string,
  expected: number,
): PqcLengthDecode {
  const attempts: { bytes: Uint8Array; encoding: PqcEncoding }[] = [];
  for (const encoding of ["hex", "base64"] as const) {
    try {
      attempts.push({ bytes: decodePqcBytes(text, encoding), encoding });
    } catch {
      // Not this encoding.
    }
  }
  const match = attempts.find((a) => a.bytes.length === expected);
  for (const other of attempts) if (other !== match) other.bytes.fill(0);
  if (match) {
    const hexOnly = /^[0-9a-fA-F]*$/.test(text.replace(/\s+/g, ""));
    return {
      state: "match",
      bytes: match.bytes,
      encoding: match.encoding,
      ambiguous: hexOnly && match.encoding === "base64",
    };
  }
  if (attempts.length === 0) return { state: "neither" };
  // Hex-only text is hex; anything else decoded only as Base64.
  return {
    state: "length",
    found: attempts[0].bytes.length,
    encoding: attempts[0].encoding,
  };
}

/** "1 byte", "1,184 bytes". */
export function byteCount(n: number): string {
  return `${n.toLocaleString("en-US")} ${n === 1 ? "byte" : "bytes"}`;
}

/** "0.42 ms", "3.1 ms", "120 ms": enough digits to compare runs. */
export function formatDurationMs(ms: number): string {
  if (!Number.isFinite(ms) || ms < 0) return "—";
  if (ms < 1) return `${ms.toFixed(2)} ms`;
  if (ms < 100) return `${ms.toFixed(1)} ms`;
  return `${Math.round(ms)} ms`;
}
