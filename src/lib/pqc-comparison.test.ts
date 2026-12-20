import { ml_kem768 } from "@noble/post-quantum/ml-kem.js";
import { describe, expect, it } from "vitest";
import { kemComparison, signatureComparison } from "./pqc-comparison";

describe("kemComparison", () => {
  it("lists ML-KEM's three sets and X-Wing with the standards' sizes", () => {
    expect(kemComparison()).toEqual([
      expect.objectContaining({
        name: "ML-KEM-512",
        standard: "FIPS 203",
        securityCategory: 1,
        publicKeyBytes: 800,
        secretKeyBytes: 1632,
        ciphertextBytes: 768,
        sharedSecretBytes: 32,
      }),
      expect.objectContaining({
        name: "ML-KEM-768",
        securityCategory: 3,
        publicKeyBytes: 1184,
        secretKeyBytes: 2400,
        ciphertextBytes: 1088,
      }),
      expect.objectContaining({
        name: "ML-KEM-1024",
        securityCategory: 5,
        publicKeyBytes: 1568,
        secretKeyBytes: 3168,
        ciphertextBytes: 1568,
      }),
      expect.objectContaining({
        name: "X-Wing",
        standard: "IETF draft",
        securityCategory: 3,
        publicKeyBytes: 1216,
        secretKeyBytes: 32,
        ciphertextBytes: 1120,
        sharedSecretBytes: 32,
      }),
    ]);
  });

  it("matches what the library produces, not only the tables", () => {
    const keys = ml_kem768.keygen();
    const row = kemComparison().find((r) => r.name === "ML-KEM-768");
    expect(keys.publicKey.length).toBe(row?.publicKeyBytes);
    expect(keys.secretKey.length).toBe(row?.secretKeyBytes);
    expect(ml_kem768.encapsulate(keys.publicKey).cipherText.length).toBe(
      row?.ciphertextBytes,
    );
  });
});

describe("signatureComparison", () => {
  it("lists every signature algorithm the tools offer, in their order", () => {
    const rows = signatureComparison();
    expect(rows).toHaveLength(15);
    expect(rows.map((r) => r.name).slice(0, 4)).toEqual([
      "ML-DSA-44",
      "ML-DSA-65",
      "ML-DSA-87",
      "SLH-DSA-SHA2-128f",
    ]);
  });

  it.each([
    ["ML-DSA-44", "FIPS 204", 2, 1312, 2560, 2420],
    ["ML-DSA-65", "FIPS 204", 3, 1952, 4032, 3309],
    ["ML-DSA-87", "FIPS 204", 5, 2592, 4896, 4627],
    ["SLH-DSA-SHA2-128s", "FIPS 205", 1, 32, 64, 7856],
    ["SLH-DSA-SHAKE-256f", "FIPS 205", 5, 64, 128, 49856],
  ])(
    "%s is %s, category %i, with FIPS sizes",
    (name, standard, category, pk, sk, sig) => {
      expect(signatureComparison().find((r) => r.name === name)).toEqual({
        name,
        standard,
        securityCategory: category,
        publicKeyBytes: pk,
        secretKeyBytes: sk,
        signatureBytes: sig,
      });
    },
  );
});
