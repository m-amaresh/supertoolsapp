import {
  base64ToBase64Url,
  base64ToBytes,
  base64UrlToBase64,
  bytesToBase64,
  hexToBytes,
  toArrayBuffer,
} from "./bytes";
import { parseJsonPreservingNumbers } from "./json";
import { decodeJwt } from "./jwt";
import { parsePem } from "./rsa";

/**
 * JWS signing and verification (RFC 7515 / RFC 7518) over the Web Crypto API.
 *
 * Everything here runs in the browser. The algorithm always comes from a fixed
 * table, never from a string handed straight to Web Crypto, so a token cannot
 * select an algorithm this module does not know about.
 */

export const JWS_ALGORITHMS = [
  "HS256",
  "HS384",
  "HS512",
  "RS256",
  "RS384",
  "RS512",
  "PS256",
  "PS384",
  "PS512",
  "ES256",
  "ES384",
  "ES512",
  "EdDSA",
] as const;

export type JwsAlgorithm = (typeof JWS_ALGORITHMS)[number];

export type HmacSecretEncoding = "utf8" | "base64" | "base64url" | "hex";

type Hash = "SHA-256" | "SHA-384" | "SHA-512";

interface AlgorithmSpec {
  family: "hmac" | "rsa-pkcs1" | "rsa-pss" | "ecdsa" | "eddsa";
  hash: Hash | null;
  /** Hash output length: the minimum HMAC key size and the PSS salt length. */
  hashBytes: number;
  namedCurve?: "P-256" | "P-384" | "P-521";
  /** ECDSA signatures are raw r||s, both padded to the curve's field size. */
  signatureBytes?: number;
}

const SPECS: Record<JwsAlgorithm, AlgorithmSpec> = {
  HS256: { family: "hmac", hash: "SHA-256", hashBytes: 32 },
  HS384: { family: "hmac", hash: "SHA-384", hashBytes: 48 },
  HS512: { family: "hmac", hash: "SHA-512", hashBytes: 64 },
  RS256: { family: "rsa-pkcs1", hash: "SHA-256", hashBytes: 32 },
  RS384: { family: "rsa-pkcs1", hash: "SHA-384", hashBytes: 48 },
  RS512: { family: "rsa-pkcs1", hash: "SHA-512", hashBytes: 64 },
  PS256: { family: "rsa-pss", hash: "SHA-256", hashBytes: 32 },
  PS384: { family: "rsa-pss", hash: "SHA-384", hashBytes: 48 },
  PS512: { family: "rsa-pss", hash: "SHA-512", hashBytes: 64 },
  ES256: {
    family: "ecdsa",
    hash: "SHA-256",
    hashBytes: 32,
    namedCurve: "P-256",
    signatureBytes: 64,
  },
  ES384: {
    family: "ecdsa",
    hash: "SHA-384",
    hashBytes: 48,
    namedCurve: "P-384",
    signatureBytes: 96,
  },
  ES512: {
    family: "ecdsa",
    hash: "SHA-512",
    hashBytes: 64,
    namedCurve: "P-521",
    signatureBytes: 132,
  },
  EdDSA: { family: "eddsa", hash: null, hashBytes: 0 },
};

/** RFC 7518 §3.3: RSA keys for RS* and PS* must be at least 2048 bits. */
const MIN_RSA_BITS = 2048;

function isJwsAlgorithm(value: unknown): value is JwsAlgorithm {
  return (
    typeof value === "string" &&
    (JWS_ALGORITHMS as readonly string[]).includes(value)
  );
}

/** HS* algorithms take a shared secret; everything else takes a PEM or JWK. */
export function usesSecret(alg: JwsAlgorithm): boolean {
  return SPECS[alg].family === "hmac";
}

/** What kind of key an algorithm needs, phrased for an error message. */
function keyRequirement(alg: JwsAlgorithm): string {
  const spec = SPECS[alg];
  switch (spec.family) {
    case "hmac":
      return `${alg} needs a shared secret`;
    case "rsa-pkcs1":
    case "rsa-pss":
      return `${alg} needs an RSA key`;
    case "ecdsa":
      return `${alg} needs an EC key on curve ${spec.namedCurve}`;
    case "eddsa":
      return "EdDSA needs an Ed25519 key";
  }
}

