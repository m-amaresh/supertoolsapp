import { ml_kem768_x25519 } from "@noble/post-quantum/hybrid.js";
import { afterEach, describe, expect, it, vi } from "vitest";
import vectors from "./__fixtures__/x-wing/draft-11-vectors.json";
import {
  decapsulateXWing,
  decodeXWingInput,
  encapsulateXWing,
  generateXWing,
  inspectXWingInput,
  looksLikeXWingPrivateKey,
  validateXWingPublicKey,
  wipeXWingKeyPair,
  X_WING,
  XWingError,
  type XWingErrorCode,
  xWingCiphertextParts,
  xWingEncapsulateWithRandomness,
  xWingKeyPairFromSeed,
  xWingPublicKeyParts,
} from "./x-wing";

const fromHex = (text: string) => Uint8Array.from(Buffer.from(text, "hex"));
const hex = (bytes: Uint8Array) => Buffer.from(bytes).toString("hex");

function errorCode(run: () => unknown): XWingErrorCode | undefined {
  try {
    run();
  } catch (e) {
    if (e instanceof XWingError) return e.code;
    throw e;
  }
  return undefined;
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("X-Wing sizes", () => {
  it("match the draft and the library", () => {
    expect(X_WING.publicKeyBytes).toBe(1184 + 32);
    expect(X_WING.ciphertextBytes).toBe(1088 + 32);
    expect(ml_kem768_x25519.lengths.publicKey).toBe(X_WING.publicKeyBytes);
    expect(ml_kem768_x25519.lengths.secretKey).toBe(X_WING.secretKeyBytes);
    expect(ml_kem768_x25519.lengths.cipherText).toBe(X_WING.ciphertextBytes);
  });
});

describe("draft-connolly-cfrg-xwing-kem-11 test vectors", () => {
  it("has the draft's three vectors", () => {
    expect(vectors.source).toMatch(/draft-connolly-cfrg-xwing-kem-11/);
    expect(vectors.vectors).toHaveLength(3);
  });

  it.each(vectors.vectors.map((v, i) => ({ ...v, n: i + 1 })))(
    "vector $n: keys, encapsulation and decapsulation",
    (v) => {
      const pair = xWingKeyPairFromSeed(fromHex(v.seed));
      expect(hex(pair.secretKey)).toBe(v.sk);
      expect(hex(pair.publicKey)).toBe(v.pk);
      const sent = xWingEncapsulateWithRandomness(
        fromHex(v.pk),
        fromHex(v.eseed),
      );
      expect(hex(sent.cipherText)).toBe(v.ct);
      expect(hex(sent.sharedSecret)).toBe(v.ss);
      expect(
        hex(decapsulateXWing(fromHex(v.ct), fromHex(v.sk)).sharedSecret),
      ).toBe(v.ss);
    },
  );

  it("splits a public key and a ciphertext into their two parts", () => {
    const v = vectors.vectors[0];
    const pk = xWingPublicKeyParts(fromHex(v.pk));
    expect(pk.mlKem).toHaveLength(1184);
    expect(pk.x25519).toHaveLength(32);
    expect(hex(pk.x25519)).toBe(v.pk.slice(-64));
    const ct = xWingCiphertextParts(fromHex(v.ct));
    expect(ct.mlKem).toHaveLength(1088);
    expect(hex(ct.x25519)).toBe(v.ct.slice(-64));
  });
});

describe("generateXWing and encapsulateXWing", () => {
  it("makes pairs that agree on a secret, different every time", () => {
    const a = generateXWing().keyPair;
    const b = generateXWing().keyPair;
    expect(hex(a.publicKey)).not.toBe(hex(b.publicKey));
    const sent = encapsulateXWing(a.publicKey);
    expect(sent.cipherText).toHaveLength(X_WING.ciphertextBytes);
    expect(decapsulateXWing(sent.cipherText, a.secretKey).sharedSecret).toEqual(
      sent.sharedSecret,
    );
    // Another key's holder gets another secret, not an error.
    expect(
      hex(decapsulateXWing(sent.cipherText, b.secretKey).sharedSecret),
    ).not.toBe(hex(sent.sharedSecret));
  });

  it.each([0, 1100, 1119])(
    "turns a change to byte %i of the ciphertext into another secret",
    (at) => {
      const { keyPair } = generateXWing();
      const sent = encapsulateXWing(keyPair.publicKey);
      const changed = sent.cipherText.slice();
      changed[at] ^= 1;
      const { sharedSecret } = decapsulateXWing(changed, keyPair.secretKey);
      expect(sharedSecret).toHaveLength(32);
      expect(hex(sharedSecret)).not.toBe(hex(sent.sharedSecret));
    },
  );

  it("draws seeds and randomness from crypto.getRandomValues and zeroes them", () => {
    const drawn: Uint8Array[] = [];
    const real = crypto.getRandomValues.bind(crypto);
    vi.spyOn(crypto, "getRandomValues").mockImplementation((array) => {
      const filled = real(array as Uint8Array);
      drawn.push(filled);
      return filled;
    });
    const { keyPair } = generateXWing();
    encapsulateXWing(keyPair.publicKey);
    // This module's own draws: the 32-byte seed and the 64-byte
    // randomness. (The library also draws small values internally.)
    const ours = drawn.filter((d) => d.length === 32 || d.length === 64);
    expect(ours.map((d) => d.length)).toEqual([32, 64]);
    for (const d of ours) expect(d.every((byte) => byte === 0)).toBe(true);
    // The key pair holds its own copy of the seed.
    expect(keyPair.secretKey.some((byte) => byte !== 0)).toBe(true);
  });

  it("refuses to run without a secure random source", () => {
    vi.stubGlobal("crypto", undefined);
    expect(errorCode(() => generateXWing())).toBe("random-unavailable");
  });

  it("zeroes a private key when asked", () => {
    const { keyPair } = generateXWing();
    wipeXWingKeyPair(keyPair);
    expect(keyPair.secretKey.every((byte) => byte === 0)).toBe(true);
  });
});

describe("input checks", () => {
  const v = vectors.vectors[1];

  it("refuses values of the wrong size", () => {
    expect(errorCode(() => validateXWingPublicKey(new Uint8Array(1184)))).toBe(
      "public-key-length",
    );
    expect(
      errorCode(() => decapsulateXWing(new Uint8Array(1088), fromHex(v.sk))),
    ).toBe("ciphertext-length");
    expect(
      errorCode(() => decapsulateXWing(fromHex(v.ct), new Uint8Array(64))),
    ).toBe("secret-key-length");
    expect(errorCode(() => xWingKeyPairFromSeed(new Uint8Array(31)))).toBe(
      "seed-length",
    );
    expect(
      errorCode(() =>
        xWingEncapsulateWithRandomness(fromHex(v.pk), new Uint8Array(32)),
      ),
    ).toBe("seed-length");
  });

  it("applies the FIPS 203 modulus check to the ML-KEM-768 part", () => {
    const bad = fromHex(v.pk);
    bad[0] = 0xff;
    bad[1] |= 0x0f;
    expect(errorCode(() => validateXWingPublicKey(bad))).toBe(
      "public-key-modulus",
    );
    expect(errorCode(() => encapsulateXWing(bad))).toBe("public-key-modulus");
    // Any 32 bytes are an X25519 key.
    const x = fromHex(v.pk);
    x.fill(0xff, 1184);
    expect(errorCode(() => validateXWingPublicKey(x))).toBeUndefined();
  });

  it.each(["hex", "base64"] as const)("decodes values as %s", (encoding) => {
    const bytes = fromHex(v.ct);
    const text =
      encoding === "hex" ? v.ct : Buffer.from(bytes).toString("base64");
    const decoded = decodeXWingInput("ciphertext", text);
    expect(decoded.encoding).toBe(encoding);
    expect(decoded.bytes).toEqual(bytes);
  });

  it("says how long a wrong-size value is", () => {
    expect(() => decodeXWingInput("publicKey", v.sk)).toThrow(
      "An X-Wing public key is 1,216 bytes; this is 32 bytes as hex.",
    );
    expect(errorCode(() => decodeXWingInput("secretKey", "not hex!"))).toBe(
      "encoding",
    );
    expect(
      errorCode(() => decodeXWingInput("ciphertext", "0".repeat(20_000))),
    ).toBe("encoding");
  });

  it("recognises a private key pasted where it does not belong", () => {
    expect(looksLikeXWingPrivateKey(v.sk)).toBe(true);
    expect(
      looksLikeXWingPrivateKey(Buffer.from(fromHex(v.sk)).toString("base64")),
    ).toBe(true);
    expect(looksLikeXWingPrivateKey(v.pk)).toBe(false);
    expect(looksLikeXWingPrivateKey(v.ct)).toBe(false);
    expect(looksLikeXWingPrivateKey("  ")).toBe(false);
  });
});

describe("inspectXWingInput", () => {
  const seed = new Uint8Array(32).fill(7);
  const pair = xWingKeyPairFromSeed(seed);
  const hex = (bytes: Uint8Array) => Buffer.from(bytes).toString("hex");

  it("is empty for blank text", () => {
    expect(inspectXWingInput("publicKey", "  ")).toEqual({ state: "empty" });
  });

  it("reports a valid public key's encoding and size", () => {
    expect(inspectXWingInput("publicKey", hex(pair.publicKey))).toEqual({
      state: "valid",
      encoding: "hex",
      ambiguous: false,
      size: pair.publicKey.length,
    });
  });

  it("names a private key pasted into the public key field", () => {
    const result = inspectXWingInput("publicKey", hex(pair.secretKey));
    expect(result.state).toBe("invalid");
    expect(result.state === "invalid" && result.privateKeyHere).toBe(true);
  });

  it("does not call a private key in its own field misplaced", () => {
    expect(inspectXWingInput("secretKey", hex(pair.secretKey)).state).toBe(
      "valid",
    );
  });

  it("reports text that is not hex or Base64 with the library's message", () => {
    const result = inspectXWingInput("ciphertext", "!!!");
    expect(result.state).toBe("invalid");
    expect(result.state === "invalid" && result.message).toMatch(/hex|Base64/);
  });
});
