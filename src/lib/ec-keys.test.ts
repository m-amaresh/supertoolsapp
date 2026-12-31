import {
  createPrivateKey,
  generateKeyPairSync,
  type KeyObject,
  sign as nodeSign,
  verify as nodeVerify,
} from "node:crypto";
import { p256, p384, p521 } from "@noble/curves/nist.js";
import { describe, expect, it } from "vitest";
import {
  type EcCurve,
  readEcJwk,
  readPkcs8,
  readSpki,
  signEc,
  verifyEc,
} from "./ec-keys";

const MESSAGE = new TextEncoder().encode("header.payload");
const CURVES = ["P-256", "P-384", "P-521", "Ed25519"] as const;
const HASHES = {
  "P-256": "sha256",
  "P-384": "sha384",
  "P-521": "sha512",
  Ed25519: null,
} as const;

function pair(curve: EcCurve) {
  return curve === "Ed25519"
    ? generateKeyPairSync("ed25519")
    : generateKeyPairSync("ec", { namedCurve: curve });
}
const spki = (key: KeyObject) =>
  new Uint8Array(key.export({ type: "spki", format: "der" }));
const pkcs8 = (key: KeyObject) =>
  new Uint8Array(key.export({ type: "pkcs8", format: "der" }));
const jwk = (key: KeyObject) => key.export({ format: "jwk" }) as JsonWebKey;
const bytes = (hex: string) => new Uint8Array(Buffer.from(hex, "hex"));

/** One DER element, for lengths below 65,536. */
function der(tag: number, ...parts: Uint8Array[]): Uint8Array {
  const body = Buffer.concat(parts);
  const n = body.length;
  const length = n < 128 ? [n] : n < 256 ? [0x81, n] : [0x82, n >> 8, n & 0xff];
  return new Uint8Array(Buffer.concat([Buffer.from([tag, ...length]), body]));
}
const P256_ALGORITHM = der(
  0x30,
  bytes("06072a8648ce3d0201"),
  bytes("06082a8648ce3d030107"),
);
const ED25519_ALGORITHM = bytes("300506032b6570");
/** The [1] field of PKCS#8 v2: a BIT STRING under an implicit tag. */
const outerPublic = (point: Uint8Array, unusedBits = 0) =>
  der(0x81, new Uint8Array([unusedBits]), point);
/** A P-256 PKCS#8 key around the given ECPrivateKey fields. */
const p256Pkcs8 = (...fields: Uint8Array[]) =>
  der(
    0x30,
    bytes("020100"),
    P256_ALGORITHM,
    der(0x04, der(0x30, bytes("020101"), ...fields)),
  );

describe.each(CURVES)("%s keys", (curve) => {
  const { publicKey, privateKey } = pair(curve);

  it("reads the same key from SPKI, PKCS#8 and JWK", () => {
    const fromSpki = readSpki(spki(publicKey), curve).publicKey;
    const fromPkcs8 = readPkcs8(pkcs8(privateKey), curve);
    const fromJwk = readEcJwk(jwk(privateKey), curve, "sign");
    expect(fromPkcs8.publicKey).toEqual(fromSpki);
    expect(fromJwk.publicKey).toEqual(fromSpki);
    expect(fromJwk.secretKey).toEqual(fromPkcs8.secretKey);
    const verifying = readEcJwk(jwk(privateKey), curve, "verify");
    expect(verifying).toEqual({ publicKey: fromSpki, secretKey: null });
  });

  it("signs for Node and verifies what Node signs", () => {
    const { secretKey, publicKey: point } = readPkcs8(pkcs8(privateKey), curve);
    const options = { dsaEncoding: "ieee-p1363" } as const;
    const ours = signEc(curve, MESSAGE, secretKey as Uint8Array);
    expect(
      nodeVerify(HASHES[curve], MESSAGE, { key: publicKey, ...options }, ours),
    ).toBe(true);
    // Enough signatures that some of them are certainly high-S.
    for (let i = 0; i < 24; i++) {
      const theirs = new Uint8Array(
        nodeSign(HASHES[curve], MESSAGE, { key: privateKey, ...options }),
      );
      expect(verifyEc(curve, theirs, MESSAGE, point)).toBe(true);
      theirs[i] ^= 1;
      expect(verifyEc(curve, theirs, MESSAGE, point)).toBe(false);
    }
  });

  it("returns false for a malformed signature", () => {
    const { publicKey: point } = readSpki(spki(publicKey), curve);
    const { length } = nodeSign(HASHES[curve], MESSAGE, {
      key: privateKey,
      dsaEncoding: "ieee-p1363",
    });
    for (const signature of [
      new Uint8Array(0),
      new Uint8Array(length - 1),
      new Uint8Array(length),
      new Uint8Array(length).fill(255),
      new Uint8Array(length + 1),
    ]) {
      expect(verifyEc(curve, signature, MESSAGE, point)).toBe(false);
    }
  });

  it("refuses the key of every other curve", () => {
    for (const other of CURVES.filter((name) => name !== curve)) {
      expect(() => readSpki(spki(publicKey), other)).toThrow();
      expect(() => readPkcs8(pkcs8(privateKey), other)).toThrow();
      expect(() => readEcJwk(jwk(privateKey), other, "sign")).toThrow();
    }
  });

  it("refuses truncated keys and bytes after the key", () => {
    const pub = spki(publicKey);
    const priv = pkcs8(privateKey);
    for (let end = 0; end < pub.length; end++) {
      expect(() => readSpki(pub.subarray(0, end), curve)).toThrow();
    }
    for (let end = 0; end < priv.length; end++) {
      expect(() => readPkcs8(priv.subarray(0, end), curve)).toThrow();
    }
    const longer = (key: Uint8Array) => new Uint8Array([...key, 0]);
    expect(() => readSpki(longer(pub), curve)).toThrow();
    // Inside the sequence too, with every length right.
    const extra = der(0x30, pub.subarray(pub[1] < 128 ? 2 : 3), bytes("0500"));
    expect(() => readSpki(extra, curve)).toThrow();
    expect(() => readPkcs8(longer(priv), curve)).toThrow();
  });

  it("refuses a JWK whose halves disagree or have the wrong length", () => {
    const mine = jwk(privateKey);
    const { x, y } = jwk(pair(curve).publicKey);
    expect(() => readEcJwk({ ...mine, x, y }, curve, "sign")).toThrow();
    expect(() => readEcJwk({ ...mine, d: undefined }, curve, "sign")).toThrow();
    for (const bad of [undefined, "", "AAAA", `${mine.x}AAAA`, "not base64!"]) {
      expect(() => readEcJwk({ ...mine, x: bad }, curve, "verify")).toThrow();
      expect(() => readEcJwk({ ...mine, d: bad }, curve, "sign")).toThrow();
    }
  });
});

