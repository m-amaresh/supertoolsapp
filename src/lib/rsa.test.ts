import { describe, expect, it } from "vitest";
import { bytesToBase64 } from "./bytes";
import {
  isOnlyRsaPublicKeyPem,
  parsePem,
  signRsaSha256,
  verifyRsaSha256,
} from "./rsa";

function derToPem(label: string, der: Uint8Array): string {
  const b64 = bytesToBase64(der);
  const lines = b64.match(/.{1,64}/g) ?? [];
  return `-----BEGIN ${label}-----\n${lines.join("\n")}\n-----END ${label}-----`;
}

describe("rsa", () => {
  it("signs and verifies with generated RSA keypair", async () => {
    const subtle = globalThis.crypto.subtle;
    const keyPair = await subtle.generateKey(
      {
        name: "RSASSA-PKCS1-v1_5",
        modulusLength: 2048,
        publicExponent: new Uint8Array([1, 0, 1]),
        hash: "SHA-256",
      },
      true,
      ["sign", "verify"],
    );

    const pkcs8 = new Uint8Array(
      await subtle.exportKey("pkcs8", keyPair.privateKey),
    );
    const spki = new Uint8Array(
      await subtle.exportKey("spki", keyPair.publicKey),
    );

    const privatePem = derToPem("PRIVATE KEY", pkcs8);
    const publicPem = derToPem("PUBLIC KEY", spki);

    const message = "supertools rsa test";
    const signature = await signRsaSha256(message, privatePem, {
      messageEncoding: "utf8",
      signatureEncoding: "base64",
    });

    const ok = await verifyRsaSha256(message, signature, publicPem, {
      messageEncoding: "utf8",
      signatureEncoding: "base64",
    });

    expect(ok).toBe(true);
  });

  it("fails verification when message is modified", async () => {
    const subtle = globalThis.crypto.subtle;
    const keyPair = await subtle.generateKey(
      {
        name: "RSASSA-PKCS1-v1_5",
        modulusLength: 2048,
        publicExponent: new Uint8Array([1, 0, 1]),
        hash: "SHA-256",
      },
      true,
      ["sign", "verify"],
    );

    const pkcs8 = new Uint8Array(
      await subtle.exportKey("pkcs8", keyPair.privateKey),
    );
    const spki = new Uint8Array(
      await subtle.exportKey("spki", keyPair.publicKey),
    );

    const privatePem = derToPem("PRIVATE KEY", pkcs8);
    const publicPem = derToPem("PUBLIC KEY", spki);

    const signature = await signRsaSha256("original", privatePem);
    const ok = await verifyRsaSha256("tampered", signature, publicPem);

    expect(ok).toBe(false);
  });
});

describe("parsePem", () => {
  const body = Buffer.from(
    Uint8Array.from({ length: 48 }, (_, i) => i),
  ).toString("base64");

  it("reads CRLF line endings and indented lines", () => {
    const pem = `-----BEGIN PRIVATE KEY-----\r\n  ${body.slice(0, 32)}\r\n  ${body.slice(32)}\r\n-----END PRIVATE KEY-----\r\n`;
    expect(parsePem(pem)).toEqual({
      label: "PRIVATE KEY",
      der: Uint8Array.from({ length: 48 }, (_, i) => i),
    });
  });

  it("names the block when its Base64 is broken, not the browser's atob", () => {
    expect(() =>
      parsePem("-----BEGIN PRIVATE KEY-----\nAB!D\n-----END PRIVATE KEY-----"),
    ).toThrow("The PRIVATE KEY block is not valid Base64.");
  });

  it("still says when there is no PEM block", () => {
    expect(() => parsePem("not a key")).toThrow("Invalid PEM format");
  });
});

