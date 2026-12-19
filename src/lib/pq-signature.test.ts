import { createHash } from "node:crypto";
import { ml_dsa44, ml_dsa65, ml_dsa87 } from "@noble/post-quantum/ml-dsa.js";
import * as slh from "@noble/post-quantum/slh-dsa.js";
import { afterEach, describe, expect, it, vi } from "vitest";
import mlDsaVectors from "./__fixtures__/pq-signature/acvp-ml-dsa.json";
import interfaceVectors from "./__fixtures__/pq-signature/acvp-signature-interfaces.json";
import slhDsaVectors from "./__fixtures__/pq-signature/acvp-slh-dsa.json";
import slhSigVerSha2 from "./__fixtures__/pq-signature/acvp-slh-dsa-sigver-sha2.json";
import slhSigVerShake from "./__fixtures__/pq-signature/acvp-slh-dsa-sigver-shake.json";
import {
  algorithmsWithLength,
  decodeSignatureInput,
  encodeSignatureContext,
  generateSignatureKeyPair,
  MAX_CONTEXT_BYTES,
  MAX_SIGNATURE_INPUT_CHARS,
  misplacedSignatureInput,
  SIGNATURE_ALGORITHMS,
  type SignatureAlgorithm,
  SignatureError,
  type SignatureErrorCode,
  signatureAlgorithm,
  signatureKeyPairFromSeed,
  signMessage,
  verifySignature,
  verifySignatureVariant,
  wipeSignatureKeyPair,
} from "./pq-signature";

const fromHex = (hex: string) => Uint8Array.from(Buffer.from(hex, "hex"));
const hex = (bytes: Uint8Array) => Buffer.from(bytes).toString("hex");
const sha256 = (bytes: Uint8Array) =>
  createHash("sha256").update(bytes).digest("hex");

function errorCode(run: () => unknown): SignatureErrorCode | undefined {
  try {
    run();
  } catch (e) {
    if (e instanceof SignatureError) return e.code;
    throw e;
  }
  return undefined;
}

const LIBRARY_LENGTHS: Record<string, { lengths: Record<string, number> }> = {
  "ML-DSA-44": ml_dsa44,
  "ML-DSA-65": ml_dsa65,
  "ML-DSA-87": ml_dsa87,
  ...Object.fromEntries(
    Object.entries(slh)
      .filter(([name]) => name.startsWith("slh_dsa_"))
      .map(([name, impl]) => [
        name
          .replace("slh_dsa_", "SLH-DSA-")
          .replace("sha2_", "SHA2-")
          .replace("shake_", "SHAKE-"),
        impl as { lengths: Record<string, number> },
      ]),
  ),
};