describe("EC private keys", () => {
  const short = new Uint8Array(32);
  short.set([7, 7, 7], 29);

  it("restores dropped leading zeros only when a public key confirms it", () => {
    const shortened = der(0x04, short.subarray(29));
    const publicField = (scalar: Uint8Array) =>
      der(0xa1, der(0x03, new Uint8Array(1), p256.getPublicKey(scalar)));
    const confirmed = p256Pkcs8(shortened, publicField(short));
    expect(readPkcs8(confirmed, "P-256").secretKey).toEqual(short);
    // Without one, a byte lost from the key would silently make another key.
    expect(() => readPkcs8(p256Pkcs8(shortened), "P-256")).toThrow();
    const full = p256.utils.randomSecretKey();
    const damaged = p256Pkcs8(der(0x04, full.subarray(1)), publicField(full));
    if (full[0] !== 0) {
      expect(() => readPkcs8(damaged, "P-256")).toThrow();
    }
  });

  it("checks the outer public key of PKCS#8 v2 as well as the inner one", () => {
    const right = p256.getPublicKey(short, false);
    const wrong = p256.getPublicKey(p256.utils.randomSecretKey(), false);
    const v2 = (inner: Uint8Array | null, outer: Uint8Array) =>
      der(
        0x30,
        bytes("020101"),
        P256_ALGORITHM,
        der(
          0x04,
          der(
            0x30,
            bytes("020101"),
            der(0x04, short),
            ...(inner ? [der(0xa1, der(0x03, new Uint8Array(1), inner))] : []),
          ),
        ),
        outer,
      );
    for (const inner of [null, right]) {
      const key = v2(inner, outerPublic(right));
      expect(readPkcs8(key, "P-256").secretKey).toEqual(short);
      for (const outer of [
        outerPublic(wrong),
        outerPublic(new Uint8Array(0)),
        outerPublic(right, 1),
        der(0x81),
        der(0xa1, der(0x03, new Uint8Array(1), right)),
      ]) {
        expect(() => readPkcs8(v2(inner, outer), "P-256")).toThrow();
      }
    }
    expect(() => readPkcs8(v2(wrong, outerPublic(right)), "P-256")).toThrow();
  });

  it("checks an included public key, compressed or not", () => {
    const secret = der(0x04, short);
    const withPoint = (point: Uint8Array) =>
      p256Pkcs8(secret, der(0xa1, der(0x03, new Uint8Array(1), point)));
    for (const compressed of [true, false]) {
      const right = withPoint(p256.getPublicKey(short, compressed));
      expect(readPkcs8(right, "P-256").secretKey).toEqual(short);
      const other = p256.getPublicKey(p256.utils.randomSecretKey(), compressed);
      expect(() => readPkcs8(withPoint(other), "P-256")).toThrow();
    }
  });

  it("refuses inner parameters that name another curve", () => {
    const secret = der(0x04, short);
    const right = p256Pkcs8(secret, der(0xa0, bytes("06082a8648ce3d030107")));
    expect(readPkcs8(right, "P-256").secretKey).toEqual(short);
    const wrong = p256Pkcs8(secret, der(0xa0, bytes("06052b81040022")));
    expect(() => readPkcs8(wrong, "P-256")).toThrow();
  });

  it("refuses other versions and fields it does not know", () => {
    const secret = der(0x04, short);
    const key = p256Pkcs8(secret);
    expect(readPkcs8(key, "P-256").secretKey).toEqual(short);
    for (const from of ["020100", "020101"]) {
      const hex = Buffer.from(key).toString("hex");
      const changed = hex.replace(from, "020105");
      expect(changed).not.toBe(hex);
      expect(() => readPkcs8(bytes(changed), "P-256")).toThrow();
    }
    const unknown = p256Pkcs8(secret, der(0xa2, bytes("0500")));
    expect(() => readPkcs8(unknown, "P-256")).toThrow();
  });

  it("refuses zero, the group order and an over-long scalar", () => {
    const order = bytes(p256.Point.Fn.ORDER.toString(16).padStart(64, "0"));
    for (const scalar of [new Uint8Array(32), order, new Uint8Array(33)]) {
      expect(() => readPkcs8(p256Pkcs8(der(0x04, scalar)), "P-256")).toThrow();
    }
  });
});