describe("isOnlyRsaPublicKeyPem", () => {
  const pair = async (algorithm: RsaHashedKeyGenParams | EcKeyGenParams) => {
    const keys = (await crypto.subtle.generateKey(algorithm, true, [
      "sign",
      "verify",
    ])) as CryptoKeyPair;
    const spki = await crypto.subtle.exportKey("spki", keys.publicKey);
    const pkcs8 = await crypto.subtle.exportKey("pkcs8", keys.privateKey);
    return {
      publicDer: new Uint8Array(spki),
      privateDer: new Uint8Array(pkcs8),
    };
  };
  const rsa = pair({
    name: "RSASSA-PKCS1-v1_5",
    modulusLength: 2048,
    publicExponent: new Uint8Array([1, 0, 1]),
    hash: "SHA-256",
  });

  it("accepts a public key, with space around it and CRLF endings", async () => {
    const pem = derToPem("PUBLIC KEY", (await rsa).publicDer);
    expect(isOnlyRsaPublicKeyPem(pem)).toBe(true);
    expect(isOnlyRsaPublicKeyPem(`\n${pem.replaceAll("\n", "\r\n")}\r\n`)).toBe(
      true,
    );
  });

  // `publicDer` starts SEQUENCE(4) SEQUENCE(2) OID(11) NULL(2).
  it("accepts a public key that leaves out the algorithm's NULL", async () => {
    const { publicDer } = await rsa;
    const without = new Uint8Array([
      ...publicDer.slice(0, 17),
      ...publicDer.slice(19),
    ]);
    without[3] -= 2;
    without[5] -= 2;
    expect(isOnlyRsaPublicKeyPem(derToPem("PUBLIC KEY", without))).toBe(true);
  });

  it("refuses a public key with data inside the algorithm's NULL", async () => {
    const { publicDer } = await rsa;
    const filled = new Uint8Array([
      ...publicDer.slice(0, 17),
      ...[5, 1, 0],
      ...publicDer.slice(19),
    ]);
    filled[3] += 1;
    filled[5] += 1;
    expect(isOnlyRsaPublicKeyPem(derToPem("PUBLIC KEY", filled))).toBe(false);
  });

  it("refuses an RSA-shaped key marked as another algorithm", async () => {
    const other = (await rsa).publicDer.slice();
    other[16] += 1;
    expect(isOnlyRsaPublicKeyPem(derToPem("PUBLIC KEY", other))).toBe(false);
  });

  it("refuses a public key with bad padding", async () => {
    const pem = derToPem("PUBLIC KEY", (await rsa).publicDer);
    expect(isOnlyRsaPublicKeyPem(pem.replace(/\n(?=-----END)/, "=\n"))).toBe(
      false,
    );
  });

  it("refuses a private key, whatever its label", async () => {
    const { privateDer } = await rsa;
    expect(isOnlyRsaPublicKeyPem(derToPem("PRIVATE KEY", privateDer))).toBe(
      false,
    );
    expect(isOnlyRsaPublicKeyPem(derToPem("PUBLIC KEY", privateDer))).toBe(
      false,
    );
    // The PKCS#1 key inside PKCS#8, without its wrapper.
    expect(
      isOnlyRsaPublicKeyPem(derToPem("PUBLIC KEY", privateDer.slice(26))),
    ).toBe(false);
  });

  it("refuses a public key with anything beside it", async () => {
    const { publicDer, privateDer } = await rsa;
    const pem = derToPem("PUBLIC KEY", publicDer);
    const secret = derToPem("PRIVATE KEY", privateDer);
    for (const text of [
      `${pem}\n${secret}`,
      `${secret}\n${pem}`,
      `${pem}\n${bytesToBase64(privateDer)}`,
      derToPem("PUBLIC KEY", new Uint8Array([...publicDer, ...privateDer])),
    ]) {
      expect(isOnlyRsaPublicKeyPem(text)).toBe(false);
    }
  });

  it("refuses a key of another kind", async () => {
    const { publicDer } = await pair({ name: "ECDSA", namedCurve: "P-256" });
    expect(isOnlyRsaPublicKeyPem(derToPem("PUBLIC KEY", publicDer))).toBe(
      false,
    );
  });

  it.each([
    ["nothing", ""],
    ["an empty block", "-----BEGIN PUBLIC KEY-----\n-----END PUBLIC KEY-----"],
    ["bytes that are no key", derToPem("PUBLIC KEY", new Uint8Array([0, 1]))],
    ["an unfinished block", "-----BEGIN PUBLIC KEY-----\nAAEC"],
  ])("refuses %s", (_what, text) => {
    expect(isOnlyRsaPublicKeyPem(text)).toBe(false);
  });
});
