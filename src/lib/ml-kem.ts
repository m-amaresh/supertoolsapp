import { sha3_256 } from "@noble/hashes/sha3.js";
import { ml_kem768 } from "@noble/post-quantum/ml-kem.js";
import { base64ToBytes, bytesToBase64, bytesToHex, hexToBytes } from "./bytes";

/**
 * ML-KEM (FIPS 203) key generation and key checks, for the ML-KEM-768 key
 * generator and for later post-quantum tools. Key generation comes from
 * @noble/post-quantum; the checks below are this module's own, so a wrong
 * size or a damaged key is caught whatever the library returns.
 *
 * Keys are the raw FIPS 203 byte strings: the encapsulation key `ek` and the
 * expanded decapsulation key `dk`. They are not wrapped in PEM, SPKI or
 * PKCS#8.
 */

/** FIPS 203 §8, Table 2 and Table 3. */
export interface MlKemParameterSet {
  name: string;
  /** Module rank: the number of polynomials in each vector. */
  k: number;
  /** Encapsulation (public) key length in bytes: 384·k + 32. */
  publicKeyBytes: number;
  /** Decapsulation (private) key length in bytes: 768·k + 96. */
  secretKeyBytes: number;
  /** Key-generation seed d ‖ z, in bytes. */
  seedBytes: number;
}

export const ML_KEM_768: Readonly<MlKemParameterSet> = Object.freeze({
  name: "ML-KEM-768",
  k: 3,
  publicKeyBytes: 1184,
  secretKeyBytes: 2400,
  seedBytes: 64,
});

/** The modulus q. Every coefficient in a valid key is below it. */
const Q = 3329;

export type MlKemKeyEncoding = "hex" | "base64";

export type MlKemErrorCode =
  | "seed-length"
  | "random-unavailable"
  | "public-key-length"
  | "public-key-modulus"
  | "secret-key-length"
  | "secret-key-hash"
  | "key-pair-mismatch"
  | "encoding";

export class MlKemError extends Error {
  readonly code: MlKemErrorCode;

  constructor(code: MlKemErrorCode, message: string) {
    super(message);
    this.name = "MlKemError";
    this.code = code;
  }
}

export interface MlKemKeyPair {
  publicKey: Uint8Array;
  secretKey: Uint8Array;
}

export interface MlKemGeneration {
  keyPair: MlKemKeyPair;
  /** Time spent in key generation itself, in milliseconds. */
  durationMs: number;
}

/**
 * Deterministic key generation from a 64-byte seed d ‖ z (FIPS 203
 * ML-KEM.KeyGen_internal), as the NIST ACVP vectors use. Anyone holding the
 * seed can rebuild the private key, so a real seed must be random and kept
 * secret; use `generateMlKem768` for that.
 */
export function mlKem768KeyPairFromSeed(seed: Uint8Array): MlKemKeyPair {
  if (seed.length !== ML_KEM_768.seedBytes) {
    throw new MlKemError(
      "seed-length",
      `An ML-KEM-768 seed is ${ML_KEM_768.seedBytes} bytes, not ${seed.length}.`,
    );
  }
  const { publicKey, secretKey } = ml_kem768.keygen(seed);
  const keyPair = { publicKey, secretKey };
  validateMlKem768KeyPair(keyPair);
  return keyPair;
}

/**
 * A new random key pair. The seed comes from `crypto.getRandomValues` and
 * is zeroed as soon as the keys exist.
 */
export function generateMlKem768(): MlKemGeneration {
  const crypto = globalThis.crypto;
  if (typeof crypto?.getRandomValues !== "function") {
    throw new MlKemError(
      "random-unavailable",
      "This browser has no secure random number generator (crypto.getRandomValues).",
    );
  }
  const seed = crypto.getRandomValues(new Uint8Array(ML_KEM_768.seedBytes));
  try {
    const started = performance.now();
    const { publicKey, secretKey } = ml_kem768.keygen(seed);
    const durationMs = performance.now() - started;
    const keyPair = { publicKey, secretKey };
    validateMlKem768KeyPair(keyPair);
    return { keyPair, durationMs };
  } finally {
    seed.fill(0);
  }
}

/** Zero a private key's bytes once nothing needs them. */
export function wipeMlKemKeyPair(keyPair: MlKemKeyPair): void {
  keyPair.secretKey.fill(0);
}

/**
 * Checks an encapsulation key: its length, and the FIPS 203 §7.2 modulus
 * check that every 12-bit coefficient is below q. Throws `MlKemError`.
 */
