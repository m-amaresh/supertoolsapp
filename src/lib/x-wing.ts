import { ml_kem768_x25519 } from "@noble/post-quantum/hybrid.js";
import { ML_KEM_768, MlKemError, validateMlKemPublicKey } from "./ml-kem";
import {
  byteCount,
  decodePqcForLength,
  type PqcEncoding,
} from "./pqc-encoding";

/**
 * X-Wing (draft-connolly-cfrg-xwing-kem, an IETF draft): a hybrid KEM that
 * combines ML-KEM-768 with X25519, so the shared secret stays safe while
 * either part holds. From @noble/post-quantum's ml_kem768_x25519, checked
 * against the draft's test vectors.
 *
 * Wire formats (draft §5):
 * - public key  = ML-KEM-768 encapsulation key (1,184) ‖ X25519 public key (32)
 * - ciphertext  = ML-KEM-768 ciphertext (1,088) ‖ X25519 ephemeral key (32)
 * - private key = the 32-byte seed both component keys are derived from
 * - shared secret: 32 bytes, SHA3-256 over both component secrets, the
 *   X25519 ciphertext and public key, and a fixed label.
 */

export const X_WING = Object.freeze({
  name: "X-Wing",
  publicKeyBytes: 1216,
  secretKeyBytes: 32,
  ciphertextBytes: 1120,
  sharedSecretBytes: 32,
  /** Encapsulation randomness: 32 for ML-KEM, 32 for the X25519 key. */
  encapsulationSeedBytes: 64,
  mlKemPublicKeyBytes: 1184,
  mlKemCiphertextBytes: 1088,
  x25519Bytes: 32,
});

export type XWingErrorCode =
  | "random-unavailable"
  | "seed-length"
  | "public-key-length"
  | "public-key-modulus"
  | "secret-key-length"
  | "ciphertext-length"
  | "encoding";

export class XWingError extends Error {
  readonly code: XWingErrorCode;

  constructor(code: XWingErrorCode, message: string) {
    super(message);
    this.name = "XWingError";
    this.code = code;
  }
}

export interface XWingKeyPair {
  publicKey: Uint8Array;
  secretKey: Uint8Array;
}

function randomBytes(length: number): Uint8Array {
  const crypto = globalThis.crypto;
  if (typeof crypto?.getRandomValues !== "function") {
    throw new XWingError(
      "random-unavailable",
      "This browser has no secure random number generator (crypto.getRandomValues).",
    );
  }
  return crypto.getRandomValues(new Uint8Array(length));
}

function checkLength(
  code: "public-key-length" | "secret-key-length" | "ciphertext-length",
  what: string,
  expected: number,
  actual: number,
) {
  if (actual !== expected) {
    throw new XWingError(
      code,
      `An X-Wing ${what} is ${byteCount(expected)}, not ${actual.toLocaleString("en-US")}.`,
    );
  }
}

/**
 * Checks a public key: its length, and the FIPS 203 modulus check on its
 * ML-KEM-768 part. Any 32 bytes are an X25519 key, so that part has no
 * check. Throws `XWingError`.
 */
export function validateXWingPublicKey(publicKey: Uint8Array): void {
  checkLength(
    "public-key-length",
    "public key",
    X_WING.publicKeyBytes,
    publicKey.length,
  );
  try {
    validateMlKemPublicKey(ML_KEM_768, xWingPublicKeyParts(publicKey).mlKem);
  } catch (e) {
    if (e instanceof MlKemError) {
      throw new XWingError(
        "public-key-modulus",
        "This is not a valid X-Wing public key: its ML-KEM-768 part has a coefficient out of range.",
      );
    }
    throw e;
  }
}

/** The ML-KEM-768 and X25519 parts of a public key (views, not copies). */
export function xWingPublicKeyParts(publicKey: Uint8Array): {
  mlKem: Uint8Array;
  x25519: Uint8Array;
} {
  return {
    mlKem: publicKey.subarray(0, X_WING.mlKemPublicKeyBytes),
    x25519: publicKey.subarray(X_WING.mlKemPublicKeyBytes),
  };
}

