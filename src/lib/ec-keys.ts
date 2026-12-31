import { ed25519 } from "@noble/curves/ed25519.js";
import { p256, p384, p521 } from "@noble/curves/nist.js";
import { equalBytes } from "@noble/curves/utils.js";
import { type Asn1Node, decodeOid, readDerElement } from "./asn1";
import { base64ToBytes, base64UrlToBase64 } from "./bytes";

/**
 * ECDSA and Ed25519 for JWT signatures, on `@noble/curves`, which takes raw
 * key bytes: this module reads them out of SPKI, PKCS#8 and JWK, and refuses a
 * key that is malformed, on another curve or not a valid point. Loaded on
 * demand by jwt-sign.ts, which words the error; the messages here are not
 * shown.
 */

export type EcCurve = "P-256" | "P-384" | "P-521" | "Ed25519";

export interface EcKey {
  publicKey: Uint8Array;
  /** Null for a public key. */
  secretKey: Uint8Array | null;
}

const NIST = {
  "P-256": { curve: p256, oid: "1.2.840.10045.3.1.7", bytes: 32 },
  "P-384": { curve: p384, oid: "1.3.132.0.34", bytes: 48 },
  "P-521": { curve: p521, oid: "1.3.132.0.35", bytes: 66 },
} as const;

const EC_PUBLIC_KEY_OID = "1.2.840.10045.2.1";
const ED25519_OID = "1.3.101.112";
const ED25519_BYTES = 32;

const INTEGER = 2;
const BIT_STRING = 3;
const OCTET_STRING = 4;
const OID = 6;
const SEQUENCE = 16;

// ── DER ────────────────────────────────────────────────────────────────────

function content(der: Uint8Array, node: Asn1Node): Uint8Array {
  const start = node.offset + node.headerLength;
  return der.subarray(start, start + node.length);
}

function universal(node: Asn1Node | undefined, tag: number): Asn1Node {
  if (
    node?.tagClass !== "universal" ||
    node.tagNumber !== tag ||
    node.constructed !== (tag === SEQUENCE)
  ) {
    throw new Error("Unexpected DER element");
  }
  return node;
}

/** The elements of a SEQUENCE that fills `der` exactly. */
function sequence(der: Uint8Array): Asn1Node[] {
  const node = universal(readDerElement(der), SEQUENCE);
  if (node.headerLength + node.length !== der.length) {
    throw new Error("Bytes after the key");
  }
  return node.children ?? [];
}

function bits(der: Uint8Array, node: Asn1Node | undefined): Uint8Array {
  const bytes = content(der, universal(node, BIT_STRING));
  if (bytes[0] !== 0) throw new Error("Unexpected unused bits");
  return bytes.subarray(1);
}

function checkVersion(
  der: Uint8Array,
  node: Asn1Node | undefined,
  allowed: number[],
): void {
  const version = content(der, universal(node, INTEGER));
  if (version.length !== 1 || !allowed.includes(version[0])) {
    throw new Error("Unexpected version");
  }
}

/**
 * The optional [0] and [1] fields that end both private key structures, each
 * at most once and in order. Anything else is refused.
 */
function optionalFields(
  nodes: Asn1Node[],
): [Asn1Node | undefined, Asn1Node | undefined] {
  const rest = [...nodes];
  const take = (tag: number) =>
    rest[0]?.tagClass === "context" && rest[0].tagNumber === tag
      ? rest.shift()
      : undefined;
  const fields: [Asn1Node | undefined, Asn1Node | undefined] = [
    take(0),
    take(1),
  ];
  if (rest.length > 0) throw new Error("Unexpected DER element");
  return fields;
}

/** The one element inside an EXPLICIT tag. */
function explicit(node: Asn1Node): Asn1Node {
  if (node.children?.length !== 1) throw new Error("Unexpected DER element");
  return node.children[0];
}

function checkAlgorithm(
  der: Uint8Array,
  node: Asn1Node | undefined,
  curve: EcCurve,
): void {
  const parts = universal(node, SEQUENCE).children ?? [];
  const oids = parts.map((part) =>
    decodeOid(content(der, universal(part, OID))),
  );
  const expected =
    curve === "Ed25519" ? [ED25519_OID] : [EC_PUBLIC_KEY_OID, NIST[curve].oid];
  if (oids.join() !== expected.join()) throw new Error("Another algorithm");
}

/** A `BEGIN PUBLIC KEY` (SubjectPublicKeyInfo, RFC 5280). */
export function readSpki(der: Uint8Array, curve: EcCurve): EcKey {
  const [algorithm, key] = sequence(der);
  checkAlgorithm(der, algorithm, curve);
  return publicOnly(bits(der, key), curve);
}