export function validateMlKem768PublicKey(publicKey: Uint8Array): void {
  if (publicKey.length !== ML_KEM_768.publicKeyBytes) {
    throw new MlKemError(
      "public-key-length",
      `An ML-KEM-768 public key is ${ML_KEM_768.publicKeyBytes} bytes, not ${publicKey.length}.`,
    );
  }
  // The final 32 bytes are the matrix seed ρ, which has no range to check.
  const encoded = 384 * ML_KEM_768.k;
  for (let i = 0; i < encoded; i += 3) {
    const b0 = publicKey[i];
    const b1 = publicKey[i + 1];
    const b2 = publicKey[i + 2];
    if ((b0 | ((b1 & 0x0f) << 8)) >= Q || ((b1 >> 4) | (b2 << 4)) >= Q) {
      throw new MlKemError(
        "public-key-modulus",
        "This is not a valid ML-KEM-768 public key: a coefficient is out of range.",
      );
    }
  }
}

/**
 * Checks a decapsulation key: its length, the public key it embeds, and the
 * FIPS 203 §7.3 hash check that H(ek) stored in it matches that key.
 * Throws `MlKemError`.
 */
export function validateMlKem768SecretKey(secretKey: Uint8Array): void {
  if (secretKey.length !== ML_KEM_768.secretKeyBytes) {
    throw new MlKemError(
      "secret-key-length",
      `An ML-KEM-768 private key is ${ML_KEM_768.secretKeyBytes} bytes, not ${secretKey.length}.`,
    );
  }
  const publicKey = embeddedPublicKey(secretKey);
  validateMlKem768PublicKey(publicKey);
  const start = 768 * ML_KEM_768.k + 32;
  if (!equalBytes(sha3_256(publicKey), secretKey.subarray(start, start + 32))) {
    throw new MlKemError(
      "secret-key-hash",
      "This is not a valid ML-KEM-768 private key: its public-key hash does not match.",
    );
  }
}

/** Checks both keys, and that the private key belongs to the public key. */
export function validateMlKem768KeyPair(keyPair: MlKemKeyPair): void {
  validateMlKem768PublicKey(keyPair.publicKey);
  validateMlKem768SecretKey(keyPair.secretKey);
  if (!equalBytes(embeddedPublicKey(keyPair.secretKey), keyPair.publicKey)) {
    throw new MlKemError(
      "key-pair-mismatch",
      "The private key does not belong to this public key.",
    );
  }
}

// dk = dk_PKE (384·k) ‖ ek (384·k + 32) ‖ H(ek) (32) ‖ z (32)
function embeddedPublicKey(secretKey: Uint8Array): Uint8Array {
  const start = 384 * ML_KEM_768.k;
  return secretKey.subarray(start, start + ML_KEM_768.publicKeyBytes);
}

function equalBytes(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}

/** Lowercase hex, or standard padded Base64 (RFC 4648 §4). */
export function encodeMlKemKey(
  bytes: Uint8Array,
  encoding: MlKemKeyEncoding,
): string {
  return encoding === "hex" ? bytesToHex(bytes) : bytesToBase64(bytes);
}

/** Longer than any ML-KEM key in either encoding; refused before decoding. */
const MAX_KEY_TEXT = 16 * 1024;

/**
 * Text back to bytes. Whitespace (line breaks from a copied key) is ignored;
 * anything else outside the encoding's alphabet is refused, as is Base64
 * with the wrong padding.
 */
export function decodeMlKemKey(
  text: string,
  encoding: MlKemKeyEncoding,
): Uint8Array {
  if (text.length > MAX_KEY_TEXT) {
    throw new MlKemError(
      "encoding",
      "This is longer than any ML-KEM key; check what was pasted.",
    );
  }
  const compact = text.replace(/\s+/g, "");
  if (encoding === "hex") {
    try {
      return hexToBytes(compact);
    } catch (e) {
      throw new MlKemError(
        "encoding",
        e instanceof Error ? e.message : "Invalid hex",
      );
    }
  }
  if (!/^[A-Za-z0-9+/]*={0,2}$/.test(compact) || compact.length % 4 !== 0) {
    throw new MlKemError(
      "encoding",
      "Base64 input must use A–Z, a–z, 0–9, + and / with = padding.",
    );
  }
  return base64ToBytes(compact);
}

/** Decodes and checks an encapsulation key. Throws `MlKemError`. */
export function parseMlKem768PublicKey(
  text: string,
  encoding: MlKemKeyEncoding,
): Uint8Array {
  const bytes = decodeMlKemKey(text, encoding);
  validateMlKem768PublicKey(bytes);
  return bytes;
}

/** Decodes and checks a decapsulation key. Throws `MlKemError`. */
export function parseMlKem768SecretKey(
  text: string,
  encoding: MlKemKeyEncoding,
): Uint8Array {
  const bytes = decodeMlKemKey(text, encoding);
  validateMlKem768SecretKey(bytes);
  return bytes;
}

/** "0.42 ms", "3.1 ms", "120 ms": enough digits to compare runs. */
export function formatDurationMs(ms: number): string {
  if (!Number.isFinite(ms) || ms < 0) return "—";
  if (ms < 1) return `${ms.toFixed(2)} ms`;
  if (ms < 100) return `${ms.toFixed(1)} ms`;
  return `${Math.round(ms)} ms`;
}
