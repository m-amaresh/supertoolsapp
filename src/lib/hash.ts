import type { CHash } from "@noble/hashes/utils.js";
import {
  base64ToBase64Url,
  bytesToBase64,
  bytesToHex,
  textToBytes,
} from "./bytes";

export type HashAlgorithm =
  "MD5" | "SHA-1" | "SHA-256" | "SHA-512" | "SHA3-256";
export type HashTextEncoding = "utf8" | "latin1" | "hex";
export type HashOutputEncoding = "hex" | "base64" | "base64url";

interface HashOptions {
  inputEncoding?: HashTextEncoding;
  outputEncoding?: HashOutputEncoding;
}

interface HmacOptions {
  inputEncoding?: HashTextEncoding;
  keyEncoding?: HashTextEncoding;
  outputEncoding?: HashOutputEncoding;
}

interface ByteHashOptions {
  outputEncoding?: HashOutputEncoding;
}

interface ByteHmacOptions {
  keyEncoding?: HashTextEncoding;
  outputEncoding?: HashOutputEncoding;
}

/** Hash this much between breaks, so a large file never freezes the page. */
const CHUNK_BYTES = 256 * 1024;

interface Hasher {
  update(bytes: Uint8Array): unknown;
  digest(): Uint8Array;
}

/** Loaded on first use; the browser keeps the modules from then on. */
async function loadHash(algorithm: HashAlgorithm): Promise<CHash> {
  switch (algorithm) {
    case "MD5":
      return (await import("@noble/hashes/legacy.js")).md5;
    case "SHA-1":
      return (await import("@noble/hashes/legacy.js")).sha1;
    case "SHA-256":
      return (await import("@noble/hashes/sha2.js")).sha256;
    case "SHA-512":
      return (await import("@noble/hashes/sha2.js")).sha512;
    case "SHA3-256":
      return (await import("@noble/hashes/sha3.js")).sha3_256;
  }
}

async function digestInChunks(
  hasher: Hasher,
  bytes: Uint8Array,
): Promise<Uint8Array> {
  for (let i = 0; i < bytes.length; i += CHUNK_BYTES) {
    if (i > 0) await new Promise<void>((resolve) => setTimeout(resolve, 0));
    hasher.update(bytes.subarray(i, i + CHUNK_BYTES));
  }
  return hasher.digest();
}

function encodeDigest(
  bytes: Uint8Array,
  outputEncoding: HashOutputEncoding,
): string {
  if (outputEncoding === "hex") {
    return bytesToHex(bytes);
  }

  const base64 = bytesToBase64(bytes);
  if (outputEncoding === "base64") return base64;

  return base64ToBase64Url(base64);
}

// Text entry points encode once and delegate to the byte versions, so the two
// paths cannot drift. An encoding error (e.g. "€" as Latin-1) rejects the
// whole call rather than surfacing as a per-algorithm "unavailable".
export async function generateHash(
  input: string,
  algorithm: HashAlgorithm,
  options: HashOptions = {},
): Promise<string> {
  const { inputEncoding = "utf8", outputEncoding = "hex" } = options;
  return generateHashFromBytes(textToBytes(input, inputEncoding), algorithm, {
    outputEncoding,
  });
}

// Collect results from Promise.allSettled into a record keyed by algorithm,
// substituting a fallback string for any rejected promise. Only failures of
// loading the hash library reach here: input and key decoding happen first.
async function settleAllAlgorithms<A extends HashAlgorithm>(
  algorithms: readonly A[],
  run: (algorithm: A) => Promise<string>,
): Promise<Record<A, string>> {
  const results = await Promise.allSettled(algorithms.map(run));
  const output = {} as Record<A, string>;
  for (let i = 0; i < algorithms.length; i++) {
    const result = results[i];
    output[algorithms[i]] =
      result.status === "fulfilled"
        ? result.value
        : "Unavailable in this browser/context";
  }
  return output;
}