function requireSubtle(): SubtleCrypto {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) {
    throw new Error("Web Crypto API is not available in this environment");
  }
  return subtle;
}

function importParams(
  spec: AlgorithmSpec,
): HmacImportParams | RsaHashedImportParams | EcKeyImportParams | Algorithm {
  switch (spec.family) {
    case "hmac":
      return { name: "HMAC", hash: spec.hash as Hash };
    case "rsa-pkcs1":
      return { name: "RSASSA-PKCS1-v1_5", hash: spec.hash as Hash };
    case "rsa-pss":
      return { name: "RSA-PSS", hash: spec.hash as Hash };
    case "ecdsa":
      return { name: "ECDSA", namedCurve: spec.namedCurve as string };
    case "eddsa":
      return { name: "Ed25519" };
  }
}

function operationParams(
  spec: AlgorithmSpec,
): Algorithm | RsaPssParams | EcdsaParams {
  switch (spec.family) {
    case "hmac":
      return { name: "HMAC" };
    case "rsa-pkcs1":
      return { name: "RSASSA-PKCS1-v1_5" };
    case "rsa-pss":
      // RFC 7518 §3.5: the salt is as long as the hash output.
      return { name: "RSA-PSS", saltLength: spec.hashBytes };
    case "ecdsa":
      return { name: "ECDSA", hash: spec.hash as Hash };
    case "eddsa":
      return { name: "Ed25519" };
  }
}

const textEncoder = new TextEncoder();

function base64UrlEncodeText(text: string): string {
  return base64ToBase64Url(bytesToBase64(textEncoder.encode(text)));
}

/**
 * Numbers keep their source text, so the signed bytes say exactly what was
 * typed: 9007199254740993 and 1.10 are not rounded or rewritten. Claims this
 * module reads (alg, kid, crit, b64) are strings, booleans or arrays.
 */
function parseJsonObject(text: string, what: string): Record<string, unknown> {
  let value: unknown;
  try {
    value = parseJsonPreservingNumbers(text);
  } catch (e) {
    // Not a SyntaxError: the browser cannot keep a number's exact text.
    if (e instanceof Error && !(e instanceof SyntaxError)) {
      throw new Error(`${what}: ${e.message}`);
    }
    const detail = e instanceof Error ? `: ${e.message}` : "";
    throw new Error(`${what} is not valid JSON${detail}`);
  }
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new Error(`${what} must be a JSON object`);
  }
  return value as Record<string, unknown>;
}

// ── Secrets ────────────────────────────────────────────────────────────────

export function decodeHmacSecret(
  secret: string,
  encoding: HmacSecretEncoding,
): Uint8Array {
  if (!secret) throw new Error("Secret is required");

  // A UTF-8 secret is used byte for byte, whitespace included: trimming would
  // silently verify against a different key from the one the user typed.
  if (encoding === "utf8") return textEncoder.encode(secret);

  const compact = secret.replace(/\s+/g, "");
  if (!compact) throw new Error("Secret is required");
  try {
    if (encoding === "hex") return hexToBytes(compact);
    if (encoding === "base64") return base64ToBytes(compact);
    return base64ToBytes(base64UrlToBase64(compact.replace(/=+$/, "")));
  } catch {
    const name =
      encoding === "hex"
        ? "hex"
        : encoding === "base64"
          ? "Base64"
          : "Base64URL";
    throw new Error(`Secret is not valid ${name}`);
  }
}

// ── Keys ───────────────────────────────────────────────────────────────────

type KeyInput =
  | { kind: "pem"; label: string; der: Uint8Array }
  | { kind: "jwk"; jwk: JsonWebKey }
  | { kind: "jwks"; keys: JsonWebKey[] };

const PEM_LABEL_HINTS: Record<string, string> = {
  "RSA PRIVATE KEY":
    "This is a PKCS#1 RSA private key. Convert it to PKCS#8 with: openssl pkcs8 -topk8 -nocrypt -in key.pem",
  "RSA PUBLIC KEY":
    "This is a PKCS#1 RSA public key. Convert it to SPKI with: openssl rsa -RSAPublicKey_in -pubout -in key.pem",
  "EC PRIVATE KEY":
    "This is a SEC1 EC private key. Convert it to PKCS#8 with: openssl pkcs8 -topk8 -nocrypt -in key.pem",
  "ENCRYPTED PRIVATE KEY":
    "This private key is password-protected. Decrypt it first with: openssl pkcs8 -in key.pem",
  CERTIFICATE:
    "This is a certificate, not a key. Extract its public key with: openssl x509 -pubkey -noout -in cert.pem",
};

