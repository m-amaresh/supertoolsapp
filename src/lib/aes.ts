import {
  base64ToBase64Url,
  base64ToBytes,
  base64UrlToBase64,
  bytesToBase64,
  toArrayBuffer,
} from "./bytes";
import { MAX_INPUT_SIZE } from "./constants";

export type AesTextEncoding = "utf8" | "latin1" | "hex";

/**
 * v2 authenticates every field except `ct` as AES-GCM additional data, so a
 * changed name, type, salt or iteration count fails decryption. v1 payloads
 * (no additional data) still decrypt, but their name/type were never
 * authenticated.
 */
export interface AesPayload {
  v: 1 | 2;
  alg: "A256GCM";
  kdf: "PBKDF2-SHA256";
  it: number;
  salt: string;
  iv: string;
  ct: string;
  name?: string;
  type?: string;
}

const PAYLOAD_PREFIX = "st-aesgcm:";
const MIN_PBKDF2_ITERATIONS = 100_000;
const MAX_PBKDF2_ITERATIONS = 1_000_000;
const MAX_B64URL_FIELD_LENGTH = 64 * 1024 * 1024;
const MAX_METADATA_LENGTH = 512;

/** The largest file the tool encrypts. */
export const MAX_AES_FILE_BYTES = 32 * 1024 * 1024;

const base64Chars = (bytes: number) => Math.ceil(bytes / 3) * 4;
/** JSON for one metadata field, `,"name":"…"`, in UTF-8 bytes. */
const metadataBytes = (value: string | undefined) =>
  value === undefined
    ? 0
    : 10 + new TextEncoder().encode(JSON.stringify(value)).length;
// The most one character of metadata can take in JSON: a \u00XX escape.
const WORST_METADATA_BYTES = 10 + 2 + MAX_METADATA_LENGTH * 6;

function payloadLength(
  plaintextBytes: number,
  nameBytes: number,
  typeBytes: number,
): number {
  // {"v":2,"alg":"A256GCM","kdf":"PBKDF2-SHA256","it":1000000,
  //  "salt":"<22>","iv":"<16>","ct":"<…>"} is under 160 bytes besides ct.
  const json = 160 + base64Chars(plaintextBytes + 16) + nameBytes + typeBytes;
  return PAYLOAD_PREFIX.length + base64Chars(json);
}

/**
 * At least as long as the st-aesgcm payload of `plaintextBytes` bytes with
 * this file name and type: ciphertext and tag in Base64url, inside JSON,
 * inside Base64url again, so about 1.78 times the file.
 */
export function maxAesPayloadLength(
  plaintextBytes: number,
  name?: string,
  type?: string,
): number {
  return payloadLength(
    plaintextBytes,
    metadataBytes(boundedMetadata(name)),
    metadataBytes(boundedMetadata(type)),
  );
}

/**
 * The largest payload file decrypt accepts: what the largest accepted file
 * encrypts to, so anything this tool encrypts it can decrypt again.
 */
export const MAX_AES_PAYLOAD_BYTES = payloadLength(
  MAX_AES_FILE_BYTES,
  WORST_METADATA_BYTES,
  WORST_METADATA_BYTES,
);

// Canonical encoding of the authenticated header fields. A fixed-order array
// keeps it independent of how the JSON object was written or parsed.
function additionalData(payload: AesPayload): ArrayBuffer {
  return toArrayBuffer(
    new TextEncoder().encode(
      JSON.stringify([
        payload.v,
        payload.alg,
        payload.kdf,
        payload.it,
        payload.salt,
        payload.iv,
        payload.name ?? null,
        payload.type ?? null,
      ]),
    ),
  );
}

function boundedMetadata(value: unknown): string | undefined {
  return typeof value === "string" && value.length <= MAX_METADATA_LENGTH
    ? value
    : undefined;
}

function gcmParams(payload: AesPayload, iv: Uint8Array): AesGcmParams {
  return payload.v === 2
    ? {
        name: "AES-GCM",
        iv: toArrayBuffer(iv),
        additionalData: additionalData(payload),
      }
    : { name: "AES-GCM", iv: toArrayBuffer(iv) };
}