/** The ML-KEM-768 and X25519 parts of a ciphertext (views, not copies). */
export function xWingCiphertextParts(cipherText: Uint8Array): {
  mlKem: Uint8Array;
  x25519: Uint8Array;
} {
  return {
    mlKem: cipherText.subarray(0, X_WING.mlKemCiphertextBytes),
    x25519: cipherText.subarray(X_WING.mlKemCiphertextBytes),
  };
}

/** The key pair a 32-byte seed derives (the seed is the private key). */
export function xWingKeyPairFromSeed(seed: Uint8Array): XWingKeyPair {
  if (seed.length !== X_WING.secretKeyBytes) {
    throw new XWingError(
      "seed-length",
      `An X-Wing seed is ${byteCount(X_WING.secretKeyBytes)}, not ${seed.length}.`,
    );
  }
  const { publicKey, secretKey } = ml_kem768_x25519.keygen(seed);
  return { publicKey, secretKey };
}

/** A new random key pair; the random seed is the private key. */
export function generateXWing(): { keyPair: XWingKeyPair; durationMs: number } {
  const seed = randomBytes(X_WING.secretKeyBytes);
  try {
    const started = performance.now();
    const keyPair = xWingKeyPairFromSeed(seed);
    return { keyPair, durationMs: performance.now() - started };
  } finally {
    seed.fill(0);
  }
}

/** Zero a private key's bytes once nothing needs them. */
export function wipeXWingKeyPair(keyPair: XWingKeyPair): void {
  keyPair.secretKey.fill(0);
}

export interface XWingEncapsulation {
  cipherText: Uint8Array;
  sharedSecret: Uint8Array;
}

/**
 * Deterministic encapsulation with caller-chosen 64-byte randomness, as
 * the draft's test vectors use. Anyone who knows it can compute the
 * secret; use `encapsulateXWing` for real use.
 */
export function xWingEncapsulateWithRandomness(
  publicKey: Uint8Array,
  randomness: Uint8Array,
): XWingEncapsulation {
  validateXWingPublicKey(publicKey);
  if (randomness.length !== X_WING.encapsulationSeedBytes) {
    throw new XWingError(
      "seed-length",
      `X-Wing encapsulation randomness is ${byteCount(X_WING.encapsulationSeedBytes)}, not ${randomness.length}.`,
    );
  }
  const { cipherText, sharedSecret } = ml_kem768_x25519.encapsulate(
    publicKey,
    randomness,
  );
  return { cipherText, sharedSecret };
}

/**
 * Encapsulates a fresh shared secret to a public key, checked first. The
 * 64 bytes of randomness come from `crypto.getRandomValues` and are zeroed
 * afterwards.
 */
export function encapsulateXWing(
  publicKey: Uint8Array,
): XWingEncapsulation & { durationMs: number } {
  validateXWingPublicKey(publicKey);
  const randomness = randomBytes(X_WING.encapsulationSeedBytes);
  try {
    const started = performance.now();
    const result = xWingEncapsulateWithRandomness(publicKey, randomness);
    return { ...result, durationMs: performance.now() - started };
  } finally {
    randomness.fill(0);
  }
}

/**
 * Recovers the shared secret from a ciphertext with the private key.
 * Never says whether the ciphertext was genuine: a changed ciphertext of
 * the right length still decapsulates, to an unrelated secret (ML-KEM's
 * implicit rejection, and X25519 never fails either).
 */
export function decapsulateXWing(
  cipherText: Uint8Array,
  secretKey: Uint8Array,
): { sharedSecret: Uint8Array; durationMs: number } {
  checkLength(
    "ciphertext-length",
    "ciphertext",
    X_WING.ciphertextBytes,
    cipherText.length,
  );
  checkLength(
    "secret-key-length",
    "private key",
    X_WING.secretKeyBytes,
    secretKey.length,
  );
  const started = performance.now();
  const sharedSecret = ml_kem768_x25519.decapsulate(cipherText, secretKey);
  return { sharedSecret, durationMs: performance.now() - started };
}

