import { createHash } from "node:crypto";
import { ml_kem768 } from "@noble/post-quantum/ml-kem.js";
import { afterEach, describe, expect, it, vi } from "vitest";
import acvp from "./__fixtures__/ml-kem/acvp-keygen-768.json";
import {
  decodeMlKemKey,
  encodeMlKemKey,
  formatDurationMs,
  generateMlKem768,
  ML_KEM_768,
  MlKemError,
  type MlKemErrorCode,
  mlKem768KeyPairFromSeed,
  parseMlKem768PublicKey,
  parseMlKem768SecretKey,
  validateMlKem768KeyPair,
  validateMlKem768PublicKey,
  validateMlKem768SecretKey,
  wipeMlKemKeyPair,
} from "./ml-kem";

const fromHex = (hex: string) => Uint8Array.from(Buffer.from(hex, "hex"));
const sha256 = (bytes: Uint8Array) =>
  createHash("sha256").update(bytes).digest("hex");

function errorCode(run: () => unknown): MlKemErrorCode | undefined {
  try {
    run();
  } catch (e) {
    if (e instanceof MlKemError) return e.code;
    throw e;
  }
  return undefined;
}

// One fixed key pair for the structural tests: ACVP tcId 26.
const SAMPLE = mlKem768KeyPairFromSeed(
  fromHex(acvp.full[0].d + acvp.full[0].z),
);

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("parameter set", () => {
  it("matches FIPS 203 Table 3 and the library", () => {
    expect(ML_KEM_768.publicKeyBytes).toBe(384 * ML_KEM_768.k + 32);
    expect(ML_KEM_768.secretKeyBytes).toBe(768 * ML_KEM_768.k + 96);
    expect(ML_KEM_768).toMatchObject({
      publicKeyBytes: 1184,
      secretKeyBytes: 2400,
      seedBytes: 64,
    });
    expect(ml_kem768.lengths.publicKey).toBe(ML_KEM_768.publicKeyBytes);
    expect(ml_kem768.lengths.secretKey).toBe(ML_KEM_768.secretKeyBytes);
    expect(ml_kem768.lengths.seed).toBe(ML_KEM_768.seedBytes);
  });
});

describe("NIST ACVP ML-KEM keyGen vectors (FIPS 203)", () => {
  it("uses the ML-KEM-768 group of the official file", () => {
    expect(acvp.source).toMatch(
      /^https:\/\/github\.com\/usnistgov\/ACVP-Server\/blob\/[0-9a-f]{40}\/gen-val\/json-files\/ML-KEM-keyGen-FIPS203\//,
    );
    expect(acvp.parameterSet).toBe("ML-KEM-768");
    expect(acvp.digests).toHaveLength(25);
  });

  it.each(acvp.full)("reproduces ek and dk byte for byte (tcId $tcId)", (t) => {
    const { publicKey, secretKey } = mlKem768KeyPairFromSeed(
      fromHex(t.d + t.z),
    );
    expect(Buffer.from(publicKey).toString("hex")).toBe(t.ek.toLowerCase());
    expect(Buffer.from(secretKey).toString("hex")).toBe(t.dk.toLowerCase());
  });

  it.each(acvp.digests)("reproduces ek and dk (tcId $tcId)", (t) => {
    const { publicKey, secretKey } = mlKem768KeyPairFromSeed(
      fromHex(t.d + t.z),
    );
    expect(publicKey).toHaveLength(1184);
    expect(secretKey).toHaveLength(2400);
    expect(sha256(publicKey)).toBe(t.ekSha256);
    expect(sha256(secretKey)).toBe(t.dkSha256);
  });

  it("keeps the full cases consistent with their digests", () => {
    for (const t of acvp.full) {
      const digest = acvp.digests.find((d) => d.tcId === t.tcId);
      expect(digest?.ekSha256).toBe(sha256(fromHex(t.ek)));
      expect(digest?.dkSha256).toBe(sha256(fromHex(t.dk)));
    }
  });
});

