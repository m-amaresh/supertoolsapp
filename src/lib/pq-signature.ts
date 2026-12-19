import {
  sha224,
  sha256,
  sha384,
  sha512,
  sha512_224,
  sha512_256,
} from "@noble/hashes/sha2.js";
import {
  sha3_224,
  sha3_256,
  sha3_384,
  sha3_512,
  shake128_32,
  shake256_64,
} from "@noble/hashes/sha3.js";
import { ml_dsa44, ml_dsa65, ml_dsa87 } from "@noble/post-quantum/ml-dsa.js";
import {
  slh_dsa_sha2_128f,
  slh_dsa_sha2_128s,
  slh_dsa_sha2_192f,
  slh_dsa_sha2_192s,
  slh_dsa_sha2_256f,
  slh_dsa_sha2_256s,
  slh_dsa_shake_128f,
  slh_dsa_shake_128s,
  slh_dsa_shake_192f,
  slh_dsa_shake_192s,
  slh_dsa_shake_256f,
  slh_dsa_shake_256s,
} from "@noble/post-quantum/slh-dsa.js";
import { byteCount, decodePqcForLength } from "./pqc-encoding";

/**
 * Post-quantum signatures: ML-DSA (FIPS 204) and SLH-DSA (FIPS 205), all
 * parameter sets, from @noble/post-quantum. Key generation, signing and
 * verification with the checks this module adds (sizes, context length),
 * shared by the signature tools. Keys and signatures are the raw FIPS byte
 * strings, not wrapped in PEM, SPKI or PKCS#8.
 */

export type SignatureFamily = "ML-DSA" | "SLH-DSA";

export type SignatureAlgorithmName =
  | "ML-DSA-44"
  | "ML-DSA-65"
  | "ML-DSA-87"
  | "SLH-DSA-SHA2-128s"
  | "SLH-DSA-SHA2-128f"
  | "SLH-DSA-SHA2-192s"
  | "SLH-DSA-SHA2-192f"
  | "SLH-DSA-SHA2-256s"
  | "SLH-DSA-SHA2-256f"
  | "SLH-DSA-SHAKE-128s"
  | "SLH-DSA-SHAKE-128f"
  | "SLH-DSA-SHAKE-192s"
  | "SLH-DSA-SHAKE-192f"
  | "SLH-DSA-SHAKE-256s"
  | "SLH-DSA-SHAKE-256f";

export interface SignatureAlgorithm {
  name: SignatureAlgorithmName;
  family: SignatureFamily;
  /** NIST security category: 1, 2, 3 or 5. */
  securityCategory: 1 | 2 | 3 | 5;
  publicKeyBytes: number;
  secretKeyBytes: number;
  signatureBytes: number;
  /** Key-generation seed: ξ for ML-DSA, SK.seed ‖ SK.prf ‖ PK.seed for SLH-DSA. */
  seedBytes: number;
  /** SLH-DSA only: "s" for small signatures, "f" for fast signing. */
  variant?: "small" | "fast";
}

/** FIPS 204 §4 Table 2. */
const ML_DSA: readonly SignatureAlgorithm[] = [
  {
    name: "ML-DSA-44",
    family: "ML-DSA",
    securityCategory: 2,
    publicKeyBytes: 1312,
    secretKeyBytes: 2560,
    signatureBytes: 2420,
    seedBytes: 32,
  },
  {
    name: "ML-DSA-65",
    family: "ML-DSA",
    securityCategory: 3,
    publicKeyBytes: 1952,
    secretKeyBytes: 4032,
    signatureBytes: 3309,
    seedBytes: 32,
  },
  {
    name: "ML-DSA-87",
    family: "ML-DSA",
    securityCategory: 5,
    publicKeyBytes: 2592,
    secretKeyBytes: 4896,
    signatureBytes: 4627,
    seedBytes: 32,
  },
];

/** FIPS 205 §11 Table 2: n, and the signature size, per set. */
const SLH_DSA_SIZES = {
  "128s": { n: 16, signature: 7856, category: 1 },
  "128f": { n: 16, signature: 17088, category: 1 },
  "192s": { n: 24, signature: 16224, category: 3 },
  "192f": { n: 24, signature: 35664, category: 3 },
  "256s": { n: 32, signature: 29792, category: 5 },
  "256f": { n: 32, signature: 49856, category: 5 },
} as const;