const ML_DSA = SIGNATURE_ALGORITHMS.filter((a) => a.family === "ML-DSA");
const SLH_DSA = SIGNATURE_ALGORITHMS.filter((a) => a.family === "SLH-DSA");
const FAST = SIGNATURE_ALGORITHMS.filter((a) => a.variant !== "small");

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("signature algorithms", () => {
  it("lists ML-DSA-44/65/87 and the 12 SLH-DSA sets", () => {
    expect(SIGNATURE_ALGORITHMS.map((a) => a.name)).toEqual([
      "ML-DSA-44",
      "ML-DSA-65",
      "ML-DSA-87",
      "SLH-DSA-SHA2-128f",
      "SLH-DSA-SHA2-128s",
      "SLH-DSA-SHA2-192f",
      "SLH-DSA-SHA2-192s",
      "SLH-DSA-SHA2-256f",
      "SLH-DSA-SHA2-256s",
      "SLH-DSA-SHAKE-128f",
      "SLH-DSA-SHAKE-128s",
      "SLH-DSA-SHAKE-192f",
      "SLH-DSA-SHAKE-192s",
      "SLH-DSA-SHAKE-256f",
      "SLH-DSA-SHAKE-256s",
    ]);
  });

  it.each([
    ["ML-DSA-44", 2, 1312, 2560, 2420],
    ["ML-DSA-65", 3, 1952, 4032, 3309],
    ["ML-DSA-87", 5, 2592, 4896, 4627],
    ["SLH-DSA-SHA2-128s", 1, 32, 64, 7856],
    ["SLH-DSA-SHAKE-128f", 1, 32, 64, 17088],
    ["SLH-DSA-SHA2-192s", 3, 48, 96, 16224],
    ["SLH-DSA-SHAKE-192f", 3, 48, 96, 35664],
    ["SLH-DSA-SHA2-256s", 5, 64, 128, 29792],
    ["SLH-DSA-SHAKE-256f", 5, 64, 128, 49856],
  ] as const)(
    "%s has FIPS category %i and %i / %i / %i-byte keys and signatures",
    (name, category, pk, sk, sig) => {
      const a = signatureAlgorithm(name);
      expect(a.securityCategory).toBe(category);
      expect([a.publicKeyBytes, a.secretKeyBytes, a.signatureBytes]).toEqual([
        pk,
        sk,
        sig,
      ]);
    },
  );

  it.each(SIGNATURE_ALGORITHMS)("$name matches the library's sizes", (a) => {
    const { lengths } = LIBRARY_LENGTHS[a.name];
    expect(lengths.publicKey).toBe(a.publicKeyBytes);
    expect(lengths.secretKey).toBe(a.secretKeyBytes);
    expect(lengths.signature).toBe(a.signatureBytes);
    expect(lengths.seed).toBe(a.seedBytes);
  });

  it("names the variant of each SLH-DSA set", () => {
    expect(signatureAlgorithm("SLH-DSA-SHA2-128s").variant).toBe("small");
    expect(signatureAlgorithm("SLH-DSA-SHAKE-256f").variant).toBe("fast");
    expect(signatureAlgorithm("ML-DSA-65").variant).toBeUndefined();
  });

  it("finds every algorithm whose value has a given length", () => {
    expect(algorithmsWithLength("publicKey", 32).map((a) => a.name)).toEqual([
      "SLH-DSA-SHA2-128f",
      "SLH-DSA-SHA2-128s",
      "SLH-DSA-SHAKE-128f",
      "SLH-DSA-SHAKE-128s",
    ]);
    expect(algorithmsWithLength("signature", 3309).map((a) => a.name)).toEqual([
      "ML-DSA-65",
    ]);
    expect(algorithmsWithLength("secretKey", 7)).toEqual([]);
  });
});

describe("NIST ACVP ML-DSA vectors (FIPS 204)", () => {
  it("covers every ML-DSA parameter set", () => {
    expect(mlDsaVectors.sets.map((s) => s.parameterSet)).toEqual(
      ML_DSA.map((a) => a.name),
    );
    for (const s of mlDsaVectors.sets) expect(s.keyGen).toHaveLength(25);
  });

  describe.each(mlDsaVectors.sets)("$parameterSet", (set) => {
    const a = signatureAlgorithm(set.parameterSet as "ML-DSA-44");

    it("reproduces the first key pair exactly", () => {
      const pair = signatureKeyPairFromSeed(a, fromHex(set.keyGenFull.seed));
      expect(hex(pair.publicKey)).toBe(set.keyGenFull.pk.toLowerCase());
      expect(hex(pair.secretKey)).toBe(set.keyGenFull.sk.toLowerCase());
    });

    it.each(set.keyGen)("reproduces pk and sk (tcId $tcId)", (t) => {
      const pair = signatureKeyPairFromSeed(a, fromHex(t.seed));
      expect(sha256(pair.publicKey)).toBe(t.pkSha256);
      expect(sha256(pair.secretKey)).toBe(t.skSha256);
    });

    it.each(set.sigGen)(
      "signs deterministically to the official signature (tcId $tcId)",
      (t) => {
        const { signature } = signMessage(
          a,
          fromHex(t.message),
          fromHex(t.sk),
          {
            context: fromHex(t.context),
            deterministic: true,
          },
        );
        expect(signature).toHaveLength(a.signatureBytes);
        expect(sha256(signature)).toBe(t.signatureSha256);
      },
    );

    it.each(set.sigVer)("verifies: $reason (tcId $tcId)", (t) => {
      const { valid } = verifySignature(
        a,
        fromHex(t.signature),
        fromHex(t.message),
        fromHex(t.pk),
        { context: fromHex(t.context) },
      );
      expect(valid).toBe(t.testPassed);
    });
  });
});