describe("generateMlKem768", () => {
  it("returns a checked 1,184 / 2,400-byte key pair and a duration", () => {
    const { keyPair, durationMs } = generateMlKem768();
    expect(keyPair.publicKey).toHaveLength(1184);
    expect(keyPair.secretKey).toHaveLength(2400);
    expect(() => validateMlKem768KeyPair(keyPair)).not.toThrow();
    expect(Number.isFinite(durationMs)).toBe(true);
    expect(durationMs).toBeGreaterThanOrEqual(0);
  });

  it("makes a different key pair every time", () => {
    const a = generateMlKem768().keyPair;
    const b = generateMlKem768().keyPair;
    expect(sha256(a.publicKey)).not.toBe(sha256(b.publicKey));
    expect(sha256(a.secretKey)).not.toBe(sha256(b.secretKey));
  });

  it("produces keys that agree on a shared secret", () => {
    // Encapsulation is not offered by the tool; this only proves the keys
    // work together, which size checks alone cannot.
    const { keyPair } = generateMlKem768();
    const { cipherText, sharedSecret } = ml_kem768.encapsulate(
      keyPair.publicKey,
    );
    expect(cipherText).toHaveLength(1088);
    expect(ml_kem768.decapsulate(cipherText, keyPair.secretKey)).toEqual(
      sharedSecret,
    );
  });

  it("draws the seed from crypto.getRandomValues and zeroes it", () => {
    const seeds: Uint8Array[] = [];
    const real = crypto.getRandomValues.bind(crypto);
    vi.spyOn(crypto, "getRandomValues").mockImplementation((array) => {
      const filled = real(array as Uint8Array);
      seeds.push(filled);
      return filled;
    });
    generateMlKem768();
    expect(seeds).toHaveLength(1);
    expect(seeds[0]).toHaveLength(64);
    expect(seeds[0].every((byte) => byte === 0)).toBe(true);
  });

  it("refuses to run without a secure random source", () => {
    vi.stubGlobal("crypto", undefined);
    expect(errorCode(() => generateMlKem768())).toBe("random-unavailable");
  });
});

describe("mlKem768KeyPairFromSeed", () => {
  it.each([0, 32, 63, 65])("refuses a %i-byte seed", (length) => {
    expect(
      errorCode(() => mlKem768KeyPairFromSeed(new Uint8Array(length))),
    ).toBe("seed-length");
  });

  it("does not change the caller's seed", () => {
    const seed = fromHex(acvp.full[0].d + acvp.full[0].z);
    const copy = seed.slice();
    mlKem768KeyPairFromSeed(seed);
    expect(seed).toEqual(copy);
  });
});

describe("validateMlKem768PublicKey", () => {
  it("accepts a generated key", () => {
    expect(() => validateMlKem768PublicKey(SAMPLE.publicKey)).not.toThrow();
  });

  it.each([0, 800, 1183, 1185, 1568, 2400])("refuses %i bytes", (length) => {
    expect(
      errorCode(() => validateMlKem768PublicKey(new Uint8Array(length))),
    ).toBe("public-key-length");
  });

  it("refuses a coefficient of q or more (FIPS 203 modulus check)", () => {
    // Low coefficient of the first pair: 0xD01 = 3329 = q.
    const low = SAMPLE.publicKey.slice();
    low[0] = 0x01;
    low[1] = (low[1] & 0xf0) | 0x0d;
    expect(errorCode(() => validateMlKem768PublicKey(low))).toBe(
      "public-key-modulus",
    );
    // High coefficient of the last pair before ρ: 0xFFF.
    const high = SAMPLE.publicKey.slice();
    high[1150] |= 0xf0;
    high[1151] = 0xff;
    expect(errorCode(() => validateMlKem768PublicKey(high))).toBe(
      "public-key-modulus",
    );
  });

  it("does not range-check ρ, the trailing 32-byte seed", () => {
    const key = SAMPLE.publicKey.slice();
    key.fill(0xff, 1152);
    expect(() => validateMlKem768PublicKey(key)).not.toThrow();
  });
});

describe("validateMlKem768SecretKey", () => {
  it("accepts a generated key", () => {
    expect(() => validateMlKem768SecretKey(SAMPLE.secretKey)).not.toThrow();
  });

  it.each([0, 64, 1184, 1632, 2399, 2401, 3168])(
    "refuses %i bytes",
    (length) => {
      expect(
        errorCode(() => validateMlKem768SecretKey(new Uint8Array(length))),
      ).toBe("secret-key-length");
    },
  );

  it("refuses a key whose stored H(ek) does not match (FIPS 203 hash check)", () => {
    const key = SAMPLE.secretKey.slice();
    key[2336] ^= 0x01;
    expect(errorCode(() => validateMlKem768SecretKey(key))).toBe(
      "secret-key-hash",
    );
  });

  it("refuses a key whose embedded public key was altered", () => {
    const key = SAMPLE.secretKey.slice();
    key[1152 + 1183] ^= 0x01; // last byte of ρ: valid range, wrong hash
    expect(errorCode(() => validateMlKem768SecretKey(key))).toBe(
      "secret-key-hash",
    );
  });

  it("refuses an all-zero key of the right length", () => {
    expect(
      errorCode(() => validateMlKem768SecretKey(new Uint8Array(2400))),
    ).toBe("secret-key-hash");
  });
});