describe("public points", () => {
  it.each([
    ["P-256", p256],
    ["P-384", p384],
    ["P-521", p521],
  ] as const)("refuses a point that is not on %s", (curve, nist) => {
    const der = spki(pair(curve).publicKey);
    expect(nist.utils.isValidPublicKey(readSpki(der, curve).publicKey)).toBe(
      true,
    );
    der[der.length - 1] ^= 1;
    expect(() => readSpki(der, curve)).toThrow();
  });

  it("never verifies with a small-order Ed25519 key", () => {
    // The identity: under loose rules it accepts this signature on anything.
    const identity = new Uint8Array(32);
    identity[0] = 1;
    const signature = new Uint8Array(64);
    signature[0] = 1;
    expect(verifyEc("Ed25519", signature, MESSAGE, identity)).toBe(false);
  });

  it("reads the RFC 8410 examples", () => {
    // Section 10.3: the same key without and with its public half.
    const plain = bytes(
      "302e020100300506032b657004220420d4ee72dbf913584ad5b6d8f1f769f8ad3afe7c28cbf1d4fbe097a88f44755842",
    );
    const { publicKey, secretKey } = readPkcs8(plain, "Ed25519");
    expect(publicKey).toEqual(
      bytes("19bf44096984cdfe8541bac167dc3b96c85086aa30b6b6cb0c5c38ad703166e1"),
    );
    const nodeKey = createPrivateKey({
      key: Buffer.from(plain),
      format: "der",
      type: "pkcs8",
    });
    expect(signEc("Ed25519", MESSAGE, secretKey as Uint8Array)).toEqual(
      new Uint8Array(nodeSign(null, MESSAGE, nodeKey)),
    );
    const wrapped = plain.subarray(12);
    const key = (version: string, ...fields: Uint8Array[]) =>
      der(0x30, bytes(version), ED25519_ALGORITHM, wrapped, ...fields);
    const reads = (der: Uint8Array) =>
      expect(readPkcs8(der, "Ed25519").secretKey).toEqual(secretKey);
    const refuses = (der: Uint8Array) =>
      expect(() => readPkcs8(der, "Ed25519")).toThrow();
    const right = outerPublic(publicKey);
    // The attribute in RFC 8410's second example: a friendly name.
    const name = bytes(
      "301d060a2a864886f70d01090914310f0c0d437572646c6520436861697273",
    );
    reads(key("020101", right));
    reads(key("020101", der(0xa0, name), right));
    reads(key("020100", der(0xa0, name)));

    refuses(key("020101", outerPublic(new Uint8Array(32))));
    refuses(key("020101", outerPublic(publicKey, 1)));
    // The version says whether there is a public key.
    refuses(key("020100", right));
    refuses(key("020101"));
    refuses(key("020102", right));
    // Attributes are a set of OID and value-set pairs.
    refuses(key("020100", der(0x80, name)));
    refuses(key("020100", der(0xa0, bytes("0500"))));
    refuses(key("020100", der(0xa0, der(0x30, bytes("0500")))));
    // An OID that is empty, ends part-way or has a padded arc is not one.
    for (const oid of ["0600", "06022a86", "06032a8001"]) {
      const attribute = der(0x30, bytes(oid), der(0x31, bytes("0500")));
      refuses(key("020100", der(0xa0, attribute)));
    }
  });
});