function parseJsonKey(text: string): KeyInput {
  const value = parseJsonObject(text, "Key");
  if (Array.isArray(value.keys)) {
    const keys = value.keys.filter(
      (k): k is JsonWebKey => typeof k === "object" && k !== null,
    );
    if (keys.length === 0) throw new Error("The JWK Set contains no keys");
    return { kind: "jwks", keys };
  }
  if (typeof value.kty === "string") {
    return { kind: "jwk", jwk: value as JsonWebKey };
  }
  throw new Error(
    'A JSON key must be a JWK (with "kty") or a JWK Set (with "keys")',
  );
}

function parseKeyInput(text: string): KeyInput {
  const trimmed = text.trim();
  if (!trimmed) throw new Error("Key is required");

  if (trimmed.startsWith("{")) return parseJsonKey(trimmed);

  if (trimmed.startsWith("-----BEGIN")) {
    const { label, der } = parsePem(trimmed);
    if (label === "PUBLIC KEY" || label === "PRIVATE KEY") {
      return { kind: "pem", label, der };
    }
    throw new Error(
      PEM_LABEL_HINTS[label] ?? `Unsupported PEM type: BEGIN ${label}`,
    );
  }

  throw new Error(
    "Expected a PEM key (-----BEGIN PUBLIC KEY----- or -----BEGIN PRIVATE KEY-----) or a JWK",
  );
}

/** Pick the key a token names from a JWK Set. */
function selectFromJwks(
  keys: JsonWebKey[],
  alg: JwsAlgorithm,
  kid: string | null,
  usage: KeyUsage,
): JsonWebKey {
  const spec = SPECS[alg];
  const candidates = keys.filter(
    (k) =>
      (kid === null || (k as { kid?: unknown }).kid === kid) &&
      (k.use === undefined || k.use === "sig") &&
      (!k.alg || k.alg === alg) &&
      k.kty === EXPECTED_KTY[spec.family] &&
      (spec.family !== "ecdsa" || k.crv === spec.namedCurve) &&
      (spec.family !== "eddsa" || k.crv === "Ed25519") &&
      (usage !== "sign" || spec.family === "hmac" || typeof k.d === "string"),
  );
  if (candidates.length === 1) return candidates[0];
  if (kid !== null) {
    throw new Error(
      `The JWK Set has ${candidates.length} keys with kid "${kid}" that could match ${alg}; paste the single key to use`,
    );
  }
  throw new Error(
    `The token has no kid and the JWK Set has ${candidates.length} keys that could match ${alg}; paste the single key to use`,
  );
}

const PRIVATE_JWK_MEMBERS = ["d", "p", "q", "dp", "dq", "qi", "oth"] as const;

/** A JWK's public half, so a private key can verify as well as sign. */
function publicJwk(jwk: JsonWebKey): JsonWebKey {
  const copy: Record<string, unknown> = { ...jwk };
  for (const member of PRIVATE_JWK_MEMBERS) delete copy[member];
  return copy as JsonWebKey;
}

const EXPECTED_KTY: Record<AlgorithmSpec["family"], string> = {
  hmac: "oct",
  "rsa-pkcs1": "RSA",
  "rsa-pss": "RSA",
  ecdsa: "EC",
  eddsa: "OKP",
};

function checkJwkFits(jwk: JsonWebKey, alg: JwsAlgorithm): void {
  const spec = SPECS[alg];
  if (jwk.use !== undefined && jwk.use !== "sig") {
    throw new Error(`This key is marked for "${jwk.use}", not for signatures`);
  }
  if (jwk.alg && jwk.alg !== alg) {
    throw new Error(`This key is for ${jwk.alg}, but the algorithm is ${alg}`);
  }
  if (jwk.kty !== EXPECTED_KTY[spec.family]) {
    throw new Error(`${keyRequirement(alg)}; this JWK has kty "${jwk.kty}"`);
  }
  if (spec.family === "ecdsa" && jwk.crv !== spec.namedCurve) {
    throw new Error(`${keyRequirement(alg)}; this JWK is on ${jwk.crv}`);
  }
  if (spec.family === "eddsa" && jwk.crv !== "Ed25519") {
    throw new Error(`${keyRequirement(alg)}; this JWK is on ${jwk.crv}`);
  }
}