const SLH_DSA: readonly SignatureAlgorithm[] = (["SHA2", "SHAKE"] as const)
  .flatMap((hash) =>
    (Object.keys(SLH_DSA_SIZES) as (keyof typeof SLH_DSA_SIZES)[]).map(
      (size): SignatureAlgorithm => {
        const { n, signature, category } = SLH_DSA_SIZES[size];
        return {
          name: `SLH-DSA-${hash}-${size}` as SignatureAlgorithmName,
          family: "SLH-DSA",
          securityCategory: category,
          publicKeyBytes: 2 * n,
          secretKeyBytes: 4 * n,
          signatureBytes: signature,
          seedBytes: 3 * n,
          variant: size.endsWith("s") ? "small" : "fast",
        };
      },
    ),
  )
  .sort((a, b) => a.name.localeCompare(b.name, "en"));

/** ML-DSA first, then SLH-DSA; each in name order. */
export const SIGNATURE_ALGORITHMS: readonly Readonly<SignatureAlgorithm>[] =
  Object.freeze([...ML_DSA, ...SLH_DSA].map((a) => Object.freeze(a)));

interface Signer {
  keygen: (seed?: Uint8Array) => {
    publicKey: Uint8Array;
    secretKey: Uint8Array;
  };
  sign: (
    msg: Uint8Array,
    secretKey: Uint8Array,
    opts?: { context?: Uint8Array; extraEntropy?: Uint8Array | false },
  ) => Uint8Array;
  verify: (
    sig: Uint8Array,
    msg: Uint8Array,
    publicKey: Uint8Array,
    opts?: { context?: Uint8Array },
  ) => boolean;
}

const IMPLEMENTATIONS: Record<SignatureAlgorithmName, Signer> = {
  "ML-DSA-44": ml_dsa44,
  "ML-DSA-65": ml_dsa65,
  "ML-DSA-87": ml_dsa87,
  "SLH-DSA-SHA2-128s": slh_dsa_sha2_128s,
  "SLH-DSA-SHA2-128f": slh_dsa_sha2_128f,
  "SLH-DSA-SHA2-192s": slh_dsa_sha2_192s,
  "SLH-DSA-SHA2-192f": slh_dsa_sha2_192f,
  "SLH-DSA-SHA2-256s": slh_dsa_sha2_256s,
  "SLH-DSA-SHA2-256f": slh_dsa_sha2_256f,
  "SLH-DSA-SHAKE-128s": slh_dsa_shake_128s,
  "SLH-DSA-SHAKE-128f": slh_dsa_shake_128f,
  "SLH-DSA-SHAKE-192s": slh_dsa_shake_192s,
  "SLH-DSA-SHAKE-192f": slh_dsa_shake_192f,
  "SLH-DSA-SHAKE-256s": slh_dsa_shake_256s,
  "SLH-DSA-SHAKE-256f": slh_dsa_shake_256f,
};

export function signatureAlgorithm(
  name: SignatureAlgorithmName,
): Readonly<SignatureAlgorithm> {
  const found = SIGNATURE_ALGORITHMS.find((a) => a.name === name);
  if (!found) throw new Error(`Unknown signature algorithm: ${name}`);
  return found;
}

export type SignatureErrorCode =
  | "seed-length"
  | "random-unavailable"
  | "public-key-length"
  | "secret-key-length"
  | "key-pair-mismatch"
  | "signature-length"
  | "context-length"
  | "unsupported"
  | "encoding";

export class SignatureError extends Error {
  readonly code: SignatureErrorCode;
  /** For a value of the wrong size: how many bytes it decoded to. */
  readonly found?: number;

  constructor(code: SignatureErrorCode, message: string, found?: number) {
    super(message);
    this.name = "SignatureError";
    this.code = code;
    if (found !== undefined) this.found = found;
  }
}

export interface SignatureKeyPair {
  publicKey: Uint8Array;
  secretKey: Uint8Array;
}

export interface SignatureKeyGeneration {
  keyPair: SignatureKeyPair;
  /** Time spent in key generation itself, in milliseconds. */
  durationMs: number;
}

/** Zero a private key's bytes once nothing needs them. */
export function wipeSignatureKeyPair(keyPair: SignatureKeyPair): void {
  keyPair.secretKey.fill(0);
}

function checkLength(
  code: "public-key-length" | "secret-key-length" | "signature-length",
  what: string,
  algorithm: SignatureAlgorithm,
  expected: number,
  actual: number,
) {
  if (actual !== expected) {
    throw new SignatureError(
      code,
      `An ${algorithm.name} ${what} is ${byteCount(expected)}, not ${actual.toLocaleString("en-US")}.`,
    );
  }
}