describe("NIST ACVP SLH-DSA vectors (FIPS 205)", () => {
  const sigVer = [...slhSigVerSha2.sets, ...slhSigVerShake.sets];

  it("covers every SLH-DSA parameter set", () => {
    expect(slhDsaVectors.sets.map((s) => s.parameterSet).sort()).toEqual(
      SLH_DSA.map((a) => a.name).sort(),
    );
    expect(sigVer.map((s) => s.parameterSet).sort()).toEqual(
      SLH_DSA.map((a) => a.name).sort(),
    );
    for (const s of slhDsaVectors.sets) expect(s.keyGen).toHaveLength(10);
    // Each of the six ways a signature can be wrong, at least once.
    expect(
      new Set(
        sigVer.flatMap((s) =>
          s.sigVer.filter((t) => !t.testPassed).map((t) => t.reason),
        ),
      ).size,
    ).toBe(6);
  });

  describe.each(slhDsaVectors.sets)("$parameterSet", (set) => {
    const a = signatureAlgorithm(set.parameterSet as "SLH-DSA-SHA2-128s");

    it("reproduces every official key pair from SK.seed, SK.prf and PK.seed", () => {
      for (const t of set.keyGen) {
        const pair = signatureKeyPairFromSeed(
          a,
          fromHex(t.skSeed + t.skPrf + t.pkSeed),
        );
        expect(hex(pair.publicKey)).toBe(t.pk.toLowerCase());
        expect(hex(pair.secretKey)).toBe(t.sk.toLowerCase());
      }
    }, 60_000);

    it.each(set.sigGen)(
      "signs deterministically to the official signature (tcId $tcId)",
      (t) => {
        const { signature } = signMessage(
          a,
          fromHex(t.message),
          fromHex(t.sk),
          {
            context: fromHex(t.context),
            deterministic: true,
          },
        );
        expect(signature).toHaveLength(a.signatureBytes);
        expect(sha256(signature)).toBe(t.signatureSha256);
      },
      60_000,
    );
  });

  describe.each(sigVer)("$parameterSet", (set) => {
    const a = signatureAlgorithm(set.parameterSet as "SLH-DSA-SHA2-128s");

    it.each(set.sigVer)("verifies: $reason (tcId $tcId)", (t) => {
      const signature = fromHex(t.signature);
      const run = () =>
        verifySignature(a, signature, fromHex(t.message), fromHex(t.pk), {
          context: fromHex(t.context),
        });
      if (signature.length !== a.signatureBytes) {
        // Too small or too large: refused before verifying, with the reason.
        expect(t.testPassed).toBe(false);
        expect(errorCode(run)).toBe("signature-length");
      } else {
        expect(run().valid).toBe(t.testPassed);
      }
    });
  });
});

describe.each(FAST)("generateSignatureKeyPair($name)", (a) => {
  it("makes a pair that signs and verifies, different every time", () => {
    const first = generateSignatureKeyPair(a);
    const second = generateSignatureKeyPair(a);
    expect(first.keyPair.publicKey).toHaveLength(a.publicKeyBytes);
    expect(first.keyPair.secretKey).toHaveLength(a.secretKeyBytes);
    expect(first.durationMs).toBeGreaterThanOrEqual(0);
    expect(hex(first.keyPair.publicKey)).not.toBe(
      hex(second.keyPair.publicKey),
    );
    const message = new TextEncoder().encode("hello");
    const { signature } = signMessage(a, message, first.keyPair.secretKey);
    expect(
      verifySignature(a, signature, message, first.keyPair.publicKey).valid,
    ).toBe(true);
    expect(
      verifySignature(a, signature, message, second.keyPair.publicKey).valid,
    ).toBe(false);
  });
});

describe("generateSignatureKeyPair", () => {
  it("draws the seed from crypto.getRandomValues and zeroes it", () => {
    const seeds: Uint8Array[] = [];
    const real = crypto.getRandomValues.bind(crypto);
    vi.spyOn(crypto, "getRandomValues").mockImplementation((array) => {
      const filled = real(array as Uint8Array);
      seeds.push(filled);
      return filled;
    });
    generateSignatureKeyPair(signatureAlgorithm("ML-DSA-65"));
    expect(seeds).toHaveLength(1);
    expect(seeds[0]).toHaveLength(32);
    expect(seeds[0].every((byte) => byte === 0)).toBe(true);
  });

  it("refuses to run without a secure random source", () => {
    vi.stubGlobal("crypto", undefined);
    expect(
      errorCode(() =>
        generateSignatureKeyPair(signatureAlgorithm("ML-DSA-44")),
      ),
    ).toBe("random-unavailable");
  });

  it("refuses a seed of the wrong size", () => {
    expect(
      errorCode(() =>
        signatureKeyPairFromSeed(
          signatureAlgorithm("SLH-DSA-SHA2-128f"),
          new Uint8Array(47),
        ),
      ),
    ).toBe("seed-length");
  });

  it("zeroes a private key when asked", () => {
    const { keyPair } = generateSignatureKeyPair(
      signatureAlgorithm("ML-DSA-44"),
    );
    const publicKey = keyPair.publicKey.slice();
    wipeSignatureKeyPair(keyPair);
    expect(keyPair.secretKey.every((byte) => byte === 0)).toBe(true);
    expect(keyPair.publicKey).toEqual(publicKey);
  });
});