function keyWarnings(key: CryptoKey, alg: JwsAlgorithm): string[] {
  const family = SPECS[alg].family;
  if (family !== "rsa-pkcs1" && family !== "rsa-pss") return [];
  const bits = (key.algorithm as RsaHashedKeyAlgorithm).modulusLength;
  return bits < MIN_RSA_BITS
    ? [
        `This RSA key is ${bits} bits. RFC 7518 requires at least ${MIN_RSA_BITS}, so many libraries will reject it.`,
      ]
    : [];
}

/** RFC 7518 §3.2: an HMAC key must be at least as long as the hash output. */
function hmacLengthWarnings(length: number, alg: JwsAlgorithm): string[] {
  const min = SPECS[alg].hashBytes;
  return length < min
    ? [
        `RFC 7518 requires an ${alg} secret of at least ${min} bytes; this one is ${length}. Short secrets can be brute-forced.`,
      ]
    : [];
}

function secretWarnings(
  secret: string,
  bytes: Uint8Array,
  alg: JwsAlgorithm,
  encoding: HmacSecretEncoding,
): string[] {
  const warnings = hmacLengthWarnings(bytes.length, alg);
  if (secret.trimStart().startsWith("-----BEGIN")) {
    warnings.push(
      "This secret is a PEM key. Using a public key as an HMAC secret is the algorithm-confusion attack; a correctly configured verifier rejects HS* tokens for an RSA or EC key.",
    );
  } else if (encoding === "utf8" && secret !== secret.trim()) {
    warnings.push(
      "The secret starts or ends with whitespace, which is part of the key.",
    );
  }
  return warnings;
}

interface ImportedKey {
  key: CryptoKey;
  warnings: string[];
}

async function importJwk(
  jwk: JsonWebKey,
  alg: JwsAlgorithm,
  usage: KeyUsage,
): Promise<CryptoKey> {
  checkJwkFits(jwk, alg);
  const isPrivate = typeof jwk.d === "string";
  if (usage === "sign" && SPECS[alg].family !== "hmac" && !isPrivate) {
    throw new Error("Signing needs a private key; this JWK is a public key");
  }
  // key_ops and ext describe how the key was exported, not what this tool may
  // do with it; `use` (checked above) is the member that states intent.
  const {
    key_ops: _ops,
    ext: _ext,
    ...rest
  } = usage === "verify" && isPrivate ? publicJwk(jwk) : jwk;
  return requireSubtle().importKey(
    "jwk",
    rest,
    importParams(SPECS[alg]),
    false,
    [usage],
  );
}

async function importPem(
  label: string,
  der: Uint8Array,
  alg: JwsAlgorithm,
  usage: KeyUsage,
): Promise<CryptoKey> {
  const subtle = requireSubtle();
  const params = importParams(SPECS[alg]);

  if (label === "PUBLIC KEY") {
    if (usage === "sign") {
      throw new Error(
        "Signing needs a private key (BEGIN PRIVATE KEY); this is a public key",
      );
    }
    return subtle.importKey("spki", toArrayBuffer(der), params, false, [
      "verify",
    ]);
  }

  if (usage === "sign") {
    return subtle.importKey("pkcs8", toArrayBuffer(der), params, false, [
      "sign",
    ]);
  }

  // Verifying with a private key: derive its public half via JWK export.
  const privateKey = await subtle.importKey(
    "pkcs8",
    toArrayBuffer(der),
    params,
    true,
    ["sign"],
  );
  const jwk = await subtle.exportKey("jwk", privateKey);
  const { key_ops: _ops, ext: _ext, ...pub } = publicJwk(jwk);
  return subtle.importKey("jwk", pub, params, false, ["verify"]);
}