// Derive a 256-bit AES-GCM key from a passphrase using PBKDF2-SHA256.
async function deriveKey(
  passphrase: string,
  salt: Uint8Array,
  iterations: number,
): Promise<CryptoKey> {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) {
    throw new Error("Web Crypto API is not available in this environment");
  }

  const baseKey = await subtle.importKey(
    "raw",
    new TextEncoder().encode(passphrase),
    "PBKDF2",
    false,
    ["deriveKey"],
  );

  return subtle.deriveKey(
    {
      name: "PBKDF2",
      hash: "SHA-256",
      salt: toArrayBuffer(salt),
      iterations,
    },
    baseKey,
    {
      name: "AES-GCM",
      length: 256,
    },
    false,
    ["encrypt", "decrypt"],
  );
}

// Encrypt arbitrary bytes with AES-256-GCM. Generates a random 16-byte salt
// and 12-byte IV, derives the key via PBKDF2, and returns a structured payload
// containing all values needed for decryption.
export async function encryptBytesAesGcm(
  plaintext: Uint8Array,
  passphrase: string,
  options: { iterations?: number; name?: string; type?: string } = {},
): Promise<AesPayload> {
  if (!passphrase) {
    throw new Error("Passphrase is required");
  }

  const subtle = globalThis.crypto?.subtle;
  if (!subtle) {
    throw new Error("Web Crypto API is not available in this environment");
  }

  const iterations = options.iterations ?? 250000;
  if (
    iterations < MIN_PBKDF2_ITERATIONS ||
    iterations > MAX_PBKDF2_ITERATIONS
  ) {
    throw new Error(
      `PBKDF2 iterations must be between ${MIN_PBKDF2_ITERATIONS} and ${MAX_PBKDF2_ITERATIONS}`,
    );
  }
  const salt = globalThis.crypto.getRandomValues(new Uint8Array(16));
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveKey(passphrase, salt, iterations);

  const header: AesPayload = {
    v: 2,
    alg: "A256GCM",
    kdf: "PBKDF2-SHA256",
    it: iterations,
    salt: base64ToBase64Url(bytesToBase64(salt)),
    iv: base64ToBase64Url(bytesToBase64(iv)),
    ct: "",
    // Parsing drops over-long metadata, so omit it here too; otherwise the
    // authenticated data would differ and a genuine payload could not decrypt.
    name: boundedMetadata(options.name),
    type: boundedMetadata(options.type),
  };

  const encrypted = await subtle.encrypt(
    gcmParams(header, iv),
    key,
    toArrayBuffer(plaintext),
  );

  return {
    ...header,
    ct: base64ToBase64Url(bytesToBase64(new Uint8Array(encrypted))),
  };
}

/**
 * The bytes a payload holds, refusing one that could not have come from
 * encryption: iterations out of bounds, or a wrong length.
 */
function payloadBytes(payload: AesPayload) {
  if (
    !Number.isInteger(payload.it) ||
    payload.it < MIN_PBKDF2_ITERATIONS ||
    payload.it > MAX_PBKDF2_ITERATIONS
  ) {
    throw new Error(
      `Invalid PBKDF2 iterations in payload (allowed ${MIN_PBKDF2_ITERATIONS}-${MAX_PBKDF2_ITERATIONS})`,
    );
  }
  const salt = base64ToBytes(base64UrlToBase64(payload.salt));
  const iv = base64ToBytes(base64UrlToBase64(payload.iv));
  const ciphertext = base64ToBytes(base64UrlToBase64(payload.ct));
  if (salt.length !== 16) {
    throw new Error("Invalid payload salt");
  }
  if (iv.length !== 12) {
    throw new Error("Invalid payload IV");
  }
  // AES-GCM output is ciphertext || 16-byte auth tag, so the minimum valid
  // length is 16 bytes (0-byte plaintext produces just the tag).
  if (ciphertext.length < 16) {
    throw new Error("Invalid payload ciphertext");
  }
  return { salt, iv, ciphertext };
}

