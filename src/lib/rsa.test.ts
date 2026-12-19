import { describe, expect, it } from "vitest";
import { bytesToBase64 } from "./bytes";
import { parsePem, signRsaSha256, verifyRsaSha256 } from "./rsa";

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