describe("signMessage and verifySignature", () => {
  const a = signatureAlgorithm("ML-DSA-44");
  const pair = signatureKeyPairFromSeed(a, new Uint8Array(32).fill(3));
  const message = new TextEncoder().encode("sign me");

  it("signs the same way twice when deterministic, and differently when hedged", () => {
    const one = signMessage(a, message, pair.secretKey, {
      deterministic: true,
    });
    const two = signMessage(a, message, pair.secretKey, {
      deterministic: true,
    });
    expect(hex(one.signature)).toBe(hex(two.signature));
    const hedged = signMessage(a, message, pair.secretKey);
    const again = signMessage(a, message, pair.secretKey);
    expect(hex(hedged.signature)).not.toBe(hex(again.signature));
    expect(
      verifySignature(a, hedged.signature, message, pair.publicKey).valid,
    ).toBe(true);
  });

  it("binds the context: another context does not verify", () => {
    const context = new TextEncoder().encode("app-v1");
    const { signature } = signMessage(a, message, pair.secretKey, { context });
    expect(
      verifySignature(a, signature, message, pair.publicKey, { context }).valid,
    ).toBe(true);
    expect(verifySignature(a, signature, message, pair.publicKey).valid).toBe(
      false,
    );
  });

  it("refuses a context over 255 bytes", () => {
    const context = new Uint8Array(MAX_CONTEXT_BYTES + 1);
    expect(
      errorCode(() => signMessage(a, message, pair.secretKey, { context })),
    ).toBe("context-length");
    expect(
      errorCode(() =>
        verifySignature(a, new Uint8Array(2420), message, pair.publicKey, {
          context,
        }),
      ),
    ).toBe("context-length");
    expect(
      errorCode(() =>
        signMessage(a, message, pair.secretKey, {
          context: new Uint8Array(MAX_CONTEXT_BYTES),
        }),
      ),
    ).toBeUndefined();
  });

  it("refuses keys and signatures of the wrong size", () => {
    expect(errorCode(() => signMessage(a, message, new Uint8Array(10)))).toBe(
      "secret-key-length",
    );
    expect(
      errorCode(() =>
        verifySignature(a, new Uint8Array(2420), message, new Uint8Array(10)),
      ),
    ).toBe("public-key-length");
    expect(
      errorCode(() =>
        verifySignature(a, new Uint8Array(10), message, pair.publicKey),
      ),
    ).toBe("signature-length");
  });

  it("rejects a changed message or a changed signature", () => {
    const { signature } = signMessage(a, message, pair.secretKey);
    const changed = signature.slice();
    changed[100] ^= 1;
    expect(verifySignature(a, changed, message, pair.publicKey).valid).toBe(
      false,
    );
    expect(
      verifySignature(
        a,
        signature,
        new TextEncoder().encode("sign me!"),
        pair.publicKey,
      ).valid,
    ).toBe(false);
  });

  it("leaves the caller's key and message unchanged", () => {
    const key = pair.secretKey.slice();
    const msg = message.slice();
    signMessage(a, msg, key);
    expect(key).toEqual(pair.secretKey);
    expect(msg).toEqual(message);
  });
});

describe("decodeSignatureInput", () => {
  const a = signatureAlgorithm("SLH-DSA-SHA2-128f");
  const pair = signatureKeyPairFromSeed(a, new Uint8Array(48).fill(1));

  it.each(["hex", "base64"] as const)("takes a key as %s", (encoding) => {
    const text =
      encoding === "hex"
        ? hex(pair.publicKey)
        : Buffer.from(pair.publicKey).toString("base64");
    const decoded = decodeSignatureInput(a, "publicKey", text);
    expect(decoded.encoding).toBe(encoding);
    expect(decoded.bytes).toEqual(pair.publicKey);
  });

  it("says how long a wrong-size value is", () => {
    expect(() =>
      decodeSignatureInput(a, "secretKey", hex(pair.publicKey)),
    ).toThrow(
      "An SLH-DSA-SHA2-128f private key is 64 bytes; this is 32 bytes as hex.",
    );
  });

  it("refuses text that is neither hex nor Base64, or too long", () => {
    expect(
      errorCode(() => decodeSignatureInput(a, "signature", "not a value!")),
    ).toBe("encoding");
    expect(
      errorCode(() =>
        decodeSignatureInput(
          a,
          "signature",
          "0".repeat(MAX_SIGNATURE_INPUT_CHARS + 1),
        ),
      ),
    ).toBe("encoding");
  });

  it("takes the largest signature, SLH-DSA-256f, as hex", () => {
    const largest = signatureAlgorithm("SLH-DSA-SHAKE-256f");
    const text = "ab".repeat(largest.signatureBytes);
    expect(text.length).toBeLessThanOrEqual(MAX_SIGNATURE_INPUT_CHARS);
    expect(decodeSignatureInput(largest, "signature", text).bytes).toHaveLength(
      largest.signatureBytes,
    );
  });
});

