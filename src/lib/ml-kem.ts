import { sha3_256 } from "@noble/hashes/sha3.js";
import {
  ml_kem512,
  ml_kem768,
  ml_kem1024,
} from "@noble/post-quantum/ml-kem.js";
import { base64ToBytes, bytesToBase64, bytesToHex, hexToBytes } from "./bytes";

/**
 * ML-KEM (FIPS 203) key generation, encapsulation, decapsulation and input
 * checks for all three parameter sets, shared by the post-quantum tools.
 * The cryptography comes from @noble/post-quantum. The checks are this
 * module's own: the FIPS 203 input checks (sizes, the public-key modulus
 * check, the private-key hash check) plus a match between a private key and
 * the public key it embeds. They catch wrong sizes and most damage, but they
 * do not prove a key pair works: a private key whose secret part was altered
 * still passes them.
 *
 * Keys are the raw FIPS 203 byte strings: the encapsulation key `ek` and the
 * expanded decapsulation key `dk`. They are not wrapped in PEM, SPKI or
 * PKCS#8.
 */

export type MlKemParameterSetName = "ML-KEM-512" | "ML-KEM-768" | "ML-KEM-1024";

/** FIPS 203 §8, Table 2 and Table 3. */
export interface MlKemParameterSet {
  name: MlKemParameterSetName;
  /** Module rank: the number of polynomials in each vector. */
  k: number;
  /** NIST security category: 1, 3 or 5 (AES-128, -192, -256 key search). */
  securityCategory: 1 | 3 | 5;
  /** Encapsulation (public) key length in bytes: 384·k + 32. */
  publicKeyBytes: number;
  /** Decapsulation (private) key length in bytes: 768·k + 96. */
  secretKeyBytes: number;
  /** Ciphertext length in bytes. */
  ciphertextBytes: number;
  /** Shared secret length in bytes. */
  sharedSecretBytes: number;
  /** Key-generation seed d ‖ z, in bytes. */
  seedBytes: number;
}

export const ML_KEM_512: Readonly<MlKemParameterSet> = Object.freeze({
  name: "ML-KEM-512",
  k: 2,
  securityCategory: 1,
  publicKeyBytes: 800,
  secretKeyBytes: 1632,
  ciphertextBytes: 768,
  sharedSecretBytes: 32,
  seedBytes: 64,
});

export const ML_KEM_768: Readonly<MlKemParameterSet> = Object.freeze({
  name: "ML-KEM-768",
  k: 3,
  securityCategory: 3,
  publicKeyBytes: 1184,
  secretKeyBytes: 2400,
  ciphertextBytes: 1088,
  sharedSecretBytes: 32,
  seedBytes: 64,
});

export const ML_KEM_1024: Readonly<MlKemParameterSet> = Object.freeze({
  name: "ML-KEM-1024",
  k: 4,
  securityCategory: 5,
  publicKeyBytes: 1568,
  secretKeyBytes: 3168,
  ciphertextBytes: 1568,
  sharedSecretBytes: 32,
  seedBytes: 64,
});

/** Smallest first. */
export const ML_KEM_PARAMETER_SETS: readonly Readonly<MlKemParameterSet>[] =
  Object.freeze([ML_KEM_512, ML_KEM_768, ML_KEM_1024]);

const IMPLEMENTATIONS = {
  "ML-KEM-512": ml_kem512,
  "ML-KEM-768": ml_kem768,
  "ML-KEM-1024": ml_kem1024,
} as const;

export function mlKemParameterSet(
  name: MlKemParameterSetName,
): Readonly<MlKemParameterSet> {
  const params = ML_KEM_PARAMETER_SETS.find((set) => set.name === name);
  if (!params) throw new Error(`Unknown ML-KEM parameter set: ${name}`);
  return params;
}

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
  | "ciphertext-length"
  | "message-length"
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
 * secret; use `generateMlKem` for that.
 */
export function mlKemKeyPairFromSeed(
  params: MlKemParameterSet,
  seed: Uint8Array,
): MlKemKeyPair {
  if (seed.length !== params.seedBytes) {
    throw new MlKemError(
      "seed-length",
      `An ${params.name} seed is ${params.seedBytes} bytes, not ${seed.length}.`,
    );
  }
  const { publicKey, secretKey } = IMPLEMENTATIONS[params.name].keygen(seed);
  const keyPair = { publicKey, secretKey };
  checkNewKeyPair(params, keyPair);
  return keyPair;
}

