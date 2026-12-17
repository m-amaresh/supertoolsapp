import { createHash } from "node:crypto";
import {
  ml_kem512,
  ml_kem768,
  ml_kem1024,
} from "@noble/post-quantum/ml-kem.js";
import { afterEach, describe, expect, it, vi } from "vitest";
import acvp from "./__fixtures__/ml-kem/acvp-keygen.json";
import {
  decodeMlKemKey,
  encodeMlKemKey,
  formatDurationMs,
  generateMlKem,
  ML_KEM_512,
  ML_KEM_768,
  ML_KEM_1024,
  ML_KEM_PARAMETER_SETS,
  MlKemError,
  type MlKemErrorCode,
  type MlKemParameterSet,
  mlKemKeyPairFromSeed,
  mlKemParameterSet,
  parseMlKemPublicKey,
  parseMlKemSecretKey,
  validateMlKemKeyPair,
  validateMlKemPublicKey,
  validateMlKemSecretKey,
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

const LIBRARY = {
  "ML-KEM-512": ml_kem512,
  "ML-KEM-768": ml_kem768,
  "ML-KEM-1024": ml_kem1024,
} as const;

function group(params: MlKemParameterSet) {
  const found = acvp.groups.find((g) => g.parameterSet === params.name);
  if (!found) throw new Error(`No ACVP group for ${params.name}`);
  return found;
}

/** One fixed key pair per parameter set: the first ACVP case. */
function sample(params: MlKemParameterSet) {
  const t = group(params).full[0];
  return mlKemKeyPairFromSeed(params, fromHex(t.d + t.z));
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("parameter sets", () => {
  it.each([
    [ML_KEM_512, 2, 1, 800, 1632, 768],
    [ML_KEM_768, 3, 3, 1184, 2400, 1088],
    [ML_KEM_1024, 4, 5, 1568, 3168, 1568],
  ])(
    "$name matches FIPS 203 Tables 2 and 3",
    (params, k, category, ek, dk, ct) => {
      expect(params).toMatchObject({
        k,
        securityCategory: category,
        publicKeyBytes: ek,
        secretKeyBytes: dk,
        ciphertextBytes: ct,
        sharedSecretBytes: 32,
        seedBytes: 64,
      });
      expect(params.publicKeyBytes).toBe(384 * params.k + 32);
      expect(params.secretKeyBytes).toBe(768 * params.k + 96);
    },
  );

  it.each(ML_KEM_PARAMETER_SETS)("$name matches the library", (params) => {
    const { lengths } = LIBRARY[params.name];
    expect(lengths.publicKey).toBe(params.publicKeyBytes);
    expect(lengths.secretKey).toBe(params.secretKeyBytes);
    expect(lengths.cipherText).toBe(params.ciphertextBytes);
    expect(lengths.seed).toBe(params.seedBytes);
  });

  it("lists the sets smallest first and looks them up by name", () => {
    expect(ML_KEM_PARAMETER_SETS.map((p) => p.name)).toEqual([
      "ML-KEM-512",
      "ML-KEM-768",
      "ML-KEM-1024",
    ]);
    expect(mlKemParameterSet("ML-KEM-1024")).toBe(ML_KEM_1024);
    expect(() =>
      mlKemParameterSet("ML-KEM-2048" as MlKemParameterSet["name"]),
    ).toThrow();
  });
});

describe("NIST ACVP ML-KEM keyGen vectors (FIPS 203)", () => {
  it("covers every parameter set of the official file", () => {
    expect(acvp.source).toMatch(
      /^https:\/\/github\.com\/usnistgov\/ACVP-Server\/blob\/[0-9a-f]{40}\/gen-val\/json-files\/ML-KEM-keyGen-FIPS203\//,
    );
    expect(acvp.groups.map((g) => [g.parameterSet, g.digests.length])).toEqual([
      ["ML-KEM-512", 25],
      ["ML-KEM-768", 25],
      ["ML-KEM-1024", 25],
    ]);
  });

  describe.each(ML_KEM_PARAMETER_SETS)("$name", (params) => {
    it.each(group(params).full)(
      "reproduces ek and dk byte for byte (tcId $tcId)",
      (t) => {
        const { publicKey, secretKey } = mlKemKeyPairFromSeed(
          params,
          fromHex(t.d + t.z),
        );
        expect(Buffer.from(publicKey).toString("hex")).toBe(t.ek.toLowerCase());
        expect(Buffer.from(secretKey).toString("hex")).toBe(t.dk.toLowerCase());
      },
    );

    it.each(group(params).digests)("reproduces ek and dk (tcId $tcId)", (t) => {
      const { publicKey, secretKey } = mlKemKeyPairFromSeed(
        params,
        fromHex(t.d + t.z),
      );
      expect(publicKey).toHaveLength(params.publicKeyBytes);
      expect(secretKey).toHaveLength(params.secretKeyBytes);
      expect(sha256(publicKey)).toBe(t.ekSha256);
      expect(sha256(secretKey)).toBe(t.dkSha256);
    });

    it("keeps the full cases consistent with their digests", () => {
      for (const t of group(params).full) {
        const digest = group(params).digests.find((d) => d.tcId === t.tcId);
        expect(digest?.ekSha256).toBe(sha256(fromHex(t.ek)));
        expect(digest?.dkSha256).toBe(sha256(fromHex(t.dk)));
      }
    });
  });
});

describe.each(ML_KEM_PARAMETER_SETS)("generateMlKem($name)", (params) => {
  it("returns a checked key pair of the right sizes and a duration", () => {
    const { keyPair, durationMs } = generateMlKem(params);
    expect(keyPair.publicKey).toHaveLength(params.publicKeyBytes);
    expect(keyPair.secretKey).toHaveLength(params.secretKeyBytes);
    expect(() => validateMlKemKeyPair(params, keyPair)).not.toThrow();
    expect(Number.isFinite(durationMs)).toBe(true);
    expect(durationMs).toBeGreaterThanOrEqual(0);
  });

  it("makes a different key pair every time", () => {
    const a = generateMlKem(params).keyPair;
    const b = generateMlKem(params).keyPair;
    expect(sha256(a.publicKey)).not.toBe(sha256(b.publicKey));
    expect(sha256(a.secretKey)).not.toBe(sha256(b.secretKey));
  });

  it("produces keys that agree on a shared secret", () => {
    // Encapsulation is not offered by the tool; this only proves the keys
    // work together, which size checks alone cannot.
    const { keyPair } = generateMlKem(params);
    const kem = LIBRARY[params.name];
    const { cipherText, sharedSecret } = kem.encapsulate(keyPair.publicKey);
    expect(cipherText).toHaveLength(params.ciphertextBytes);
    expect(sharedSecret).toHaveLength(params.sharedSecretBytes);
    expect(kem.decapsulate(cipherText, keyPair.secretKey)).toEqual(
      sharedSecret,
    );
  });
});

describe("generateMlKem", () => {
  it("draws the seed from crypto.getRandomValues and zeroes it", () => {
    const seeds: Uint8Array[] = [];
    const real = crypto.getRandomValues.bind(crypto);
    vi.spyOn(crypto, "getRandomValues").mockImplementation((array) => {
      const filled = real(array as Uint8Array);
      seeds.push(filled);
      return filled;
    });
    generateMlKem(ML_KEM_768);
    expect(seeds).toHaveLength(1);
    expect(seeds[0]).toHaveLength(64);
    expect(seeds[0].every((byte) => byte === 0)).toBe(true);
  });

  it("refuses to run without a secure random source", () => {
    vi.stubGlobal("crypto", undefined);
    expect(errorCode(() => generateMlKem(ML_KEM_768))).toBe(
      "random-unavailable",
    );
  });
});

describe("mlKemKeyPairFromSeed", () => {
  it.each([0, 32, 63, 65])("refuses a %i-byte seed", (length) => {
    expect(
      errorCode(() => mlKemKeyPairFromSeed(ML_KEM_768, new Uint8Array(length))),
    ).toBe("seed-length");
  });

  it("does not change the caller's seed", () => {
    const t = group(ML_KEM_768).full[0];
    const seed = fromHex(t.d + t.z);
    const copy = seed.slice();
    mlKemKeyPairFromSeed(ML_KEM_768, seed);
    expect(seed).toEqual(copy);
  });

  it("gives each parameter set different keys from the same seed", () => {
    const t = group(ML_KEM_768).full[0];
    const seed = fromHex(t.d + t.z);
    const sizes = ML_KEM_PARAMETER_SETS.map(
      (params) => mlKemKeyPairFromSeed(params, seed).publicKey.length,
    );
    expect(sizes).toEqual([800, 1184, 1568]);
  });
});

describe.each(ML_KEM_PARAMETER_SETS)(
  "validateMlKemPublicKey($name)",
  (params) => {
    const { publicKey } = sample(params);
    const end = 384 * params.k; // where ρ starts

    it("accepts a generated key", () => {
      expect(() => validateMlKemPublicKey(params, publicKey)).not.toThrow();
    });

    it.each([0, -1, 1, 384])("refuses a key off by %i bytes", (delta) => {
      const length = delta === 0 ? 0 : params.publicKeyBytes + delta;
      expect(
        errorCode(() => validateMlKemPublicKey(params, new Uint8Array(length))),
      ).toBe("public-key-length");
    });

    it("refuses another parameter set's public key", () => {
      for (const other of ML_KEM_PARAMETER_SETS) {
        if (other === params) continue;
        expect(
          errorCode(() =>
            validateMlKemPublicKey(params, sample(other).publicKey),
          ),
        ).toBe("public-key-length");
      }
    });

    it("refuses a coefficient of q or more (FIPS 203 modulus check)", () => {
      // Low coefficient of the first pair: 0xD01 = 3329 = q.
      const low = publicKey.slice();
      low[0] = 0x01;
      low[1] = (low[1] & 0xf0) | 0x0d;
      expect(errorCode(() => validateMlKemPublicKey(params, low))).toBe(
        "public-key-modulus",
      );
      // High coefficient of the last pair before ρ: 0xFFF.
      const high = publicKey.slice();
      high[end - 2] |= 0xf0;
      high[end - 1] = 0xff;
      expect(errorCode(() => validateMlKemPublicKey(params, high))).toBe(
        "public-key-modulus",
      );
    });

    it("does not range-check ρ, the trailing 32-byte seed", () => {
      const key = publicKey.slice();
      key.fill(0xff, end);
      expect(() => validateMlKemPublicKey(params, key)).not.toThrow();
    });
  },
);

describe.each(ML_KEM_PARAMETER_SETS)(
  "validateMlKemSecretKey($name)",
  (params) => {
    const { secretKey } = sample(params);
    const hashAt = 768 * params.k + 32;

    it("accepts a generated key", () => {
      expect(() => validateMlKemSecretKey(params, secretKey)).not.toThrow();
    });

    it.each([0, -1, 1, 768])("refuses a key off by %i bytes", (delta) => {
      const length = delta === 0 ? 0 : params.secretKeyBytes + delta;
      expect(
        errorCode(() => validateMlKemSecretKey(params, new Uint8Array(length))),
      ).toBe("secret-key-length");
    });

    it("refuses a key whose stored H(ek) does not match (FIPS 203 hash check)", () => {
      const key = secretKey.slice();
      key[hashAt] ^= 0x01;
      expect(errorCode(() => validateMlKemSecretKey(params, key))).toBe(
        "secret-key-hash",
      );
    });

    it("refuses a key whose embedded public key was altered", () => {
      const key = secretKey.slice();
      key[hashAt - 1] ^= 0x01; // last byte of the embedded ρ
      expect(errorCode(() => validateMlKemSecretKey(params, key))).toBe(
        "secret-key-hash",
      );
    });

    it("refuses an all-zero key of the right length", () => {
      expect(
        errorCode(() =>
          validateMlKemSecretKey(params, new Uint8Array(params.secretKeyBytes)),
        ),
      ).toBe("secret-key-hash");
    });
  },
);

describe("validateMlKemKeyPair", () => {
  const SAMPLE = sample(ML_KEM_768);

  it("refuses keys from two different pairs", () => {
    const other = generateMlKem(ML_KEM_768).keyPair;
    expect(
      errorCode(() =>
        validateMlKemKeyPair(ML_KEM_768, {
          publicKey: other.publicKey,
          secretKey: SAMPLE.secretKey,
        }),
      ),
    ).toBe("key-pair-mismatch");
  });

  it("refuses a truncated private key before comparing", () => {
    expect(
      errorCode(() =>
        validateMlKemKeyPair(ML_KEM_768, {
          publicKey: SAMPLE.publicKey,
          secretKey: SAMPLE.secretKey.subarray(0, 2399),
        }),
      ),
    ).toBe("secret-key-length");
  });

  it("refuses a valid pair checked against the wrong parameter set", () => {
    expect(errorCode(() => validateMlKemKeyPair(ML_KEM_512, SAMPLE))).toBe(
      "public-key-length",
    );
  });
});

describe("wipeMlKemKeyPair", () => {
  it("zeroes the private key and leaves the public key", () => {
    const { keyPair } = generateMlKem(ML_KEM_768);
    const publicKey = keyPair.publicKey.slice();
    wipeMlKemKeyPair(keyPair);
    expect(keyPair.secretKey.every((byte) => byte === 0)).toBe(true);
    expect(keyPair.publicKey).toEqual(publicKey);
  });
});

describe("encoding", () => {
  const bytes = Uint8Array.from([0x00, 0x0f, 0xf0, 0xfb, 0xff]);
  const SAMPLE = sample(ML_KEM_768);

  it("encodes lowercase hex and padded Base64", () => {
    expect(encodeMlKemKey(bytes, "hex")).toBe("000ff0fbff");
    expect(encodeMlKemKey(bytes, "base64")).toBe("AA/w+/8=");
  });

  it.each(ML_KEM_PARAMETER_SETS)(
    "gives the expected lengths for $name",
    (params) => {
      const { publicKey, secretKey } = sample(params);
      const b64 = (n: number) => Math.ceil(n / 3) * 4;
      expect(encodeMlKemKey(publicKey, "hex")).toHaveLength(
        params.publicKeyBytes * 2,
      );
      expect(encodeMlKemKey(secretKey, "hex")).toHaveLength(
        params.secretKeyBytes * 2,
      );
      expect(encodeMlKemKey(publicKey, "base64")).toHaveLength(
        b64(params.publicKeyBytes),
      );
      expect(encodeMlKemKey(secretKey, "base64")).toHaveLength(
        b64(params.secretKeyBytes),
      );
    },
  );

  it.each(
    ML_KEM_PARAMETER_SETS.flatMap(({ name }) =>
      (["hex", "base64"] as const).map((enc) => [name, enc] as const),
    ),
  )("round-trips both %s keys as %s", (name, enc) => {
    const params = mlKemParameterSet(name);
    const { publicKey, secretKey } = sample(params);
    expect(
      parseMlKemPublicKey(params, encodeMlKemKey(publicKey, enc), enc),
    ).toEqual(publicKey);
    expect(
      parseMlKemSecretKey(params, encodeMlKemKey(secretKey, enc), enc),
    ).toEqual(secretKey);
  });

  it("matches the official hex for the ACVP key", () => {
    expect(encodeMlKemKey(SAMPLE.publicKey, "hex")).toBe(
      group(ML_KEM_768).full[0].ek.toLowerCase(),
    );
  });

  it("ignores whitespace and accepts uppercase hex", () => {
    const hex = encodeMlKemKey(SAMPLE.publicKey, "hex").toUpperCase();
    const wrapped = hex.replace(/(.{64})/g, "$1\n");
    expect(parseMlKemPublicKey(ML_KEM_768, wrapped, "hex")).toEqual(
      SAMPLE.publicKey,
    );
    const b64 = encodeMlKemKey(SAMPLE.publicKey, "base64");
    expect(
      parseMlKemPublicKey(
        ML_KEM_768,
        b64.replace(/(.{76})/g, "$1\r\n"),
        "base64",
      ),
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

  it("decodes the largest key in either encoding", () => {
    const { secretKey } = sample(ML_KEM_1024);
    for (const enc of ["hex", "base64"] as const) {
      expect(decodeMlKemKey(encodeMlKemKey(secretKey, enc), enc)).toEqual(
        secretKey,
      );
    }
  });

  it("refuses well-encoded text of the wrong size", () => {
    const short = encodeMlKemKey(SAMPLE.publicKey.subarray(0, 1183), "base64");
    expect(
      errorCode(() => parseMlKemPublicKey(ML_KEM_768, short, "base64")),
    ).toBe("public-key-length");
    // A public key is not a private key, whatever its encoding.
    const publicHex = encodeMlKemKey(SAMPLE.publicKey, "hex");
    expect(
      errorCode(() => parseMlKemSecretKey(ML_KEM_768, publicHex, "hex")),
    ).toBe("secret-key-length");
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
