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
const SET = 17;

// ── DER ────────────────────────────────────────────────────────────────────

function content(der: Uint8Array, node: Asn1Node): Uint8Array {
  const start = node.offset + node.headerLength;
  return der.subarray(start, start + node.length);
}

function universal(node: Asn1Node | undefined, tag: number): Asn1Node {
  if (
    node?.tagClass !== "universal" ||
    node.tagNumber !== tag ||
    node.constructed !== (tag === SEQUENCE || tag === SET)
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

/** The whole bytes a BIT STRING holds; a key never has bits to spare. */
function wholeBytes(bitString: Uint8Array): Uint8Array {
  if (bitString[0] !== 0) throw new Error("Unexpected unused bits");
  return bitString.subarray(1);
}

function bits(der: Uint8Array, node: Asn1Node | undefined): Uint8Array {
  return wholeBytes(content(der, universal(node, BIT_STRING)));
}

function checkVersion(
  der: Uint8Array,
  node: Asn1Node | undefined,
  expected: number,
): void {
  const version = content(der, universal(node, INTEGER));
  if (version.length !== 1 || version[0] !== expected) {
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

/** PKCS#8 attributes, `[0] IMPLICIT SET OF SEQUENCE { type OID, values SET }`. */
function checkAttributes(der: Uint8Array, node: Asn1Node): void {
  if (!node.constructed) throw new Error("Unexpected DER element");
  for (const attribute of node.children ?? []) {
    const parts = universal(attribute, SEQUENCE).children ?? [];
    if (parts.length !== 2) throw new Error("Unexpected DER element");
    decodeOid(content(der, universal(parts[0], OID)));
    universal(parts[1], SET);
  }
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
  const [algorithm, key, ...rest] = sequence(der);
  if (rest.length > 0) throw new Error("Unexpected DER element");
  checkAlgorithm(der, algorithm, curve);
  return publicOnly(bits(der, key), curve);
}

/** A `BEGIN PRIVATE KEY` (PKCS#8, RFC 5958) around RFC 5915 or RFC 8410. */
export function readPkcs8(der: Uint8Array, curve: EcCurve): EcKey {
  const [version, algorithm, wrapped, ...optional] = sequence(der);
  checkAlgorithm(der, algorithm, curve);
  const [attributes, publicField] = optionalFields(optional);
  // Attributes say nothing about the key itself, so only their form counts.
  if (attributes) checkAttributes(der, attributes);
  // Version 2 (written 1) is the one that carries a public key.
  checkVersion(der, version, publicField ? 1 : 0);
  const included: Uint8Array[] = [];
  if (publicField) {
    // [1] IMPLICIT BIT STRING, so the tag says nothing about the type.
    if (publicField.constructed) throw new Error("Unexpected DER element");
    included.push(wholeBytes(content(der, publicField)));
  }
  const inner = content(der, universal(wrapped, OCTET_STRING));

  if (curve === "Ed25519") {
    const secret = universal(readDerElement(inner), OCTET_STRING);
    if (secret.headerLength + secret.length !== inner.length) {
      throw new Error("Bytes after the key");
    }
    return withSecret(content(inner, secret), curve, included);
  }

  const [innerVersion, secret, ...fields] = sequence(inner);
  checkVersion(inner, innerVersion, 1);
  const [parameters, innerPublic] = optionalFields(fields);
  if (parameters) {
    const oid = universal(explicit(parameters), OID);
    if (decodeOid(content(inner, oid)) !== NIST[curve].oid) {
      throw new Error("Another curve");
    }
  }
  if (innerPublic) included.push(bits(inner, explicit(innerPublic)));

  // RFC 5915 fixes the length, but some old software drops leading zeros. A
  // damaged key looks the same, so a short one needs a public key to match.
  const scalar = content(inner, universal(secret, OCTET_STRING));
  const { bytes } = NIST[curve];
  if (scalar.length >= bytes) return withSecret(scalar, curve, included);
  if (scalar.length === 0 || included.length === 0) {
    throw new Error("The private key is too short");
  }
  const padded = new Uint8Array(bytes);
  padded.set(scalar, bytes - scalar.length);
  return withSecret(padded, curve, included);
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
    ? withSecret(member(jwk.d, length), curve, [publicKey])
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

/** Derives the public key; any stored with the secret have to match it. */
function withSecret(
  secretKey: Uint8Array,
  curve: EcCurve,
  included: Uint8Array[],
): EcKey {
  let matches: boolean;
  let publicKey: Uint8Array;
  if (curve === "Ed25519") {
    publicKey = ed25519.getPublicKey(secretKey);
    matches = included.every((stored) => equalBytes(stored, publicKey));
  } else {
    const nist = NIST[curve].curve;
    publicKey = nist.getPublicKey(secretKey, false);
    // A stored key may be compressed, so compare points, not bytes.
    const point = nist.Point.fromBytes(publicKey);
    matches = included.every((stored) =>
      nist.Point.fromBytes(stored).equals(point),
    );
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