async function importSigningKey(
  alg: JwsAlgorithm,
  keyText: string,
  usage: KeyUsage,
  options: { secretEncoding: HmacSecretEncoding; kid: string | null },
): Promise<ImportedKey> {
  const spec = SPECS[alg];

  if (spec.family === "hmac") {
    // A JSON secret could be a JWK of kty "oct"; anything else is the secret.
    if (keyText.trim().startsWith("{")) {
      let parsed: KeyInput | null = null;
      try {
        parsed = parseJsonKey(keyText.trim());
      } catch {
        parsed = null;
      }
      if (parsed && parsed.kind !== "pem") {
        const jwk =
          parsed.kind === "jwks"
            ? selectFromJwks(parsed.keys, alg, options.kid, usage)
            : parsed.jwk;
        if (typeof jwk.k !== "string") {
          throw new Error('An HMAC JWK needs its key material in "k"');
        }
        let length: number;
        try {
          length = base64ToBytes(base64UrlToBase64(jwk.k)).length;
        } catch {
          throw new Error('The JWK\'s "k" is not valid Base64URL');
        }
        return {
          key: await importJwk(jwk, alg, usage),
          warnings: hmacLengthWarnings(length, alg),
        };
      }
    }
    const bytes = decodeHmacSecret(keyText, options.secretEncoding);
    const key = await requireSubtle().importKey(
      "raw",
      toArrayBuffer(bytes),
      importParams(spec),
      false,
      [usage],
    );
    return {
      key,
      warnings: secretWarnings(keyText, bytes, alg, options.secretEncoding),
    };
  }

  const input = parseKeyInput(keyText);
  let key: CryptoKey;
  try {
    if (input.kind === "pem") {
      key = await importPem(input.label, input.der, alg, usage);
    } else {
      const jwk =
        input.kind === "jwks"
          ? selectFromJwks(input.keys, alg, options.kid, usage)
          : input.jwk;
      key = await importJwk(jwk, alg, usage);
    }
  } catch (e) {
    // Our own messages already say what is wrong; Web Crypto's DataError
    // ("Invalid keyData") does not, so translate it into what was expected.
    if (e instanceof Error && !(e instanceof DOMException)) throw e;
    throw new Error(`This key cannot be used here: ${keyRequirement(alg)}`);
  }
  return { key, warnings: keyWarnings(key, alg) };
}

// ── Signing ────────────────────────────────────────────────────────────────

export interface SignJwtOptions {
  alg: JwsAlgorithm;
  /** Header JSON. `alg` is always set from `alg`; empty means no extras. */
  header: string;
  /** Claims set JSON. */
  payload: string;
  /** HMAC secret, or a PKCS#8 PEM / private JWK. */
  key: string;
  secretEncoding?: HmacSecretEncoding;
}

export interface SignJwtResult {
  token: string;
  warnings: string[];
}

export async function signJwt(options: SignJwtOptions): Promise<SignJwtResult> {
  const { alg } = options;
  if (!isJwsAlgorithm(alg)) throw new Error(`Unsupported algorithm "${alg}"`);

  const extraHeader = options.header.trim()
    ? parseJsonObject(options.header, "Header")
    : {};
  if (!options.payload.trim()) throw new Error("Payload is required");
  const payload = parseJsonObject(options.payload, "Payload");

  // A token this tool signs must be one it can verify, so no extensions:
  // crit names extensions a verifier must understand (RFC 7515 §4.1.11), and
  // b64:false (RFC 7797) changes what is signed and is not usable in a JWT.
  if (extraHeader.crit !== undefined) {
    throw new Error(
      "The header lists critical extensions (crit). This tool supports none, and a verifier that does not understand them must reject the token.",
    );
  }
  if (extraHeader.b64 === false) {
    throw new Error(
      'b64:false (RFC 7797 unencoded payload) cannot be used in a JWT; remove "b64" from the header.',
    );
  }

  // alg leads, and overrides any alg the header text carried.
  const { alg: _ignored, ...rest } = extraHeader;
  const header = { alg, ...rest };

  const kid = typeof extraHeader.kid === "string" ? extraHeader.kid : null;
  const { key, warnings } = await importSigningKey(alg, options.key, "sign", {
    secretEncoding: options.secretEncoding ?? "utf8",
    kid,
  });

  const signingInput = `${base64UrlEncodeText(JSON.stringify(header))}.${base64UrlEncodeText(JSON.stringify(payload))}`;
  const signature = await requireSubtle().sign(
    operationParams(SPECS[alg]),
    key,
    toArrayBuffer(textEncoder.encode(signingInput)),
  );
  const encoded = base64ToBase64Url(bytesToBase64(new Uint8Array(signature)));
  return { token: `${signingInput}.${encoded}`, warnings };
}