/** A key pair made right now: check its sizes, and wipe it if they are off. */
function checkNewKeyPair(
  algorithm: SignatureAlgorithm,
  keyPair: SignatureKeyPair,
): void {
  try {
    checkLength(
      "public-key-length",
      "public key",
      algorithm,
      algorithm.publicKeyBytes,
      keyPair.publicKey.length,
    );
    checkLength(
      "secret-key-length",
      "private key",
      algorithm,
      algorithm.secretKeyBytes,
      keyPair.secretKey.length,
    );
  } catch (e) {
    wipeSignatureKeyPair(keyPair);
    throw e;
  }
}

/**
 * Deterministic key generation from a seed (FIPS 204 ML-DSA.KeyGen_internal
 * with ξ; FIPS 205 slh_keygen_internal with SK.seed ‖ SK.prf ‖ PK.seed), as
 * the NIST ACVP vectors use. Anyone holding the seed can rebuild the private
 * key; use `generateSignatureKeyPair` for real keys.
 */
export function signatureKeyPairFromSeed(
  algorithm: SignatureAlgorithm,
  seed: Uint8Array,
): SignatureKeyPair {
  if (seed.length !== algorithm.seedBytes) {
    throw new SignatureError(
      "seed-length",
      `An ${algorithm.name} seed is ${byteCount(algorithm.seedBytes)}, not ${seed.length}.`,
    );
  }
  const { publicKey, secretKey } = IMPLEMENTATIONS[algorithm.name].keygen(seed);
  const keyPair = { publicKey, secretKey };
  checkNewKeyPair(algorithm, keyPair);
  return keyPair;
}

/**
 * A new random key pair. The seed comes from `crypto.getRandomValues` and
 * is zeroed as soon as the keys exist.
 */
export function generateSignatureKeyPair(
  algorithm: SignatureAlgorithm,
): SignatureKeyGeneration {
  const crypto = globalThis.crypto;
  if (typeof crypto?.getRandomValues !== "function") {
    throw new SignatureError(
      "random-unavailable",
      "This browser has no secure random number generator (crypto.getRandomValues).",
    );
  }
  const seed = crypto.getRandomValues(new Uint8Array(algorithm.seedBytes));
  try {
    const started = performance.now();
    const { publicKey, secretKey } =
      IMPLEMENTATIONS[algorithm.name].keygen(seed);
    const durationMs = performance.now() - started;
    const keyPair = { publicKey, secretKey };
    checkNewKeyPair(algorithm, keyPair);
    return { keyPair, durationMs };
  } finally {
    seed.fill(0);
  }
}

/** FIPS 204 and 205 cap the context string at 255 bytes. */
export const MAX_CONTEXT_BYTES = 255;

function checkContext(context: Uint8Array | undefined) {
  if (context && context.length > MAX_CONTEXT_BYTES) {
    throw new SignatureError(
      "context-length",
      `A context string is at most ${MAX_CONTEXT_BYTES} bytes; this one is ${byteCount(context.length)}.`,
    );
  }
}

export interface SignOptions {
  /** Domain-separation context (FIPS 204/205), at most 255 bytes. */
  context?: Uint8Array;
  /**
   * Deterministic signing: the same key and message always give the same
   * signature. Off by default: hedged signing mixes in fresh randomness,
   * which protects against fault and side-channel attacks.
   */
  deterministic?: boolean;
}

/**
 * Signs a message with a private key (the pure, non-pre-hashed FIPS 204
 * ML-DSA.Sign / FIPS 205 slh_sign).
 */
export function signMessage(
  algorithm: SignatureAlgorithm,
  message: Uint8Array,
  secretKey: Uint8Array,
  options: SignOptions = {},
): { signature: Uint8Array; durationMs: number } {
  checkLength(
    "secret-key-length",
    "private key",
    algorithm,
    algorithm.secretKeyBytes,
    secretKey.length,
  );
  checkContext(options.context);
  const started = performance.now();
  const signature = IMPLEMENTATIONS[algorithm.name].sign(message, secretKey, {
    context: options.context,
    // undefined: the library draws fresh randomness (hedged signing).
    extraEntropy: options.deterministic ? false : undefined,
  });
  return { signature, durationMs: performance.now() - started };
}