export type XWingValueKind = "publicKey" | "secretKey" | "ciphertext";

const KIND_NAMES: Record<XWingValueKind, string> = {
  publicKey: "public key",
  secretKey: "private key",
  ciphertext: "ciphertext",
};

const KIND_BYTES: Record<XWingValueKind, number> = {
  publicKey: X_WING.publicKeyBytes,
  secretKey: X_WING.secretKeyBytes,
  ciphertext: X_WING.ciphertextBytes,
};

const KIND_CODES = {
  publicKey: "public-key-length",
  secretKey: "secret-key-length",
  ciphertext: "ciphertext-length",
} as const;

/** The most text a field takes: well over the largest value. */
export const MAX_X_WING_INPUT_CHARS = 16 * 1024;

/**
 * Pasted text to bytes, as hex or Base64, whichever gives this kind of
 * value's length. Throws `XWingError`.
 */
export function decodeXWingInput(
  kind: XWingValueKind,
  text: string,
): { bytes: Uint8Array; encoding: PqcEncoding; ambiguous: boolean } {
  if (text.length > MAX_X_WING_INPUT_CHARS) {
    throw new XWingError(
      "encoding",
      "This is longer than any X-Wing value; check what was pasted.",
    );
  }
  const expected = KIND_BYTES[kind];
  const decoded = decodePqcForLength(text, expected);
  if (decoded.state === "match") {
    const { bytes, encoding, ambiguous } = decoded;
    return { bytes, encoding, ambiguous };
  }
  if (decoded.state === "neither") {
    throw new XWingError(
      "encoding",
      `This is neither hex nor Base64. Paste the ${KIND_NAMES[kind]} as one or the other.`,
    );
  }
  throw new XWingError(
    KIND_CODES[kind],
    `An X-Wing ${KIND_NAMES[kind]} is ${byteCount(expected)}; this is ${byteCount(decoded.found)} as ${decoded.encoding === "hex" ? "hex" : "Base64"}.`,
  );
}

/**
 * Whether text in a public-key or ciphertext field decodes to exactly a
 * private key's 32 bytes, so it can be flagged and dropped on leaving.
 * The decoded bytes are zeroed.
 */
export function looksLikeXWingPrivateKey(text: string): boolean {
  if (!text.trim()) return false;
  const decoded = decodePqcForLength(text, X_WING.secretKeyBytes);
  if (decoded.state !== "match") return false;
  decoded.bytes.fill(0);
  return !decoded.ambiguous;
}

/** What a key or ciphertext field holds, for the line under it. */
export type XWingInspection =
  | { state: "empty" }
  | {
      state: "valid";
      encoding: PqcEncoding;
      ambiguous: boolean;
      size: number;
    }
  | { state: "invalid"; message: string; privateKeyHere: boolean };

/**
 * Checks a field as it is typed. A private key in the public key or
 * ciphertext field is named as one. Decoded bytes are zeroed before this
 * returns, so only sizes and the encoding leave it.
 */
export function inspectXWingInput(
  kind: XWingValueKind,
  text: string,
): XWingInspection {
  if (!text.trim()) return { state: "empty" };
  let bytes: Uint8Array | undefined;
  try {
    const decoded = decodeXWingInput(kind, text);
    bytes = decoded.bytes;
    if (kind === "publicKey") validateXWingPublicKey(bytes);
    return {
      state: "valid",
      encoding: decoded.encoding,
      ambiguous: decoded.ambiguous,
      size: bytes.length,
    };
  } catch (e) {
    if (!(e instanceof XWingError)) throw e;
    return {
      state: "invalid",
      message: e.message,
      privateKeyHere: kind !== "secretKey" && looksLikeXWingPrivateKey(text),
    };
  } finally {
    bytes?.fill(0);
  }
}