/** A `BEGIN PRIVATE KEY` (PKCS#8, RFC 5958) around RFC 5915 or RFC 8410. */
export function readPkcs8(der: Uint8Array, curve: EcCurve): EcKey {
  const [version, algorithm, wrapped, ...optional] = sequence(der);
  checkVersion(der, version, [0, 1]);
  checkAlgorithm(der, algorithm, curve);
  // [0] holds attributes, which say nothing about the key itself.
  const [, storedPublic] = optionalFields(optional);
  const inner = content(der, universal(wrapped, OCTET_STRING));

  if (curve === "Ed25519") {
    const secret = universal(readDerElement(inner), OCTET_STRING);
    if (secret.headerLength + secret.length !== inner.length) {
      throw new Error("Bytes after the key");
    }
    // The public key, if included: [1] IMPLICIT BIT STRING.
    const publicKey = storedPublic && content(der, storedPublic).subarray(1);
    return withSecret(content(inner, secret), curve, publicKey);
  }

  const [innerVersion, secret, ...fields] = sequence(inner);
  checkVersion(inner, innerVersion, [1]);
  const [parameters, included] = optionalFields(fields);
  if (parameters) {
    const oid = universal(explicit(parameters), OID);
    if (decodeOid(content(inner, oid)) !== NIST[curve].oid) {
      throw new Error("Another curve");
    }
  }
  return withSecret(
    padScalar(content(inner, universal(secret, OCTET_STRING)), curve),
    curve,
    included && bits(inner, explicit(included)),
  );
}

/** Some old software drops a private key's leading zero bytes. */
function padScalar(
  scalar: Uint8Array,
  curve: Exclude<EcCurve, "Ed25519">,
): Uint8Array {
  const { bytes } = NIST[curve];
  if (scalar.length === 0 || scalar.length >= bytes) return scalar;
  const padded = new Uint8Array(bytes);
  padded.set(scalar, bytes - scalar.length);
  return padded;
}

// ── JWK ────────────────────────────────────────────────────────────────────

function member(value: unknown, length: number): Uint8Array {
  if (typeof value !== "string") throw new Error("Missing JWK member");
  const bytes = base64ToBytes(base64UrlToBase64(value));
  if (bytes.length !== length) throw new Error("Wrong JWK member length");
  return bytes;
}

/** An EC or OKP JWK (RFC 7518 §6.2, RFC 8037); `d` is read only for signing. */
export function readEcJwk(
  jwk: JsonWebKey,
  curve: EcCurve,
  usage: "sign" | "verify",
): EcKey {
  let publicKey: Uint8Array;
  let length: number;
  if (curve === "Ed25519") {
    length = ED25519_BYTES;
    publicKey = member(jwk.x, length);
  } else {
    length = NIST[curve].bytes;
    publicKey = new Uint8Array(1 + 2 * length);
    publicKey[0] = 4; // uncompressed point
    publicKey.set(member(jwk.x, length), 1);
    publicKey.set(member(jwk.y, length), 1 + length);
  }
  return usage === "sign"
    ? withSecret(member(jwk.d, length), curve, publicKey)
    : publicOnly(publicKey, curve);
}

// ── Keys and signatures ────────────────────────────────────────────────────

function publicOnly(publicKey: Uint8Array, curve: EcCurve): EcKey {
  const valid =
    curve === "Ed25519"
      ? ed25519.utils.isValidPublicKey(publicKey, false)
      : NIST[curve].curve.utils.isValidPublicKey(publicKey);
  if (!valid) throw new Error("Not a point on the curve");
  return { publicKey, secretKey: null };
}

/** Derives the public key; one stored next to the secret has to match it. */
function withSecret(
  secretKey: Uint8Array,
  curve: EcCurve,
  included: Uint8Array | undefined,
): EcKey {
  let matches = true;
  let publicKey: Uint8Array;
  if (curve === "Ed25519") {
    publicKey = ed25519.getPublicKey(secretKey);
    if (included) matches = equalBytes(included, publicKey);
  } else {
    const nist = NIST[curve].curve;
    publicKey = nist.getPublicKey(secretKey, false);
    // The stored key may be compressed, so compare points, not bytes.
    if (included) {
      matches = nist.Point.fromBytes(included).equals(
        nist.Point.fromBytes(publicKey),
      );
    }
  }
  if (!matches) throw new Error("The public key belongs to another secret");
  return { publicKey, secretKey };
}

/** ECDSA hashes with the SHA-2 that ES256, ES384 and ES512 name. */
export function signEc(
  curve: EcCurve,
  message: Uint8Array,
  secretKey: Uint8Array,
): Uint8Array {
  return curve === "Ed25519"
    ? ed25519.sign(message, secretKey)
    : NIST[curve].curve.sign(message, secretKey);
}

/** False for a signature that is malformed as well as for a wrong one. */
export function verifyEc(
  curve: EcCurve,
  signature: Uint8Array,
  message: Uint8Array,
  publicKey: Uint8Array,
): boolean {
  if (curve === "Ed25519") {
    // zip215: false is RFC 8032's stricter reading, as browsers verify.
    return (
      signature.length === 2 * ED25519_BYTES &&
      ed25519.verify(signature, message, publicKey, { zip215: false })
    );
  }
  // JWS has no low-S rule: about half of all valid signatures are high-S.
  return (
    signature.length === 2 * NIST[curve].bytes &&
    NIST[curve].curve.verify(signature, message, publicKey, { lowS: false })
  );
}