/**
 * Whether a signature is valid for this message, public key and context.
 * Wrong sizes are errors, not "invalid", so the reason can be shown.
 */
export function verifySignature(
  algorithm: SignatureAlgorithm,
  signature: Uint8Array,
  message: Uint8Array,
  publicKey: Uint8Array,
  options: Pick<SignOptions, "context"> = {},
): { valid: boolean; durationMs: number } {
  checkLength(
    "public-key-length",
    "public key",
    algorithm,
    algorithm.publicKeyBytes,
    publicKey.length,
  );
  checkLength(
    "signature-length",
    "signature",
    algorithm,
    algorithm.signatureBytes,
    signature.length,
  );
  checkContext(options.context);
  const started = performance.now();
  const valid = IMPLEMENTATIONS[algorithm.name].verify(
    signature,
    message,
    publicKey,
    { context: options.context },
  );
  return { valid, durationMs: performance.now() - started };
}

export type SignatureValueKind = "publicKey" | "secretKey" | "signature";

const KIND_NAMES: Record<SignatureValueKind, string> = {
  publicKey: "public key",
  secretKey: "private key",
  signature: "signature",
};

const KIND_BYTES = {
  publicKey: "publicKeyBytes",
  secretKey: "secretKeyBytes",
  signature: "signatureBytes",
} as const;

const KIND_CODES = {
  publicKey: "public-key-length",
  secretKey: "secret-key-length",
  signature: "signature-length",
} as const;

/**
 * The most text a key or signature field takes: over the largest value
 * (a 49,856-byte SLH-DSA-256f signature is 99,712 hex digits), refused
 * before decoding.
 */
export const MAX_SIGNATURE_INPUT_CHARS = 128 * 1024;

export interface SignatureDecodedInput {
  bytes: Uint8Array;
  encoding: "hex" | "base64";
  ambiguous: boolean;
}

/**
 * Pasted text to bytes, as hex or Base64, whichever gives this kind of
 * value's length for this algorithm. Throws `SignatureError`.
 */
export function decodeSignatureInput(
  algorithm: SignatureAlgorithm,
  kind: SignatureValueKind,
  text: string,
): SignatureDecodedInput {
  if (text.length > MAX_SIGNATURE_INPUT_CHARS) {
    throw new SignatureError(
      "encoding",
      `This is longer than any ${KIND_NAMES[kind]}; check what was pasted.`,
    );
  }
  const expected = algorithm[KIND_BYTES[kind]];
  const decoded = decodePqcForLength(text, expected);
  if (decoded.state === "match") {
    const { bytes, encoding, ambiguous } = decoded;
    return { bytes, encoding, ambiguous };
  }
  if (decoded.state === "neither") {
    throw new SignatureError(
      "encoding",
      `This is neither hex nor Base64. Paste the ${KIND_NAMES[kind]} as one or the other.`,
    );
  }
  throw new SignatureError(
    KIND_CODES[kind],
    `An ${algorithm.name} ${KIND_NAMES[kind]} is ${byteCount(expected)}; this is ${byteCount(decoded.found)} as ${decoded.encoding === "hex" ? "hex" : "Base64"}.`,
    decoded.found,
  );
}

/**
 * What a value of the wrong size may be instead: a private key in the
 * public key field (`privateKeyHere`), or a value of this kind for other
 * algorithms (`others`), so the page can say which.
 */
export function misplacedSignatureInput(
  algorithm: SignatureAlgorithm,
  kind: SignatureValueKind,
  found: number,
): { privateKeyHere: boolean; others: Readonly<SignatureAlgorithm>[] } {
  const privateKeyHere =
    kind === "publicKey" &&
    algorithmsWithLength("publicKey", found).length === 0 &&
    algorithmsWithLength("secretKey", found).length > 0;
  const others = privateKeyHere
    ? []
    : algorithmsWithLength(kind, found).filter(
        (a) => a.name !== algorithm.name,
      );
  return { privateKeyHere, others };
}

/** Other algorithms whose `kind` has this many bytes, for a hint. */
export function algorithmsWithLength(
  kind: SignatureValueKind,
  length: number,
): Readonly<SignatureAlgorithm>[] {
  return SIGNATURE_ALGORITHMS.filter((a) => a[KIND_BYTES[kind]] === length);
}

/** The largest message or file the signature tool signs or verifies. */
export const MAX_SIGNATURE_MESSAGE_BYTES = 50 * 1024 * 1024;

