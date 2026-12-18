import { createHash } from "node:crypto";
import {
  ml_kem512,
  ml_kem768,
  ml_kem1024,
} from "@noble/post-quantum/ml-kem.js";
import { afterEach, describe, expect, it, vi } from "vitest";
import acvpEncapDecap from "./__fixtures__/ml-kem/acvp-encap-decap.json";
import acvp from "./__fixtures__/ml-kem/acvp-keygen.json";
import {
  byteCount,
  decapsulateMlKem,
  decodeMlKemInput,
  decodeMlKemKey,
  differingBytes,
  encapsulateMlKem,
  encodeMlKemKey,
  formatDurationMs,
  generateMlKem,
  inspectMlKemInput,
  MAX_ML_KEM_INPUT_CHARS,
  ML_KEM_512,
  ML_KEM_768,
  ML_KEM_1024,
  ML_KEM_PARAMETER_SETS,
  MlKemError,
  type MlKemErrorCode,
  type MlKemParameterSet,
  mlKemEncapsulateWithMessage,
  mlKemKeyPairFromSeed,
  mlKemParameterSet,
  mlKemPrivateKeySetFor,
  mlKemPublicKeyFromSecretKey,
  mlKemSecretsMatch,
  tamperMlKemCiphertext,
  validateMlKemCiphertext,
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

// Decode, then check, as a later tool reading a value of known encoding would.
function parsePublicKey(
  params: MlKemParameterSet,
  text: string,
  encoding: "hex" | "base64",
) {
  const bytes = decodeMlKemKey(text, encoding);
  validateMlKemPublicKey(params, bytes);
  return bytes;
}

function parseSecretKey(
  params: MlKemParameterSet,
  text: string,
  encoding: "hex" | "base64",
) {
  const bytes = decodeMlKemKey(text, encoding);
  validateMlKemSecretKey(params, bytes);
  return bytes;
}

function parseCiphertext(
  params: MlKemParameterSet,
  text: string,
  encoding: "hex" | "base64",
) {
  const bytes = decodeMlKemKey(text, encoding);
  validateMlKemCiphertext(params, bytes);
  return bytes;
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

  it.each(ML_KEM_PARAMETER_SETS)(
    "zeroes a $name private key that fails its checks",
    async (params) => {
      // The library's exports are frozen, so load this module against a
      // copy whose key generation makes a mismatched pair.
      const made: Uint8Array[] = [];
      vi.resetModules();
      vi.doMock("@noble/post-quantum/ml-kem.js", async (importOriginal) => {
        const original =
          await importOriginal<
            typeof import("@noble/post-quantum/ml-kem.js")
          >();
        const broken = (kem: typeof original.ml_kem768) => ({
          ...kem,
          keygen: (seed?: Uint8Array) => {
            const pair = kem.keygen(seed);
            // A public key that is not the one inside the private key. The
            // last byte is part of the seed ρ, which no range check reads.
            pair.publicKey[pair.publicKey.length - 1] ^= 0x01;
            made.push(pair.secretKey);
            return pair;
          },
        });
        return {
          ...original,
          ml_kem512: broken(original.ml_kem512),
          ml_kem768: broken(original.ml_kem768),
          ml_kem1024: broken(original.ml_kem1024),
        };
      });
      try {
        const mod = await import("./ml-kem");
        const set = mod.mlKemParameterSet(params.name);
        // This copy has its own MlKemError class.
        const code = (run: () => unknown) => {
          try {
            run();
          } catch (e) {
            if (e instanceof mod.MlKemError) return e.code;
            throw e;
          }
          return undefined;
        };
        expect(code(() => mod.generateMlKem(set))).toBe("key-pair-mismatch");
        expect(
          code(() => mod.mlKemKeyPairFromSeed(set, new Uint8Array(64))),
        ).toBe("key-pair-mismatch");
      } finally {
        vi.doUnmock("@noble/post-quantum/ml-kem.js");
        vi.resetModules();
      }
      expect(made).toHaveLength(2);
      for (const key of made) {
        expect(key).toHaveLength(params.secretKeyBytes);
        expect(key.every((byte) => byte === 0)).toBe(true);
      }
    },
  );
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
    expect(parsePublicKey(params, encodeMlKemKey(publicKey, enc), enc)).toEqual(
      publicKey,
    );
    expect(parseSecretKey(params, encodeMlKemKey(secretKey, enc), enc)).toEqual(
      secretKey,
    );
  });

  it("matches the official hex for the ACVP key", () => {
    expect(encodeMlKemKey(SAMPLE.publicKey, "hex")).toBe(
      group(ML_KEM_768).full[0].ek.toLowerCase(),
    );
  });

  it("ignores whitespace and accepts uppercase hex", () => {
    const hex = encodeMlKemKey(SAMPLE.publicKey, "hex").toUpperCase();
    const wrapped = hex.replace(/(.{64})/g, "$1\n");
    expect(parsePublicKey(ML_KEM_768, wrapped, "hex")).toEqual(
      SAMPLE.publicKey,
    );
    const b64 = encodeMlKemKey(SAMPLE.publicKey, "base64");
    expect(
      parsePublicKey(ML_KEM_768, b64.replace(/(.{76})/g, "$1\r\n"), "base64"),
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
    expect(errorCode(() => parsePublicKey(ML_KEM_768, short, "base64"))).toBe(
      "public-key-length",
    );
    // A public key is not a private key, whatever its encoding.
    const publicHex = encodeMlKemKey(SAMPLE.publicKey, "hex");
    expect(errorCode(() => parseSecretKey(ML_KEM_768, publicHex, "hex"))).toBe(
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

function encapDecapSet(params: MlKemParameterSet) {
  const found = acvpEncapDecap.sets.find((s) => s.parameterSet === params.name);
  if (!found) throw new Error(`No ACVP encapDecap set for ${params.name}`);
  return found;
}

const hex = (bytes: Uint8Array) => Buffer.from(bytes).toString("hex");

describe("NIST ACVP ML-KEM encapDecap vectors (FIPS 203)", () => {
  it("covers every parameter set of the official file", () => {
    expect(acvpEncapDecap.source).toMatch(
      /^https:\/\/github\.com\/usnistgov\/ACVP-Server\/blob\/[0-9a-f]{40}\/gen-val\/json-files\/ML-KEM-encapDecap-FIPS203\//,
    );
    expect(acvpEncapDecap.sets.map((s) => s.parameterSet)).toEqual(
      ML_KEM_PARAMETER_SETS.map((p) => p.name),
    );
  });

  describe.each(ML_KEM_PARAMETER_SETS)("$name", (params) => {
    const set = encapDecapSet(params);

    it.each(set.encapsulation)(
      "encapsulates to the official ciphertext and secret (tcId $tcId)",
      (t) => {
        const { cipherText, sharedSecret } = mlKemEncapsulateWithMessage(
          params,
          fromHex(t.ek),
          fromHex(t.m),
        );
        expect(cipherText).toHaveLength(params.ciphertextBytes);
        expect(sha256(cipherText)).toBe(t.cSha256);
        expect(hex(sharedSecret)).toBe(t.k.toLowerCase());
      },
    );

    it.each(set.decapsulation)(
      "decapsulates to the official secret: $reason (tcId $tcId)",
      (t) => {
        // A "modified ciphertext" case is not an error: implicit rejection
        // returns a pseudorandom secret, which the vector pins down.
        const { sharedSecret, durationMs } = decapsulateMlKem(
          params,
          fromHex(t.c),
          fromHex(t.dk),
        );
        expect(hex(sharedSecret)).toBe(t.k.toLowerCase());
        expect(durationMs).toBeGreaterThanOrEqual(0);
      },
    );

    it("holds every case of the official file", () => {
      // ACVP vsId 42: 25 encapsulations, 10 decapsulations and 10 cases of
      // each key check per parameter set, half valid and half not.
      expect(set.encapsulation).toHaveLength(25);
      const count = (cases: { reason: string }[], reason: string) =>
        cases.filter((t) => t.reason === reason).length;
      expect(set.decapsulation).toHaveLength(10);
      expect(count(set.decapsulation, "valid decapsulation")).toBe(5);
      expect(count(set.decapsulation, "modified ciphertext")).toBe(5);
      expect(set.encapsulationKeyCheck).toHaveLength(10);
      expect(
        set.encapsulationKeyCheck.filter((t) => t.testPassed),
      ).toHaveLength(5);
      expect(set.decapsulationKeyCheck).toHaveLength(10);
      expect(
        set.decapsulationKeyCheck.filter((t) => t.testPassed),
      ).toHaveLength(5);
      const ids = [
        ...set.encapsulation,
        ...set.decapsulation,
        ...set.encapsulationKeyCheck,
        ...set.decapsulationKeyCheck,
      ].map((t) => t.tcId);
      expect(new Set(ids).size).toBe(ids.length);
    });

    it.each(set.encapsulationKeyCheck)(
      "agrees with the public-key check: $reason (tcId $tcId)",
      (t) => {
        const code = errorCode(() =>
          validateMlKemPublicKey(params, fromHex(t.ek)),
        );
        expect(code).toBe(t.testPassed ? undefined : "public-key-modulus");
      },
    );

    it.each(set.decapsulationKeyCheck)(
      "agrees with the private-key check: $reason (tcId $tcId)",
      (t) => {
        const code = errorCode(() =>
          validateMlKemSecretKey(params, fromHex(t.dk)),
        );
        expect(code).toBe(t.testPassed ? undefined : "secret-key-hash");
      },
    );
  });
});

describe.each(ML_KEM_PARAMETER_SETS)("encapsulateMlKem($name)", (params) => {
  it("makes a ciphertext the private key turns back into the same secret", () => {
    const { keyPair } = generateMlKem(params);
    const sent = encapsulateMlKem(params, keyPair.publicKey);
    expect(sent.cipherText).toHaveLength(params.ciphertextBytes);
    expect(sent.sharedSecret).toHaveLength(params.sharedSecretBytes);
    expect(Number.isFinite(sent.durationMs)).toBe(true);
    const received = decapsulateMlKem(
      params,
      sent.cipherText,
      keyPair.secretKey,
    );
    expect(received.sharedSecret).toEqual(sent.sharedSecret);
  });

  it("gives a new ciphertext and secret every time", () => {
    const { publicKey } = sample(params);
    const a = encapsulateMlKem(params, publicKey);
    const b = encapsulateMlKem(params, publicKey);
    expect(hex(a.cipherText)).not.toBe(hex(b.cipherText));
    expect(hex(a.sharedSecret)).not.toBe(hex(b.sharedSecret));
  });

  it("refuses another parameter set's public key", () => {
    for (const other of ML_KEM_PARAMETER_SETS) {
      if (other === params) continue;
      expect(
        errorCode(() => encapsulateMlKem(params, sample(other).publicKey)),
      ).toBe("public-key-length");
    }
  });
});

describe("encapsulateMlKem", () => {
  it("draws m from crypto.getRandomValues and zeroes it", () => {
    const { publicKey } = sample(ML_KEM_768);
    const messages: Uint8Array[] = [];
    const real = crypto.getRandomValues.bind(crypto);
    vi.spyOn(crypto, "getRandomValues").mockImplementation((array) => {
      const filled = real(array as Uint8Array);
      messages.push(filled);
      return filled;
    });
    encapsulateMlKem(ML_KEM_768, publicKey);
    expect(messages).toHaveLength(1);
    expect(messages[0]).toHaveLength(32);
    expect(messages[0].every((byte) => byte === 0)).toBe(true);
  });

  it("refuses an out-of-range public key before encapsulating", () => {
    const key = sample(ML_KEM_768).publicKey.slice();
    key[0] = 0xff;
    key[1] |= 0x0f;
    expect(errorCode(() => encapsulateMlKem(ML_KEM_768, key))).toBe(
      "public-key-modulus",
    );
  });

  it("refuses to run without a secure random source", () => {
    const { publicKey } = sample(ML_KEM_768);
    vi.stubGlobal("crypto", undefined);
    expect(errorCode(() => encapsulateMlKem(ML_KEM_768, publicKey))).toBe(
      "random-unavailable",
    );
  });

  it.each([0, 31, 33])("refuses a %i-byte message m", (length) => {
    expect(
      errorCode(() =>
        mlKemEncapsulateWithMessage(
          ML_KEM_768,
          sample(ML_KEM_768).publicKey,
          new Uint8Array(length),
        ),
      ),
    ).toBe("message-length");
  });
});

describe.each(ML_KEM_PARAMETER_SETS)("decapsulateMlKem($name)", (params) => {
  const { publicKey, secretKey } = sample(params);
  const sent = mlKemEncapsulateWithMessage(
    params,
    publicKey,
    new Uint8Array(32).fill(7),
  );
  const last = params.ciphertextBytes - 1;
  // The first byte of the stored hash H(ek): dk_PKE ‖ ek ‖ H(ek) ‖ z.
  const hashByte = 768 * params.k + 32;

  it("turns a changed ciphertext into a different secret, not an error", () => {
    for (const at of [0, 500, last]) {
      const changed = sent.cipherText.slice();
      changed[at] ^= 0x01;
      const { sharedSecret } = decapsulateMlKem(params, changed, secretKey);
      expect(sharedSecret).toHaveLength(32);
      expect(hex(sharedSecret)).not.toBe(hex(sent.sharedSecret));
    }
  });

  it("gives another key's holder a different secret, not an error", () => {
    const other = generateMlKem(params).keyPair;
    const { sharedSecret } = decapsulateMlKem(
      params,
      sent.cipherText,
      other.secretKey,
    );
    expect(hex(sharedSecret)).not.toBe(hex(sent.sharedSecret));
  });

  it.each([0, -1, 1])("refuses a ciphertext off by %i bytes", (delta) => {
    const length = delta === 0 ? 0 : params.ciphertextBytes + delta;
    expect(
      errorCode(() =>
        decapsulateMlKem(params, new Uint8Array(length), secretKey),
      ),
    ).toBe("ciphertext-length");
  });

  it("refuses another parameter set's ciphertext", () => {
    const other = ML_KEM_PARAMETER_SETS.find((set) => set !== params);
    if (!other) throw new Error("No other parameter set");
    expect(
      errorCode(() =>
        decapsulateMlKem(
          params,
          new Uint8Array(other.ciphertextBytes),
          secretKey,
        ),
      ),
    ).toBe(
      other.ciphertextBytes === params.ciphertextBytes
        ? undefined
        : "ciphertext-length",
    );
  });

  it("refuses a private key that fails the hash check", () => {
    const key = secretKey.slice();
    key[hashByte] ^= 0x01;
    expect(
      errorCode(() => decapsulateMlKem(params, sent.cipherText, key)),
    ).toBe("secret-key-hash");
  });

  it("leaves the caller's ciphertext and key unchanged", () => {
    const cipherText = sent.cipherText.slice();
    const key = secretKey.slice();
    decapsulateMlKem(params, cipherText, key);
    expect(cipherText).toEqual(sent.cipherText);
    expect(key).toEqual(secretKey);
  });
});

describe("mlKemPublicKeyFromSecretKey", () => {
  it.each(ML_KEM_PARAMETER_SETS)("recovers the $name public key", (params) => {
    const { publicKey, secretKey } = sample(params);
    const recovered = mlKemPublicKeyFromSecretKey(params, secretKey);
    expect(recovered).toEqual(publicKey);
    // A copy: wiping the private key does not touch it.
    const copy = secretKey.slice();
    const fromCopy = mlKemPublicKeyFromSecretKey(params, copy);
    copy.fill(0);
    expect(fromCopy).toEqual(publicKey);
  });

  it.each(ML_KEM_PARAMETER_SETS)(
    "refuses a damaged $name private key",
    (params) => {
      const key = sample(params).secretKey.slice();
      key[768 * params.k + 32] ^= 0x01;
      expect(errorCode(() => mlKemPublicKeyFromSecretKey(params, key))).toBe(
        "secret-key-hash",
      );
    },
  );
});

describe.each(ML_KEM_PARAMETER_SETS)("ciphertext parsing ($name)", (params) => {
  const sent = encapsulateMlKem(params, sample(params).publicKey);

  it.each(["hex", "base64"] as const)("round-trips as %s", (enc) => {
    expect(
      parseCiphertext(params, encodeMlKemKey(sent.cipherText, enc), enc),
    ).toEqual(sent.cipherText);
  });

  it("refuses a ciphertext of a set with another ciphertext size", () => {
    for (const other of ML_KEM_PARAMETER_SETS) {
      if (other.ciphertextBytes === params.ciphertextBytes) continue;
      expect(
        errorCode(() => validateMlKemCiphertext(other, sent.cipherText)),
      ).toBe("ciphertext-length");
    }
  });
});

describe("decodeMlKemInput", () => {
  const { publicKey } = sample(ML_KEM_768);
  const sent = encapsulateMlKem(ML_KEM_768, publicKey);

  it.each(ML_KEM_PARAMETER_SETS)(
    "takes every $name value as hex or Base64",
    (params) => {
      const pair = sample(params);
      const values = [
        ["publicKey", pair.publicKey],
        ["secretKey", pair.secretKey],
        ["ciphertext", encapsulateMlKem(params, pair.publicKey).cipherText],
      ] as const;
      for (const [kind, bytes] of values) {
        for (const encoding of ["hex", "base64"] as const) {
          const decoded = decodeMlKemInput(
            params,
            kind,
            encodeMlKemKey(bytes, encoding),
          );
          expect(decoded.encoding).toBe(encoding);
          expect(decoded.ambiguous).toBe(false);
          expect(decoded.bytes).toEqual(bytes);
        }
      }
    },
  );

  it("takes uppercase hex with line breaks", () => {
    const text = encodeMlKemKey(publicKey, "hex")
      .toUpperCase()
      .replace(/(.{64})/g, "$1\n");
    expect(decodeMlKemInput(ML_KEM_768, "publicKey", text).bytes).toEqual(
      publicKey,
    );
  });

  it("says how long a wrong-size value is, in the encoding it parsed as", () => {
    const short = encodeMlKemKey(publicKey.subarray(0, 100), "hex");
    expect(() => decodeMlKemInput(ML_KEM_768, "publicKey", short)).toThrow(
      "An ML-KEM-768 public key is 1,184 bytes; this is 100 bytes as hex.",
    );
    const b64 = encodeMlKemKey(sent.cipherText.subarray(0, 99), "base64");
    expect(() => decodeMlKemInput(ML_KEM_768, "ciphertext", b64)).toThrow(
      "An ML-KEM-768 ciphertext is 1,088 bytes; this is 99 bytes as Base64.",
    );
    expect(
      errorCode(() => decodeMlKemInput(ML_KEM_768, "secretKey", short)),
    ).toBe("secret-key-length");
  });

  it("refuses text that is neither hex nor Base64", () => {
    expect(
      errorCode(() => decodeMlKemInput(ML_KEM_768, "publicKey", "not a key!")),
    ).toBe("encoding");
  });

  it("refuses text longer than any key before decoding it", () => {
    expect(() =>
      decodeMlKemInput(ML_KEM_768, "publicKey", "0".repeat(20_000)),
    ).toThrow(/longer than any ML-KEM key/);
  });
});

describe("inspectMlKemInput", () => {
  const { publicKey, secretKey } = sample(ML_KEM_768);

  it("reports empty text as empty", () => {
    expect(inspectMlKemInput(ML_KEM_768, "publicKey", "  \n")).toEqual({
      state: "empty",
    });
  });

  it("returns a valid public key's bytes and encoding", () => {
    const result = inspectMlKemInput(
      ML_KEM_768,
      "publicKey",
      encodeMlKemKey(publicKey, "base64"),
    );
    expect(result).toEqual({
      state: "valid",
      encoding: "base64",
      ambiguous: false,
      bytes: publicKey,
    });
  });

  it("returns the public key inside a private key, never the private key", () => {
    const result = inspectMlKemInput(
      ML_KEM_768,
      "secretKey",
      encodeMlKemKey(secretKey, "hex"),
    );
    expect(result.state).toBe("valid");
    if (result.state === "valid") expect(result.bytes).toEqual(publicKey);
  });

  it.each(
    ML_KEM_PARAMETER_SETS.flatMap((params) =>
      (["hex", "base64"] as const).map((encoding) => ({ params, encoding })),
    ),
  )(
    "zeroes the $params.name private key bytes it decoded from $encoding",
    ({ params, encoding }) => {
      const decoded: Uint8Array[] = [];
      const real = Uint8Array.prototype.fill;
      vi.spyOn(Uint8Array.prototype, "fill").mockImplementation(function (
        this: Uint8Array,
        ...args: Parameters<Uint8Array["fill"]>
      ) {
        if (this.length === params.secretKeyBytes) decoded.push(this);
        return real.apply(this, args);
      });
      const result = inspectMlKemInput(
        params,
        "secretKey",
        encodeMlKemKey(sample(params).secretKey, encoding),
      );
      expect(result.state).toBe("valid");
      expect(decoded.length).toBeGreaterThan(0);
      for (const bytes of decoded) {
        expect(bytes.every((byte) => byte === 0)).toBe(true);
      }
    },
  );

  it.each(ML_KEM_PARAMETER_SETS)(
    "zeroes a $name private key that fails its checks",
    (params) => {
      const damaged = sample(params).secretKey.slice();
      damaged[768 * params.k + 32] ^= 1;
      const decoded: Uint8Array[] = [];
      const real = Uint8Array.prototype.fill;
      vi.spyOn(Uint8Array.prototype, "fill").mockImplementation(function (
        this: Uint8Array,
        ...args: Parameters<Uint8Array["fill"]>
      ) {
        if (this.length === params.secretKeyBytes) decoded.push(this);
        return real.apply(this, args);
      });
      const result = inspectMlKemInput(
        params,
        "secretKey",
        encodeMlKemKey(damaged, "hex"),
      );
      expect(result.state === "invalid" && result.error.code).toBe(
        "secret-key-hash",
      );
      expect(decoded.length).toBeGreaterThan(0);
      for (const bytes of decoded) {
        expect(bytes.every((byte) => byte === 0)).toBe(true);
      }
    },
  );

  it("names the parameter set a wrong-size value belongs to", () => {
    const other = sample(ML_KEM_1024);
    for (const [kind, bytes] of [
      ["publicKey", other.publicKey],
      ["secretKey", other.secretKey],
    ] as const) {
      const result = inspectMlKemInput(
        ML_KEM_768,
        kind,
        encodeMlKemKey(bytes, "hex"),
      );
      expect(result.state).toBe("invalid");
      if (result.state === "invalid") {
        expect(result.otherSet).toBe(ML_KEM_1024);
      }
    }
  });

  it("names no other set when the length fits none", () => {
    const result = inspectMlKemInput(ML_KEM_768, "publicKey", "00ff");
    expect(result.state).toBe("invalid");
    if (result.state === "invalid") expect(result.otherSet).toBeUndefined();
  });

  it.each(ML_KEM_PARAMETER_SETS)(
    "reports the FIPS 203 checks for $name",
    (params) => {
      const pair = sample(params);
      const badKey = pair.publicKey.slice();
      badKey[0] = 0xff;
      badKey[1] |= 0x0f;
      const bad = inspectMlKemInput(
        params,
        "publicKey",
        encodeMlKemKey(badKey, "hex"),
      );
      expect(bad.state === "invalid" && bad.error.code).toBe(
        "public-key-modulus",
      );
      const damaged = pair.secretKey.slice();
      damaged[768 * params.k + 32] ^= 1;
      const hashFail = inspectMlKemInput(
        params,
        "secretKey",
        encodeMlKemKey(damaged, "hex"),
      );
      expect(hashFail.state === "invalid" && hashFail.error.code).toBe(
        "secret-key-hash",
      );
    },
  );

  it.each(
    ML_KEM_PARAMETER_SETS.flatMap((params) =>
      (["hex", "base64"] as const).map((encoding) => ({ params, encoding })),
    ),
  )(
    "names a $params.name private key ($encoding) pasted as a public key or ciphertext",
    ({ params, encoding }) => {
      const text = encodeMlKemKey(sample(params).secretKey, encoding);
      for (const fieldSet of ML_KEM_PARAMETER_SETS) {
        for (const kind of ["publicKey", "ciphertext"] as const) {
          const result = inspectMlKemInput(fieldSet, kind, text);
          expect(result.state).toBe("invalid");
          if (result.state === "invalid") {
            expect(result.privateKeySet).toBe(params);
          }
        }
      }
    },
  );

  it("does not take hex that only fits as Base64 for a private key", () => {
    // A 1,088-byte ciphertext as hex is 2,176 digits, which read as Base64
    // are 1,632 bytes: an ML-KEM-512 private key's size, but not one.
    const sent = encapsulateMlKem(ML_KEM_768, publicKey);
    const text = encodeMlKemKey(sent.cipherText, "hex");
    expect(mlKemPrivateKeySetFor(text)).toBeUndefined();
    const result = inspectMlKemInput(ML_KEM_512, "ciphertext", text);
    expect(result.state === "invalid" && result.otherSet).toBe(ML_KEM_768);
    expect(result.state === "invalid" && result.privateKeySet).toBeUndefined();
  });

  it("never flags a public key or ciphertext as a private key", () => {
    for (const params of ML_KEM_PARAMETER_SETS) {
      const pair = sample(params);
      const sent = encapsulateMlKem(params, pair.publicKey);
      for (const bytes of [pair.publicKey, sent.cipherText]) {
        for (const encoding of ["hex", "base64"] as const) {
          expect(
            mlKemPrivateKeySetFor(encodeMlKemKey(bytes, encoding)),
          ).toBeUndefined();
        }
      }
    }
    expect(mlKemPrivateKeySetFor("  ")).toBeUndefined();
    // The private-key field itself is never told it holds a private key.
    const short = inspectMlKemInput(ML_KEM_768, "secretKey", "00ff");
    expect(short.state === "invalid" && short.privateKeySet).toBeUndefined();
  });

  it("zeroes the private key bytes it decodes to name the set", () => {
    const decoded: Uint8Array[] = [];
    const real = Uint8Array.prototype.fill;
    vi.spyOn(Uint8Array.prototype, "fill").mockImplementation(function (
      this: Uint8Array,
      ...args: Parameters<Uint8Array["fill"]>
    ) {
      if (this.length === ML_KEM_768.secretKeyBytes) decoded.push(this);
      return real.apply(this, args);
    });
    expect(mlKemPrivateKeySetFor(encodeMlKemKey(secretKey, "base64"))).toBe(
      ML_KEM_768,
    );
    expect(decoded.length).toBeGreaterThan(0);
    for (const bytes of decoded) {
      expect(bytes.every((byte) => byte === 0)).toBe(true);
    }
  });
});

describe("review fixes", () => {
  it("copies the public key out of a Node Buffer private key", () => {
    const { publicKey, secretKey } = sample(ML_KEM_768);
    const buffer = Buffer.from(secretKey);
    const recovered = mlKemPublicKeyFromSecretKey(ML_KEM_768, buffer);
    buffer.fill(0);
    expect(recovered).toEqual(publicKey);
  });

  it("refuses non-canonical Base64 (stray padding bits)", () => {
    const zeros = encodeMlKemKey(new Uint8Array(1088), "base64");
    expect(zeros.endsWith("A=")).toBe(true);
    expect(decodeMlKemKey(zeros, "base64")).toHaveLength(1088);
    for (const last of ["B=", "C=", "D="]) {
      expect(
        errorCode(() =>
          decodeMlKemKey(`${zeros.slice(0, -2)}${last}`, "base64"),
        ),
      ).toBe("encoding");
    }
  });

  it("flags hex-only text that only fits when read as Base64", () => {
    // 1,024 zeros: 512 bytes of (truncated) hex, or a 768-byte Base64 value.
    const text = "0".repeat(1024);
    const decoded = decodeMlKemInput(ML_KEM_512, "ciphertext", text);
    expect(decoded.encoding).toBe("base64");
    expect(decoded.ambiguous).toBe(true);
    const inspection = inspectMlKemInput(ML_KEM_512, "ciphertext", text);
    expect(inspection.state === "valid" && inspection.ambiguous).toBe(true);
  });

  it("does not flag ordinary hex or Base64", () => {
    const { publicKey } = sample(ML_KEM_768);
    for (const enc of ["hex", "base64"] as const) {
      expect(
        decodeMlKemInput(
          ML_KEM_768,
          "publicKey",
          encodeMlKemKey(publicKey, enc),
        ).ambiguous,
      ).toBe(false);
    }
  });

  it("says 1 byte, not 1 bytes", () => {
    expect(byteCount(1)).toBe("1 byte");
    expect(byteCount(1184)).toBe("1,184 bytes");
    expect(() => decodeMlKemInput(ML_KEM_768, "publicKey", "00")).toThrow(
      "this is 1 byte as hex.",
    );
  });

  it("exposes the input cap the fields enforce", () => {
    expect(MAX_ML_KEM_INPUT_CHARS).toBeGreaterThan(
      ML_KEM_1024.secretKeyBytes * 2,
    );
  });
});

describe.each(ML_KEM_PARAMETER_SETS)(
  "key exchange helpers ($name)",
  (params) => {
    const alice = sample(params);
    const bob = mlKemEncapsulateWithMessage(
      params,
      alice.publicKey,
      new Uint8Array(32).fill(9),
    );

    it("agrees on the secret when the ciphertext arrives unchanged", () => {
      const { sharedSecret } = decapsulateMlKem(
        params,
        bob.cipherText,
        alice.secretKey,
      );
      expect(mlKemSecretsMatch(sharedSecret, bob.sharedSecret)).toBe(true);
    });

    it.each([0, 1, params.ciphertextBytes - 1])(
      "flips one bit of byte %i, so Alice gets another secret and no error",
      (index) => {
        const original = bob.cipherText.slice();
        const tampered = tamperMlKemCiphertext(bob.cipherText, index);
        expect(bob.cipherText).toEqual(original);
        expect(differingBytes(bob.cipherText, tampered)).toEqual([index]);
        expect(tampered[index] ^ original[index]).toBe(1);
        const { sharedSecret } = decapsulateMlKem(
          params,
          tampered,
          alice.secretKey,
        );
        expect(sharedSecret).toHaveLength(32);
        expect(mlKemSecretsMatch(sharedSecret, bob.sharedSecret)).toBe(false);
      },
    );

    it("refuses a byte outside the ciphertext", () => {
      for (const index of [-1, params.ciphertextBytes, 1.5, Number.NaN]) {
        expect(() => tamperMlKemCiphertext(bob.cipherText, index)).toThrow(
          RangeError,
        );
      }
    });
  },
);

describe("differingBytes and mlKemSecretsMatch", () => {
  it("lists every changed position, and none for equal bytes", () => {
    expect(
      differingBytes(Uint8Array.of(1, 2, 3), Uint8Array.of(1, 2, 3)),
    ).toEqual([]);
    expect(
      differingBytes(Uint8Array.of(1, 2, 3), Uint8Array.of(0, 2, 4)),
    ).toEqual([0, 2]);
  });

  it("cannot compare positions of different lengths", () => {
    expect(
      differingBytes(Uint8Array.of(1, 2), Uint8Array.of(1, 2, 3)),
    ).toBeNull();
  });

  it("does not match secrets of different lengths or bytes", () => {
    expect(mlKemSecretsMatch(new Uint8Array(32), new Uint8Array(31))).toBe(
      false,
    );
    expect(
      mlKemSecretsMatch(new Uint8Array(32), new Uint8Array(32).fill(1)),
    ).toBe(false);
    expect(mlKemSecretsMatch(new Uint8Array(32), new Uint8Array(32))).toBe(
      true,
    );
  });
});
