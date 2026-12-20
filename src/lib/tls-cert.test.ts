import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { inspectTlsCertificates } from "./tls-cert";

// Self-signed certificates generated with OpenSSL 3.5; the expected sizes are
// what `openssl x509 -text` prints for each key.
const fixture = (name: string) =>
  readFileSync(join(__dirname, "__fixtures__/certs", `${name}.crt`), "utf8");

describe("inspectTlsCertificates", () => {
  it.each([
    ["rsa2048", "rsaEncryption", 2048],
    ["p256", "ecPublicKey", 256],
    ["p521", "ecPublicKey", 521],
    ["ed25519", "Ed25519", 256],
  ])(
    "reports the %s key size, not the BIT STRING size",
    async (name, alg, bits) => {
      const [cert] = await inspectTlsCertificates(fixture(name));
      expect(cert.publicKeyAlgorithm).toBe(alg);
      expect(cert.publicKeyBitLength).toBe(bits);
    },
  );

  it("decodes OIDs under arc 2 and arcs beyond 2^53", async () => {
    const [cert] = await inspectTlsCertificates(fixture("oid"));
    expect(cert.subjectAttributes.map((a) => a.oid)).toEqual([
      "2.5.4.3",
      "2.999.3",
      "2.25.329800735698586629295641978511506172918",
    ]);
  });
});

describe("inspectTlsCertificates: post-quantum certificates", () => {
  // Made with OpenSSL 3.5: an ML-DSA-65 self-signed CA, an ML-KEM-768 key
  // certified by it, and an SLH-DSA-SHA2-128s self-signed certificate.
  it.each([
    ["mldsa65", "ML-DSA-65", "ML-DSA-65"],
    ["mlkem768", "ML-DSA-65", "ML-KEM-768"],
    ["slhdsa128s", "SLH-DSA-SHA2-128s", "SLH-DSA-SHA2-128s"],
  ])(
    "names %s's algorithms as OpenSSL does",
    async (name, signature, publicKey) => {
      const [cert] = await inspectTlsCertificates(fixture(name));
      expect(cert.signatureAlgorithm).toBe(signature);
      expect(cert.publicKeyAlgorithm).toBe(publicKey);
      // A parameter set has one size; there is no bit length to report.
      expect(cert.publicKeyBitLength).toBeNull();
    },
  );

  it("keeps OpenSSL's names for classical algorithms", async () => {
    const [cert] = await inspectTlsCertificates(fixture("rsa2048"));
    expect(cert.signatureAlgorithm).toBe("sha256WithRSAEncryption");
  });
});

describe("inspectTlsCertificates: bounds and dates", () => {
  it("reads two-digit UTCTime years with the 50-year pivot", async () => {
    const [cert] = await inspectTlsCertificates(fixture("utctime"));
    // 500101000000Z is 1950; 491231235959Z is 2049 (RFC 5280 4.1.2.5.1).
    expect(cert.notBefore).toBe("1950-01-01T00:00:00.000Z");
    expect(cert.notAfter).toBe("2049-12-31T23:59:59.000Z");
  });

  it("refuses a malformed OID as the ASN.1 decoder does", async () => {
    // sha256WithRSAEncryption with its last byte's continuation bit set:
    // the OID now ends mid-arc. The old TLS reader quietly dropped the
    // unfinished arc and showed 1.2.840.113549.1.1.
    const der = Buffer.from(
      fixture("rsa2048").replace(/-----[A-Z ]+-----|\s/g, ""),
      "base64",
    );
    const oid = Buffer.from("06092a864886f70d01010b", "hex");
    let at = der.indexOf(oid);
    expect(at).toBeGreaterThan(0);
    while (at !== -1) {
      der[at + oid.length - 1] = 0x8b;
      at = der.indexOf(oid, at + 1);
    }
    const pem = `-----BEGIN CERTIFICATE-----\n${der.toString("base64")}\n-----END CERTIFICATE-----`;
    await expect(inspectTlsCertificates(pem)).rejects.toThrow(
      /Object identifier ends mid-arc/,
    );
  });

  it("refuses deeply nested DER with a clear error, not a stack overflow", async () => {
    // 20,000 nested SEQUENCE headers, each with a 3-byte long-form length.
    const depth = 20_000;
    const der = new Uint8Array(depth * 5);
    for (let i = 0; i < depth; i++) {
      const remaining = (depth - i - 1) * 5;
      der.set(
        [
          0x30,
          0x83,
          (remaining >> 16) & 0xff,
          (remaining >> 8) & 0xff,
          remaining & 0xff,
        ],
        i * 5,
      );
    }
    const pem = `-----BEGIN CERTIFICATE-----\n${Buffer.from(der).toString("base64")}\n-----END CERTIFICATE-----`;
    await expect(inspectTlsCertificates(pem)).rejects.toThrow(
      /Nested deeper than 64 levels/,
    );
  });
});

describe("inspectTlsCertificates: PEM text", () => {
  it("reads a certificate with CRLF line endings", async () => {
    const [cert] = await inspectTlsCertificates(
      fixture("p256").replace(/\n/g, "\r\n"),
    );
    expect(cert.publicKeyAlgorithm).toBe("ecPublicKey");
  });

  it("names the block when its Base64 is broken", async () => {
    await expect(
      inspectTlsCertificates(
        "-----BEGIN CERTIFICATE-----\nAB!D\n-----END CERTIFICATE-----",
      ),
    ).rejects.toThrow("The CERTIFICATE block is not valid Base64.");
  });
});