// ── Verification ───────────────────────────────────────────────────────────

export interface VerifyJwtOptions {
  token: string;
  /** HMAC secret, or a PEM (public or private) / JWK / JWK Set. */
  key: string;
  secretEncoding?: HmacSecretEncoding;
  /** Milliseconds since the epoch; injectable for tests. */
  now?: number;
}

export interface VerifyJwtResult {
  valid: boolean;
  /** Why an invalid result is invalid, when there is more to say than "no". */
  reason: string | null;
  alg: JwsAlgorithm;
  kid: string | null;
  header: Record<string, unknown>;
  payload: Record<string, unknown>;
  expiresAt: Date | null;
  notBefore: Date | null;
  isExpired: boolean;
  isNotYetValid: boolean;
  /** Key-quality warnings; claim timing is reported through the flags above. */
  warnings: string[];
}

/** A token's `alg` when it is one this module supports, otherwise null. */
export function tokenAlgorithm(token: string): JwsAlgorithm | null {
  const decoded = decodeJwt(token).decoded;
  const alg = decoded?.header.alg;
  return isJwsAlgorithm(alg) ? alg : null;
}

export async function verifyJwt(
  options: VerifyJwtOptions,
): Promise<VerifyJwtResult> {
  const cleaned = options.token.trim().replace(/^Bearer\s+/i, "");
  if (!cleaned) throw new Error("Token is required");

  const parts = cleaned.split(".");
  if (parts.length === 5) {
    throw new Error(
      "This is an encrypted token (JWE). It can be decrypted, not verified.",
    );
  }

  const decoded = decodeJwt(cleaned);
  if (decoded.error || !decoded.decoded) {
    throw new Error(decoded.error ?? "Invalid JWT");
  }
  const { header, payload } = decoded.decoded;

  const alg = header.alg;
  if (alg === "none") {
    throw new Error(
      'This token is unsecured (alg: "none"): it has no signature to verify, and no verifier should accept it.',
    );
  }
  if (!isJwsAlgorithm(alg)) {
    throw new Error(
      typeof alg === "string"
        ? `Unsupported algorithm "${alg}"`
        : 'The token header has no "alg"',
    );
  }

  // RFC 7515 §4.1.11: a verifier that does not understand every listed
  // extension must reject the token. This one understands none.
  if (header.crit !== undefined) {
    throw new Error(
      `The token marks header parameters as critical (crit: ${JSON.stringify(header.crit)}). This verifier does not support them, so RFC 7515 requires rejecting the token.`,
    );
  }

  // RFC 7797 §7: b64:false means the payload is signed unencoded, which a
  // JWT never is. Verifying it as a normal JWS would report a misleading valid.
  if (header.b64 === false) {
    throw new Error(
      "The token header sets b64:false (RFC 7797 unencoded payload), which JWTs cannot use.",
    );
  }

  const [headerB64, payloadB64, signatureB64] = parts;
  if (!signatureB64) throw new Error("The token has no signature");

  let signature: Uint8Array;
  try {
    signature = base64ToBytes(base64UrlToBase64(signatureB64));
  } catch {
    throw new Error("The signature is not valid Base64URL");
  }

  const kid = typeof header.kid === "string" ? header.kid : null;
  const { key, warnings } = await importSigningKey(alg, options.key, "verify", {
    secretEncoding: options.secretEncoding ?? "utf8",
    kid,
  });

  const spec = SPECS[alg];
  let valid = false;
  let reason: string | null = null;
  if (spec.signatureBytes && signature.length !== spec.signatureBytes) {
    reason = `${alg} signatures are ${spec.signatureBytes} bytes; this one is ${signature.length}. JWS uses raw r||s, not DER.`;
  } else {
    valid = await requireSubtle().verify(
      operationParams(spec),
      key,
      toArrayBuffer(signature),
      toArrayBuffer(textEncoder.encode(`${headerB64}.${payloadB64}`)),
    );
  }

  const now = options.now ?? Date.now();
  const { expiresAt, notBefore } = decoded;
  return {
    valid,
    reason,
    alg,
    kid,
    header,
    payload,
    expiresAt,
    notBefore,
    isExpired: expiresAt !== null && now >= expiresAt.getTime(),
    isNotYetValid: notBefore !== null && now < notBefore.getTime(),
    warnings,
  };
}