/**
 * A context string typed as text, as the UTF-8 bytes FIPS 204 and 205
 * sign over. Empty text is no context. Throws `SignatureError` past 255
 * bytes, counting bytes rather than characters.
 */
export function encodeSignatureContext(text: string): Uint8Array {
  const bytes = new TextEncoder().encode(text);
  checkContext(bytes);
  return bytes;
}

/** How an ACVP test case signs: FIPS 204/205's external or internal API. */
export interface SignatureInterface {
  signatureInterface: "external" | "internal";
  /** External only: "pure", or "preHash" with `hashAlg`. */
  preHash?: "pure" | "preHash" | "none";
  /** ACVP name of the pre-hash function, such as "SHA2-256". */
  hashAlg?: string;
  /** ML-DSA internal only: the message is already μ (64 bytes). */
  externalMu?: boolean;
}

/** ACVP's hash names, with the hash each pre-hash variant uses. */
const PREHASH_FUNCTIONS = {
  "SHA2-224": sha224,
  "SHA2-256": sha256,
  "SHA2-384": sha384,
  "SHA2-512": sha512,
  "SHA2-512/224": sha512_224,
  "SHA2-512/256": sha512_256,
  "SHA3-224": sha3_224,
  "SHA3-256": sha3_256,
  "SHA3-384": sha3_384,
  "SHA3-512": sha3_512,
  // FIPS 204/205 use SHAKE128 with a 256-bit and SHAKE256 with a 512-bit
  // output for pre-hashing.
  "SHAKE-128": shake128_32,
  "SHAKE-256": shake256_64,
} as const;

export const PREHASH_NAMES = Object.keys(PREHASH_FUNCTIONS);

interface VariantSigner {
  internal: {
    verify: (
      sig: Uint8Array,
      msg: Uint8Array,
      publicKey: Uint8Array,
      opts?: { externalMu?: boolean },
    ) => boolean;
  };
  prehash: (
    hash: (typeof PREHASH_FUNCTIONS)[keyof typeof PREHASH_FUNCTIONS],
  ) => {
    verify: Signer["verify"];
  };
}

/**
 * Verifies a signature made through any of the interfaces NIST's ACVP
 * tests: external pure, external pre-hash (HashML-DSA, HashSLH-DSA) or
 * internal (with μ for ML-DSA's external-μ cases). Wrong sizes give
 * false, as a verifier would answer. Throws `SignatureError` for an
 * unknown pre-hash name.
 */
export function verifySignatureVariant(
  algorithm: SignatureAlgorithm,
  variant: SignatureInterface,
  signature: Uint8Array,
  message: Uint8Array,
  publicKey: Uint8Array,
  context: Uint8Array = new Uint8Array(0),
): boolean {
  if (
    signature.length !== algorithm.signatureBytes ||
    publicKey.length !== algorithm.publicKeyBytes ||
    context.length > MAX_CONTEXT_BYTES
  ) {
    return false;
  }
  const impl = IMPLEMENTATIONS[algorithm.name] as Signer & VariantSigner;
  if (variant.signatureInterface === "internal") {
    // External μ exists only in ML-DSA; SLH-DSA's internal API takes none.
    return algorithm.family === "ML-DSA"
      ? impl.internal.verify(signature, message, publicKey, {
          externalMu: variant.externalMu === true,
        })
      : impl.internal.verify(signature, message, publicKey);
  }
  if (variant.preHash === "preHash") {
    const hash =
      PREHASH_FUNCTIONS[variant.hashAlg as keyof typeof PREHASH_FUNCTIONS];
    if (!hash) {
      throw new SignatureError(
        "encoding",
        `Unknown pre-hash function: ${variant.hashAlg ?? "(none)"}.`,
      );
    }
    try {
      return impl.prehash(hash).verify(signature, message, publicKey, {
        context,
      });
    } catch (e) {
      // The library refuses a pre-hash weaker than the parameter set's
      // security strength (such as SHA3-224 with ML-DSA-44), which FIPS
      // permits: say so rather than call the signature invalid.
      if (e instanceof Error && /security strength/i.test(e.message)) {
        throw new SignatureError(
          "unsupported",
          `@noble/post-quantum does not verify ${algorithm.name} with ${variant.hashAlg}, a pre-hash weaker than the parameter set.`,
        );
      }
      throw e;
    }
  }
  return impl.verify(signature, message, publicKey, { context });
}