// Decrypt an AesPayload. Validates the payload structure and iteration bounds
// before attempting decryption. A wrong passphrase surfaces as a clear error.
export async function decryptPayloadAesGcm(
  payload: AesPayload,
  passphrase: string,
): Promise<Uint8Array> {
  if (!passphrase) {
    throw new Error("Passphrase is required");
  }

  if (
    (payload.v !== 1 && payload.v !== 2) ||
    payload.alg !== "A256GCM" ||
    payload.kdf !== "PBKDF2-SHA256"
  ) {
    throw new Error("Unsupported payload format");
  }
  const { salt, iv, ciphertext } = payloadBytes(payload);

  const subtle = globalThis.crypto?.subtle;
  if (!subtle) {
    throw new Error("Web Crypto API is not available in this environment");
  }

  const key = await deriveKey(passphrase, salt, payload.it);

  let decrypted: ArrayBuffer;
  try {
    decrypted = await subtle.decrypt(
      gcmParams(payload, iv),
      key,
      toArrayBuffer(ciphertext),
    );
  } catch {
    throw new Error("Decryption failed. Check passphrase or payload integrity");
  }

  return new Uint8Array(decrypted);
}

// Serialize to the portable "st-aesgcm:<base64url>" wire format.
export function serializeAesPayload(payload: AesPayload): string {
  return `${PAYLOAD_PREFIX}${base64ToBase64Url(
    bytesToBase64(new TextEncoder().encode(JSON.stringify(payload))),
  )}`;
}

// Parse either the "st-aesgcm:" wire format or a raw JSON payload.
export function parseAesPayload(input: string): AesPayload {
  const trimmed = input.trim();

  if (trimmed.startsWith(PAYLOAD_PREFIX)) {
    const encoded = trimmed.slice(PAYLOAD_PREFIX.length);
    if (encoded.length > MAX_B64URL_FIELD_LENGTH) {
      throw new Error("Encrypted payload is too large");
    }
    const json = new TextDecoder().decode(
      base64ToBytes(base64UrlToBase64(encoded)),
    );
    return validatePayloadShape(JSON.parse(json));
  }

  if (trimmed.startsWith("{") && trimmed.endsWith("}")) {
    return validatePayloadShape(JSON.parse(trimmed));
  }

  throw new Error("Invalid encrypted payload format");
}

/**
 * Whether text is an st-aesgcm payload exactly as `serializeAesPayload` writes
 * it, and so is not plaintext. Parsing ignores what it does not know, such as
 * an added note, so the text has to match what its fields write back. Anything
 * over the text limit counts as not one, since this runs as a page is left and
 * a payload can be tens of megabytes.
 */
export function isAesPayload(text: string): boolean {
  if (text.length > MAX_INPUT_SIZE) return false;
  try {
    const payload = parseAesPayload(text);
    payloadBytes(payload);
    return serializeAesPayload(payload) === text.trim();
  } catch {
    return false;
  }
}

function validatePayloadShape(value: unknown): AesPayload {
  if (!value || typeof value !== "object") {
    throw new Error("Invalid encrypted payload object");
  }

  const payload = value as Record<string, unknown>;

  const isValidB64Url = (v: unknown) =>
    typeof v === "string" &&
    v.length > 0 &&
    v.length <= MAX_B64URL_FIELD_LENGTH &&
    /^[A-Za-z0-9\-_]+$/.test(v);

  if (
    (payload.v !== 1 && payload.v !== 2) ||
    payload.alg !== "A256GCM" ||
    payload.kdf !== "PBKDF2-SHA256" ||
    !Number.isInteger(payload.it) ||
    !isValidB64Url(payload.salt) ||
    !isValidB64Url(payload.iv) ||
    !isValidB64Url(payload.ct)
  ) {
    throw new Error("Invalid encrypted payload format");
  }

  return {
    v: payload.v as 1 | 2,
    alg: "A256GCM",
    kdf: "PBKDF2-SHA256",
    it: payload.it as number,
    salt: payload.salt as string,
    iv: payload.iv as string,
    ct: payload.ct as string,
    name: boundedMetadata(payload.name),
    type: boundedMetadata(payload.type),
  };
}