describe("validateMlKem768KeyPair", () => {
  it("refuses keys from two different pairs", () => {
    const other = generateMlKem768().keyPair;
    expect(
      errorCode(() =>
        validateMlKem768KeyPair({
          publicKey: other.publicKey,
          secretKey: SAMPLE.secretKey,
        }),
      ),
    ).toBe("key-pair-mismatch");
  });

  it("refuses a truncated private key before comparing", () => {
    expect(
      errorCode(() =>
        validateMlKem768KeyPair({
          publicKey: SAMPLE.publicKey,
          secretKey: SAMPLE.secretKey.subarray(0, 2399),
        }),
      ),
    ).toBe("secret-key-length");
  });
});

describe("wipeMlKemKeyPair", () => {
  it("zeroes the private key and leaves the public key", () => {
    const { keyPair } = generateMlKem768();
    const publicKey = keyPair.publicKey.slice();
    wipeMlKemKeyPair(keyPair);
    expect(keyPair.secretKey.every((byte) => byte === 0)).toBe(true);
    expect(keyPair.publicKey).toEqual(publicKey);
  });
});

describe("encoding", () => {
  const bytes = Uint8Array.from([0x00, 0x0f, 0xf0, 0xfb, 0xff]);

  it("encodes lowercase hex and padded Base64", () => {
    expect(encodeMlKemKey(bytes, "hex")).toBe("000ff0fbff");
    expect(encodeMlKemKey(bytes, "base64")).toBe("AA/w+/8=");
  });

  it("gives the expected lengths for both keys", () => {
    expect(encodeMlKemKey(SAMPLE.publicKey, "hex")).toHaveLength(2368);
    expect(encodeMlKemKey(SAMPLE.secretKey, "hex")).toHaveLength(4800);
    expect(encodeMlKemKey(SAMPLE.publicKey, "base64")).toHaveLength(1580);
    expect(encodeMlKemKey(SAMPLE.secretKey, "base64")).toHaveLength(3200);
  });

  it.each(["hex", "base64"] as const)("round-trips both keys as %s", (enc) => {
    expect(
      parseMlKem768PublicKey(encodeMlKemKey(SAMPLE.publicKey, enc), enc),
    ).toEqual(SAMPLE.publicKey);
    expect(
      parseMlKem768SecretKey(encodeMlKemKey(SAMPLE.secretKey, enc), enc),
    ).toEqual(SAMPLE.secretKey);
  });

  it("matches the official hex for the ACVP key", () => {
    expect(encodeMlKemKey(SAMPLE.publicKey, "hex")).toBe(
      acvp.full[0].ek.toLowerCase(),
    );
  });

  it("ignores whitespace and accepts uppercase hex", () => {
    const hex = encodeMlKemKey(SAMPLE.publicKey, "hex").toUpperCase();
    const wrapped = hex.replace(/(.{64})/g, "$1\n");
    expect(parseMlKem768PublicKey(wrapped, "hex")).toEqual(SAMPLE.publicKey);
    const b64 = encodeMlKemKey(SAMPLE.publicKey, "base64");
    expect(
      parseMlKem768PublicKey(b64.replace(/(.{76})/g, "$1\r\n"), "base64"),
    ).toEqual(SAMPLE.publicKey);
  });

  it.each([
    ["hex", "0g"],
    ["hex", "abc"],
    ["base64", "AA/w+/8"], // missing padding
    ["base64", "AA-w_-8="], // Base64URL alphabet
    ["base64", "AA/w=+8="], // padding in the middle
    ["base64", "A==="],
  ] as const)("refuses malformed %s %j", (encoding, text) => {
    expect(errorCode(() => decodeMlKemKey(text, encoding))).toBe("encoding");
  });

  it("refuses text longer than any key before decoding it", () => {
    expect(
      errorCode(() => decodeMlKemKey("0".repeat(16 * 1024 + 2), "hex")),
    ).toBe("encoding");
  });

  it("refuses well-encoded text of the wrong size", () => {
    const short = encodeMlKemKey(SAMPLE.publicKey.subarray(0, 1183), "base64");
    expect(errorCode(() => parseMlKem768PublicKey(short, "base64"))).toBe(
      "public-key-length",
    );
    // A public key is not a private key, whatever its encoding.
    const publicHex = encodeMlKemKey(SAMPLE.publicKey, "hex");
    expect(errorCode(() => parseMlKem768SecretKey(publicHex, "hex"))).toBe(
      "secret-key-length",
    );
  });
});

describe("formatDurationMs", () => {
  it.each([
    [0, "0.00 ms"],
    [0.4237, "0.42 ms"],
    [3.14, "3.1 ms"],
    [99.94, "99.9 ms"],
    [120.4, "120 ms"],
    [Number.NaN, "—"],
    [-1, "—"],
  ])("formats %d", (ms, text) => {
    expect(formatDurationMs(ms)).toBe(text);
  });
});