/** The checks on a key pair just made; a pair that fails is wiped first. */
function checkNewKeyPair(params: MlKemParameterSet, keyPair: MlKemKeyPair) {
  try {
    validateMlKemKeyPair(params, keyPair);
  } catch (e) {
    wipeMlKemKeyPair(keyPair);
    throw e;
  }
}

/**
 * A new random key pair. The seed comes from `crypto.getRandomValues` and
 * is zeroed as soon as the keys exist.
 */
export function generateMlKem(params: MlKemParameterSet): MlKemGeneration {
  const crypto = globalThis.crypto;
  if (typeof crypto?.getRandomValues !== "function") {
    throw new MlKemError(
      "random-unavailable",
      "This browser has no secure random number generator (crypto.getRandomValues).",
    );
  }
  const seed = crypto.getRandomValues(new Uint8Array(params.seedBytes));
  try {
    const started = performance.now();
    const { publicKey, secretKey } = IMPLEMENTATIONS[params.name].keygen(seed);
    const durationMs = performance.now() - started;
    const keyPair = { publicKey, secretKey };
    checkNewKeyPair(params, keyPair);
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
export function validateMlKemPublicKey(
  params: MlKemParameterSet,
  publicKey: Uint8Array,
): void {
  if (publicKey.length !== params.publicKeyBytes) {
    throw new MlKemError(
      "public-key-length",
      `An ${params.name} public key is ${byteCount(params.publicKeyBytes)}, not ${publicKey.length.toLocaleString("en-US")}.`,
    );
  }
  // The final 32 bytes are the matrix seed ρ, which has no range to check.
  const encoded = 384 * params.k;
  for (let i = 0; i < encoded; i += 3) {
    const b0 = publicKey[i];
    const b1 = publicKey[i + 1];
    const b2 = publicKey[i + 2];
    if ((b0 | ((b1 & 0x0f) << 8)) >= Q || ((b1 >> 4) | (b2 << 4)) >= Q) {
      throw new MlKemError(
        "public-key-modulus",
        `This is not a valid ${params.name} public key: a coefficient is out of range.`,
      );
    }
  }
}

/**
 * Checks a decapsulation key: its length, the public key it embeds, and the
 * FIPS 203 §7.3 hash check that H(ek) stored in it matches that key.
 * Throws `MlKemError`.
 */
export function validateMlKemSecretKey(
  params: MlKemParameterSet,
  secretKey: Uint8Array,
): void {
  if (secretKey.length !== params.secretKeyBytes) {
    throw new MlKemError(
      "secret-key-length",
      `An ${params.name} private key is ${byteCount(params.secretKeyBytes)}, not ${secretKey.length.toLocaleString("en-US")}.`,
    );
  }
  const publicKey = embeddedPublicKey(params, secretKey);
  validateMlKemPublicKey(params, publicKey);
  const start = 768 * params.k + 32;
  if (!equalBytes(sha3_256(publicKey), secretKey.subarray(start, start + 32))) {
    throw new MlKemError(
      "secret-key-hash",
      `This is not a valid ${params.name} private key: its public-key hash does not match.`,
    );
  }
}

/**
 * The FIPS 203 checks on both keys, and that the public key embedded in the
 * private key is this public key. Structural only: it does not prove the
 * secret part of the private key matches (that needs a round trip).
 */
export function validateMlKemKeyPair(
  params: MlKemParameterSet,
  keyPair: MlKemKeyPair,
): void {
  validateMlKemPublicKey(params, keyPair.publicKey);
  validateMlKemSecretKey(params, keyPair.secretKey);
  if (
    !equalBytes(embeddedPublicKey(params, keyPair.secretKey), keyPair.publicKey)
  ) {
    throw new MlKemError(
      "key-pair-mismatch",
      "The private key does not belong to this public key.",
    );
  }
}

/**
 * The public key stored inside a private key, after checking the private
 * key. A copy, so wiping the private key leaves it intact.
 */
export function mlKemPublicKeyFromSecretKey(
  params: MlKemParameterSet,
  secretKey: Uint8Array,
): Uint8Array {
  validateMlKemSecretKey(params, secretKey);
  // Uint8Array.from, not slice(): a Node Buffer's slice() is a view.
  return Uint8Array.from(embeddedPublicKey(params, secretKey));
}

/** Checks a ciphertext's length, the only check FIPS 203 defines for it. */
export function validateMlKemCiphertext(
  params: MlKemParameterSet,
  cipherText: Uint8Array,
): void {
  if (cipherText.length !== params.ciphertextBytes) {
    throw new MlKemError(
      "ciphertext-length",
      `An ${params.name} ciphertext is ${byteCount(params.ciphertextBytes)}, not ${cipherText.length.toLocaleString("en-US")}.`,
    );
  }
}

export type MlKemValueKind = "publicKey" | "secretKey" | "ciphertext";

const LENGTH_FIELD = {
  publicKey: "publicKeyBytes",
  secretKey: "secretKeyBytes",
  ciphertext: "ciphertextBytes",
} as const;

export interface MlKemEncapsulation {
  cipherText: Uint8Array;
  sharedSecret: Uint8Array;
}

export interface MlKemTimedEncapsulation extends MlKemEncapsulation {
  /** Time spent in encapsulation itself, in milliseconds. */
  durationMs: number;
}

/**
 * Deterministic encapsulation with a caller-chosen 32-byte message m (FIPS
 * 203 ML-KEM.Encaps_internal), as the NIST ACVP vectors use. Anyone who
 * knows m can compute the shared secret, so a real m must be random; use
 * `encapsulateMlKem` for that.
 */
export function mlKemEncapsulateWithMessage(
  params: MlKemParameterSet,
  publicKey: Uint8Array,
  message: Uint8Array,
): MlKemEncapsulation {
  if (message.length !== 32) {
    throw new MlKemError(
      "message-length",
      `An ML-KEM encapsulation message is 32 bytes, not ${message.length}.`,
    );
  }
  validateMlKemPublicKey(params, publicKey);
  const { cipherText, sharedSecret } = IMPLEMENTATIONS[params.name].encapsulate(
    publicKey,
    message,
  );
  return { cipherText, sharedSecret };
}

/**
 * Encapsulates a fresh shared secret to a public key. The public key is
 * checked first (FIPS 203 §7.2); the 32-byte message comes from
 * `crypto.getRandomValues` and is zeroed afterwards.
 */
export function encapsulateMlKem(
  params: MlKemParameterSet,
  publicKey: Uint8Array,
): MlKemTimedEncapsulation {
  validateMlKemPublicKey(params, publicKey);
  const crypto = globalThis.crypto;
  if (typeof crypto?.getRandomValues !== "function") {
    throw new MlKemError(
      "random-unavailable",
      "This browser has no secure random number generator (crypto.getRandomValues).",
    );
  }
  const message = crypto.getRandomValues(new Uint8Array(32));
  try {
    const started = performance.now();
    const { cipherText, sharedSecret } = IMPLEMENTATIONS[
      params.name
    ].encapsulate(publicKey, message);
    const durationMs = performance.now() - started;
    return { cipherText, sharedSecret, durationMs };
  } finally {
    message.fill(0);
  }
}

export interface MlKemDecapsulation {
  sharedSecret: Uint8Array;
  /** Time spent in decapsulation itself, in milliseconds. */
  durationMs: number;
}

/**
 * Recovers the shared secret from a ciphertext with a private key, after
 * the FIPS 203 §7.3 checks (ciphertext length, private-key length and hash).
 *
 * This never says whether the ciphertext was genuine. ML-KEM uses implicit
 * rejection: a ciphertext of the right length that was altered, or made for
 * another key, still decapsulates, to a pseudorandom secret unrelated to the
 * sender's. Only comparing secrets shows that both sides agree.
 */
export function decapsulateMlKem(
  params: MlKemParameterSet,
  cipherText: Uint8Array,
  secretKey: Uint8Array,
): MlKemDecapsulation {
  validateMlKemCiphertext(params, cipherText);
  validateMlKemSecretKey(params, secretKey);
  const started = performance.now();
  const sharedSecret = IMPLEMENTATIONS[params.name].decapsulate(
    cipherText,
    secretKey,
  );
  return { sharedSecret, durationMs: performance.now() - started };
}

/**
 * A copy of a ciphertext with the lowest bit of one byte flipped, as a
 * faulty channel or an attacker might change it in transit. The original
 * is left as it is.
 */
export function tamperMlKemCiphertext(
  cipherText: Uint8Array,
  index: number,
): Uint8Array {
  if (!Number.isSafeInteger(index) || index < 0 || index >= cipherText.length) {
    throw new RangeError(
      `Byte ${index} is outside a ${byteCount(cipherText.length)} ciphertext.`,
    );
  }
  const changed = Uint8Array.from(cipherText);
  changed[index] ^= 0x01;
  return changed;
}

/**
 * The positions where two byte strings differ, or null when their lengths
 * differ and positions cannot be compared.
 */
export function differingBytes(a: Uint8Array, b: Uint8Array): number[] | null {
  if (a.length !== b.length) return null;
  const positions: number[] = [];
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) positions.push(i);
  return positions;
}

/**
 * Whether two shared secrets are the same, compared in constant time for
 * equal lengths. Agreement only: it does not show who made the ciphertext.
 */
export function mlKemSecretsMatch(a: Uint8Array, b: Uint8Array): boolean {
  return equalBytes(a, b);
}

// dk = dk_PKE (384·k) ‖ ek (384·k + 32) ‖ H(ek) (32) ‖ z (32)
function embeddedPublicKey(
  params: MlKemParameterSet,
  secretKey: Uint8Array,
): Uint8Array {
  const start = 384 * params.k;
  return secretKey.subarray(start, start + params.publicKeyBytes);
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

/**
 * The most text a key or ciphertext field takes: well over the longest
 * ML-KEM value (a 3,168-byte private key is 6,336 hex digits), and refused
 * before decoding.
 */
export const MAX_ML_KEM_INPUT_CHARS = 16 * 1024;

/**
 * Text back to bytes. Whitespace (line breaks from a copied key) is ignored;
 * anything else outside the encoding's alphabet is refused, as is Base64
 * with the wrong padding.
 */
export function decodeMlKemKey(
  text: string,
  encoding: MlKemKeyEncoding,
): Uint8Array {
  if (text.length > MAX_ML_KEM_INPUT_CHARS) {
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
  const bytes = base64ToBytes(compact);
  // Strict (RFC 4648 §3.5): refuse non-zero bits in the final character's
  // unused padding, which atob ignores, so one value has one spelling.
  if (bytesToBase64(bytes) !== compact) {
    bytes.fill(0);
    throw new MlKemError(
      "encoding",
      "This Base64 is not canonical: its last character has stray bits.",
    );
  }
  return bytes;
}

const KIND_NAMES: Record<MlKemValueKind, string> = {
  publicKey: "public key",
  secretKey: "private key",
  ciphertext: "ciphertext",
};

const KIND_LENGTH_CODES = {
  publicKey: "public-key-length",
  secretKey: "secret-key-length",
  ciphertext: "ciphertext-length",
} as const;

export interface MlKemDecodedInput {
  bytes: Uint8Array;
  encoding: MlKemKeyEncoding;
  /**
   * The text was all hex digits but only its Base64 reading has the right
   * length: possibly hex that is too short, so say how it was read.
   */
  ambiguous: boolean;
}

/**
 * Pasted text to bytes, taking hex or Base64, whichever gives the length
 * this kind of value has in this parameter set. A complete value is never
 * ambiguous: n bytes are 2n hex digits, and those digits read as Base64 are
 * 1.5n bytes. Truncated hex can be, since hex digits are also Base64; the
 * result's `ambiguous` flag marks that case.
 * Throws `MlKemError` with the length found, so the message can say what
 * was pasted.
 */
export function decodeMlKemInput(
  params: MlKemParameterSet,
  kind: MlKemValueKind,
  text: string,
): MlKemDecodedInput {
  if (text.length > MAX_ML_KEM_INPUT_CHARS) {
    throw new MlKemError(
      "encoding",
      "This is longer than any ML-KEM key; check what was pasted.",
    );
  }
  const expected = params[LENGTH_FIELD[kind]];
  const attempts: MlKemDecodedInput[] = [];
  for (const encoding of ["hex", "base64"] as const) {
    try {
      const bytes = decodeMlKemKey(text, encoding);
      attempts.push({ bytes, encoding, ambiguous: false });
    } catch {
      // Not this encoding.
    }
  }
  const hexOnly = /^[0-9a-fA-F]*$/.test(text.replace(/\s+/g, ""));
  const match = attempts.find((a) => a.bytes.length === expected);
  for (const other of attempts) if (other !== match) other.bytes.fill(0);
  if (match) {
    match.ambiguous = hexOnly && match.encoding === "base64";
    return match;
  }
  if (attempts.length === 0) {
    throw new MlKemError(
      "encoding",
      `This is neither hex nor Base64. Paste the ${KIND_NAMES[kind]} as one or the other.`,
    );
  }
  // Hex-only text is hex; anything else decoded only as Base64.
  const found = attempts[0].bytes.length;
  throw new MlKemError(
    KIND_LENGTH_CODES[kind],
    `An ${params.name} ${KIND_NAMES[kind]} is ${byteCount(expected)}; this is ${byteCount(found)} as ${attempts[0].encoding === "hex" ? "hex" : "Base64"}.`,
  );
}

export type MlKemInputInspection =
  | { state: "empty" }
  | {
      state: "valid";
      encoding: MlKemKeyEncoding;
      /** See `MlKemDecodedInput.ambiguous`. */
      ambiguous: boolean;
      /**
       * The value's bytes for a public key or ciphertext. For a private key,
       * the public key inside it: the private key's own bytes are zeroed
       * as soon as they are checked.
       */
      bytes: Uint8Array;
    }
  | {
      state: "invalid";
      error: MlKemError;
      /** Another parameter set this value's length belongs to, if any. */
      otherSet?: Readonly<MlKemParameterSet>;
      /**
       * Set when a public-key or ciphertext field holds text the size of a
       * private key: the parameter set it would be a private key of.
       */
      privateKeySet?: Readonly<MlKemParameterSet>;
    };

/** Everything a key or ciphertext field can say about its text. */
export function inspectMlKemInput(
  params: MlKemParameterSet,
  kind: MlKemValueKind,
  text: string,
): MlKemInputInspection {
  if (!text.trim()) return { state: "empty" };
  let decoded: MlKemDecodedInput | undefined;
  try {
    decoded = decodeMlKemInput(params, kind, text);
    if (kind === "publicKey") validateMlKemPublicKey(params, decoded.bytes);
    if (kind === "ciphertext") validateMlKemCiphertext(params, decoded.bytes);
    if (kind === "secretKey") {
      const publicKey = mlKemPublicKeyFromSecretKey(params, decoded.bytes);
      decoded.bytes.fill(0);
      return {
        state: "valid",
        encoding: decoded.encoding,
        ambiguous: decoded.ambiguous,
        bytes: publicKey,
      };
    }
    return {
      state: "valid",
      encoding: decoded.encoding,
      ambiguous: decoded.ambiguous,
      bytes: decoded.bytes,
    };
  } catch (e) {
    if (kind === "secretKey") decoded?.bytes.fill(0);
    if (!(e instanceof MlKemError)) throw e;
    return {
      state: "invalid",
      error: e,
      otherSet: otherSetFor(params, kind, text),
      privateKeySet:
        kind === "secretKey" ? undefined : mlKemPrivateKeySetFor(text),
    };
  }
}

/**
 * The parameter set whose private key has this text's decoded size, if any,
 * so a private key pasted into the wrong field can be named and dropped.
 * The decoded bytes are zeroed before returning.
 */
export function mlKemPrivateKeySetFor(
  text: string,
): Readonly<MlKemParameterSet> | undefined {
  if (!text.trim()) return undefined;
  for (const params of ML_KEM_PARAMETER_SETS) {
    try {
      const decoded = decodeMlKemInput(params, "secretKey", text);
      decoded.bytes.fill(0);
      // Hex that fits only when read as Base64 is something else: a
      // 1,088-byte ciphertext in hex reads as 1,632 bytes of Base64.
      if (!decoded.ambiguous) return params;
    } catch {
      // Not this set's private-key size.
    }
  }
  return undefined;
}

function otherSetFor(
  params: MlKemParameterSet,
  kind: MlKemValueKind,
  text: string,
): Readonly<MlKemParameterSet> | undefined {
  for (const other of ML_KEM_PARAMETER_SETS) {
    if (other === params) continue;
    try {
      decodeMlKemInput(other, kind, text).bytes.fill(0);
      return other;
    } catch {
      // Not this one either.
    }
  }
  return undefined;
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