export async function generateAllHashes(
  input: string,
  options: HashOptions = {},
): Promise<Record<HashAlgorithm, string>> {
  const { inputEncoding = "utf8", outputEncoding = "hex" } = options;
  return generateAllHashesFromBytes(textToBytes(input, inputEncoding), {
    outputEncoding,
  });
}

async function generateHashFromBytes(
  inputBytes: Uint8Array,
  algorithm: HashAlgorithm,
  options: ByteHashOptions = {},
): Promise<string> {
  const { outputEncoding = "hex" } = options;

  const hash = await loadHash(algorithm);
  return encodeDigest(
    await digestInChunks(hash.create(), inputBytes),
    outputEncoding,
  );
}

export async function generateAllHashesFromBytes(
  inputBytes: Uint8Array,
  options: ByteHashOptions = {},
): Promise<Record<HashAlgorithm, string>> {
  return settleAllAlgorithms(hashAlgorithms, (algorithm) =>
    generateHashFromBytes(inputBytes, algorithm, options),
  );
}

export async function generateHmac(
  input: string,
  key: string,
  algorithm: HashAlgorithm,
  options: HmacOptions = {},
): Promise<string> {
  const {
    inputEncoding = "utf8",
    keyEncoding = "utf8",
    outputEncoding,
  } = options;
  if (algorithm === "MD5") {
    throw new Error("HMAC-MD5 is not supported in this tool");
  }
  return generateHmacFromBytes(
    textToBytes(input, inputEncoding),
    decodeHmacKey(key, keyEncoding),
    algorithm,
    outputEncoding,
  );
}

/** The key in its chosen encoding, or an error that names the key. */
function decodeHmacKey(key: string, keyEncoding: HashTextEncoding) {
  try {
    return textToBytes(key, keyEncoding);
  } catch (error) {
    throw new Error(
      `HMAC key: ${error instanceof Error ? error.message : "it does not decode"}`,
    );
  }
}

export async function generateAllHmacs(
  input: string,
  key: string,
  options: HmacOptions = {},
): Promise<Record<HmacAlgorithm, string>> {
  const { inputEncoding = "utf8", ...byteOptions } = options;
  return generateAllHmacsFromBytes(
    textToBytes(input, inputEncoding),
    key,
    byteOptions,
  );
}

async function generateHmacFromBytes(
  inputBytes: Uint8Array,
  keyData: Uint8Array,
  algorithm: HmacAlgorithm,
  outputEncoding: HashOutputEncoding = "hex",
): Promise<string> {
  const [{ hmac }, hash] = await Promise.all([
    import("@noble/hashes/hmac.js"),
    loadHash(algorithm),
  ]);
  return encodeDigest(
    await digestInChunks(hmac.create(hash, keyData), inputBytes),
    outputEncoding,
  );
}

// The key is decoded once, so a key that is not valid in its encoding
// rejects the whole call with that error instead of marking every
// algorithm "unavailable".
export async function generateAllHmacsFromBytes(
  inputBytes: Uint8Array,
  key: string,
  options: ByteHmacOptions = {},
): Promise<Record<HmacAlgorithm, string>> {
  const { keyEncoding = "utf8", outputEncoding = "hex" } = options;
  const keyData = decodeHmacKey(key, keyEncoding);
  return settleAllAlgorithms(hmacAlgorithms, (algorithm) =>
    generateHmacFromBytes(inputBytes, keyData, algorithm, outputEncoding),
  );
}

export const hashAlgorithms: HashAlgorithm[] = [
  "MD5",
  "SHA-1",
  "SHA-256",
  "SHA-512",
  "SHA3-256",
];

/** HMAC is not offered with MD5. */
export type HmacAlgorithm = Exclude<HashAlgorithm, "MD5">;
export const hmacAlgorithms: HmacAlgorithm[] = [
  "SHA-1",
  "SHA-256",
  "SHA-512",
  "SHA3-256",
];