describe("a key pair that fails its size check", () => {
  it.each(["ML-DSA-65", "SLH-DSA-SHAKE-128f"] as const)(
    "is zeroed before the error (%s)",
    async (name) => {
      // The library's exports are frozen, so load this module against copies
      // whose key generation returns a private key one byte short.
      const made: Uint8Array[] = [];
      const shorten = <T extends { keygen: (seed?: Uint8Array) => unknown }>(
        impl: T,
      ): T => ({
        ...impl,
        keygen: (seed?: Uint8Array) => {
          const pair = impl.keygen(seed) as {
            publicKey: Uint8Array;
            secretKey: Uint8Array;
          };
          const secretKey = pair.secretKey.subarray(
            0,
            pair.secretKey.length - 1,
          );
          made.push(secretKey);
          return { publicKey: pair.publicKey, secretKey };
        },
      });
      vi.resetModules();
      vi.doMock("@noble/post-quantum/ml-dsa.js", async (importOriginal) => {
        const original =
          await importOriginal<
            typeof import("@noble/post-quantum/ml-dsa.js")
          >();
        return {
          ...original,
          ml_dsa44: shorten(original.ml_dsa44),
          ml_dsa65: shorten(original.ml_dsa65),
          ml_dsa87: shorten(original.ml_dsa87),
        };
      });
      vi.doMock("@noble/post-quantum/slh-dsa.js", async (importOriginal) => {
        const original =
          await importOriginal<
            typeof import("@noble/post-quantum/slh-dsa.js")
          >();
        return {
          ...original,
          slh_dsa_shake_128f: shorten(original.slh_dsa_shake_128f),
        };
      });
      try {
        const mod = await import("./pq-signature");
        const algorithm: SignatureAlgorithm = mod.signatureAlgorithm(name);
        const code = (run: () => unknown) => {
          try {
            run();
          } catch (e) {
            if (e instanceof mod.SignatureError) return e.code;
            throw e;
          }
          return undefined;
        };
        expect(code(() => mod.generateSignatureKeyPair(algorithm))).toBe(
          "secret-key-length",
        );
      } finally {
        vi.doUnmock("@noble/post-quantum/ml-dsa.js");
        vi.doUnmock("@noble/post-quantum/slh-dsa.js");
        vi.resetModules();
      }
      expect(made).toHaveLength(1);
      expect(made[0].every((byte) => byte === 0)).toBe(true);
    },
  );
});

describe("encodeSignatureContext", () => {
  it("is the UTF-8 bytes of the text, and empty text is no context", () => {
    expect(encodeSignatureContext("")).toHaveLength(0);
    expect(Array.from(encodeSignatureContext("é1"))).toEqual([
      0xc3, 0xa9, 0x31,
    ]);
  });

  it("counts bytes, not characters, against the 255-byte limit", () => {
    expect(encodeSignatureContext("a".repeat(255))).toHaveLength(255);
    expect(errorCode(() => encodeSignatureContext("a".repeat(256)))).toBe(
      "context-length",
    );
    // 128 two-byte characters are 256 bytes.
    expect(errorCode(() => encodeSignatureContext("é".repeat(128)))).toBe(
      "context-length",
    );
  });

  it("signs with a typed context that verifies only with the same text", () => {
    const a = signatureAlgorithm("ML-DSA-44");
    const pair = signatureKeyPairFromSeed(a, new Uint8Array(32).fill(5));
    const message = new TextEncoder().encode("m");
    const { signature } = signMessage(a, message, pair.secretKey, {
      context: encodeSignatureContext("invoice-v2"),
    });
    expect(
      verifySignature(a, signature, message, pair.publicKey, {
        context: encodeSignatureContext("invoice-v2"),
      }).valid,
    ).toBe(true);
    expect(
      verifySignature(a, signature, message, pair.publicKey, {
        context: encodeSignatureContext("invoice-v3"),
      }).valid,
    ).toBe(false);
  });
});

describe("verifySignatureVariant: NIST ACVP pre-hash and internal cases", () => {
  it.each(interfaceVectors.cases)(
    "$parameterSet $label ($hashAlg): $reason (tcId $tcId)",
    (t) => {
      const a = signatureAlgorithm(t.parameterSet as "ML-DSA-44");
      const run = () =>
        verifySignatureVariant(
          a,
          {
            signatureInterface: t.signatureInterface as "external" | "internal",
            preHash: (t.preHash ?? "none") as "pure" | "preHash" | "none",
            hashAlg: t.hashAlg ?? undefined,
            externalMu: t.externalMu,
          },
          fromHex(t.signature),
          fromHex(("mu" in t ? t.mu : t.message) as string),
          fromHex(t.pk),
          fromHex(t.context),
        );
      // A pre-hash weaker than the parameter set (SHA3-224 with ML-DSA-44)
      // is valid under FIPS 204, but the library will not verify it: the
      // validator reports it as not checked, never as passed or failed.
      if (["SHA2-224", "SHA2-512/224", "SHA3-224"].includes(t.hashAlg ?? "")) {
        expect(errorCode(run)).toBe("unsupported");
        return;
      }
      expect(run()).toBe(t.testPassed);
    },
  );

  it("verifies pure external signatures like verifySignature", () => {
    const a = signatureAlgorithm("ML-DSA-44");
    const pair = signatureKeyPairFromSeed(a, new Uint8Array(32).fill(8));
    const message = new TextEncoder().encode("pure");
    const { signature } = signMessage(a, message, pair.secretKey);
    const variant = {
      signatureInterface: "external" as const,
      preHash: "pure" as const,
    };
    expect(
      verifySignatureVariant(a, variant, signature, message, pair.publicKey),
    ).toBe(true);
    // A wrong-size signature is simply not valid here.
    expect(
      verifySignatureVariant(
        a,
        variant,
        signature.subarray(1),
        message,
        pair.publicKey,
      ),
    ).toBe(false);
  });

  it("refuses an unknown pre-hash function", () => {
    const a = signatureAlgorithm("ML-DSA-44");
    expect(
      errorCode(() =>
        verifySignatureVariant(
          a,
          {
            signatureInterface: "external",
            preHash: "preHash",
            hashAlg: "MD5",
          },
          new Uint8Array(a.signatureBytes),
          new Uint8Array(1),
          new Uint8Array(a.publicKeyBytes),
        ),
      ),
    ).toBe("encoding");
  });
});

describe("decodeSignatureInput: the wrong size, as data", () => {
  const mlDsa44 = signatureAlgorithm("ML-DSA-44");
  const mlDsa65 = signatureAlgorithm("ML-DSA-65");

  it("carries the decoded length on the error, not only in its message", () => {
    const text = "ab".repeat(mlDsa65.publicKeyBytes);
    try {
      decodeSignatureInput(mlDsa44, "publicKey", text);
      expect.unreachable();
    } catch (e) {
      expect(e).toBeInstanceOf(SignatureError);
      expect((e as SignatureError).found).toBe(mlDsa65.publicKeyBytes);
    }
  });

  it("has no length when the text is neither hex nor Base64", () => {
    try {
      decodeSignatureInput(mlDsa44, "publicKey", "!!!");
      expect.unreachable();
    } catch (e) {
      expect((e as SignatureError).found).toBeUndefined();
    }
  });

  it("names the algorithm whose size it is", () => {
    const hint = misplacedSignatureInput(
      mlDsa44,
      "publicKey",
      mlDsa65.publicKeyBytes,
    );
    expect(hint.privateKeyHere).toBe(false);
    expect(hint.others.map((a) => a.name)).toEqual(["ML-DSA-65"]);
  });

  it("spots a private key pasted where a public key goes", () => {
    const hint = misplacedSignatureInput(
      mlDsa44,
      "publicKey",
      mlDsa44.secretKeyBytes,
    );
    expect(hint.privateKeyHere).toBe(true);
  });

  it("says nothing for a size no algorithm uses", () => {
    expect(misplacedSignatureInput(mlDsa44, "publicKey", 7)).toEqual({
      privateKeyHere: false,
      others: [],
    });
  });
});
