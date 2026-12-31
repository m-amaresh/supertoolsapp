import {
  constants,
  createHmac,
  generateKeyPairSync,
  sign as nodeSign,
  verify as nodeVerify,
} from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  decodeHmacSecret,
  JWS_ALGORITHMS,
  type JwsAlgorithm,
  signJwt,
  tokenAlgorithm,
  usesSecret,
  verifyJwt,
} from "./jwt-sign";

const SECRET =
  "a-test-secret-that-is-at-least-64-bytes-long-for-every-hs-alg!!";
const PAYLOAD = '{"sub":"123","name":"Ada"}';

type KeyPair = { privatePem: string; publicPem: string };

function rsaPair(bits = 2048): KeyPair {
  const { privateKey, publicKey } = generateKeyPairSync("rsa", {
    modulusLength: bits,
  });
  return {
    privatePem: privateKey.export({ type: "pkcs8", format: "pem" }).toString(),
    publicPem: publicKey.export({ type: "spki", format: "pem" }).toString(),
  };
}

function ecPair(namedCurve: string): KeyPair {
  const { privateKey, publicKey } = generateKeyPairSync("ec", { namedCurve });
  return {
    privatePem: privateKey.export({ type: "pkcs8", format: "pem" }).toString(),
    publicPem: publicKey.export({ type: "spki", format: "pem" }).toString(),
  };
}

function edPair(): KeyPair {
  const { privateKey, publicKey } = generateKeyPairSync("ed25519");
  return {
    privatePem: privateKey.export({ type: "pkcs8", format: "pem" }).toString(),
    publicPem: publicKey.export({ type: "spki", format: "pem" }).toString(),
  };
}

const RSA = rsaPair();
const KEYS: Record<JwsAlgorithm, KeyPair> = {
  HS256: { privatePem: SECRET, publicPem: SECRET },
  HS384: { privatePem: SECRET, publicPem: SECRET },
  HS512: { privatePem: SECRET, publicPem: SECRET },
  RS256: RSA,
  RS384: RSA,
  RS512: RSA,
  PS256: RSA,
  PS384: RSA,
  PS512: RSA,
  ES256: ecPair("prime256v1"),
  ES384: ecPair("secp384r1"),
  ES512: ecPair("secp521r1"),
  EdDSA: edPair(),
};

const NODE_HASH: Record<JwsAlgorithm, string | null> = {
  HS256: "sha256",
  HS384: "sha384",
  HS512: "sha512",
  RS256: "sha256",
  RS384: "sha384",
  RS512: "sha512",
  PS256: "sha256",
  PS384: "sha384",
  PS512: "sha512",
  ES256: "sha256",
  ES384: "sha384",
  ES512: "sha512",
  EdDSA: null,
};

function nodeOptions(alg: JwsAlgorithm, key: string) {
  if (alg.startsWith("PS")) {
    return {
      key,
      padding: constants.RSA_PKCS1_PSS_PADDING,
      saltLength: Number(alg.slice(2)) / 8,
    };
  }
  if (alg.startsWith("ES")) {
    return { key, dsaEncoding: "ieee-p1363" as const };
  }
  return { key };
}

/** Sign a JWS with node:crypto: an implementation independent of ours. */
function nodeSignToken(alg: JwsAlgorithm, payload: string): string {
  const b64 = (s: string) => Buffer.from(s).toString("base64url");
  const input = `${b64(JSON.stringify({ alg, typ: "JWT" }))}.${b64(payload)}`;
  const key = KEYS[alg].privatePem;
  const signature = usesSecret(alg)
    ? createHmac(NODE_HASH[alg] as string, key)
        .update(input)
        .digest()
    : nodeSign(NODE_HASH[alg], Buffer.from(input), nodeOptions(alg, key));
  return `${input}.${signature.toString("base64url")}`;
}

function nodeVerifyToken(alg: JwsAlgorithm, token: string): boolean {
  const [h, p, s] = token.split(".");
  const input = `${h}.${p}`;
  const signature = Buffer.from(s, "base64url");
  if (usesSecret(alg)) {
    const expected = createHmac(NODE_HASH[alg] as string, SECRET)
      .update(input)
      .digest();
    return expected.equals(signature);
  }
  return nodeVerify(
    NODE_HASH[alg],
    Buffer.from(input),
    nodeOptions(alg, KEYS[alg].publicPem),
    signature,
  );
}

function tamper(token: string): string {
  const [h, , s] = token.split(".");
  const forged = Buffer.from('{"sub":"999","name":"Ada"}').toString(
    "base64url",
  );
  return `${h}.${forged}.${s}`;
}

describe("jwt-sign interoperability", () => {
  it.each(JWS_ALGORITHMS)(
    "%s: tokens we sign verify with node:crypto",
    async (alg) => {
      const { token } = await signJwt({
        alg,
        header: '{"typ":"JWT"}',
        payload: PAYLOAD,
        key: KEYS[alg].privatePem,
      });
      expect(nodeVerifyToken(alg, token)).toBe(true);
    },
  );

  it.each(JWS_ALGORITHMS)(
    "%s: tokens node:crypto signs verify here, and tampering is caught",
    async (alg) => {
      const token = nodeSignToken(alg, PAYLOAD);
      const result = await verifyJwt({ token, key: KEYS[alg].publicPem });
      expect(result.valid).toBe(true);
      expect(result.alg).toBe(alg);

      const forged = await verifyJwt({
        token: tamper(token),
        key: KEYS[alg].publicPem,
      });
      expect(forged.valid).toBe(false);
    },
  );

  it("verifies the RFC 7515 Appendix A.1 HS256 example", async () => {
    const token =
      "eyJ0eXAiOiJKV1QiLA0KICJhbGciOiJIUzI1NiJ9" +
      ".eyJpc3MiOiJqb2UiLA0KICJleHAiOjEzMDA4MTkzODAsDQogImh0dHA6Ly9leGFtcGxlLmNvbS9pc19yb290Ijp0cnVlfQ" +
      ".dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk";
    const k =
      "AyM1SysPpbyDfgZld3umj1qzKObwVMkoqQ-EstJQLr_T-1qS0gZH75aKtMN3Yj0iPS4hcgUuTwjAzZr1Z9CAow";

    const asJwk = await verifyJwt({
      token,
      key: JSON.stringify({ kty: "oct", k }),
    });
    expect(asJwk.valid).toBe(true);
    expect(asJwk.isExpired).toBe(true);

    const asSecret = await verifyJwt({
      token,
      key: k,
      secretEncoding: "base64url",
    });
    expect(asSecret.valid).toBe(true);
  });
});

describe("jwt-sign keys", () => {
  it.each([undefined, "shared"])(
    "selects compatible mixed JWKS keys with kid %s",
    async (kid) => {
      const rsa = generateKeyPairSync("rsa", { modulusLength: 2048 });
      const ec = generateKeyPairSync("ec", { namedCurve: "prime256v1" });
      const wrongCurve = generateKeyPairSync("ec", { namedCurve: "secp384r1" });
      const privateKey = ec.privateKey.export({ format: "jwk" });
      const publicKey = ec.publicKey.export({ format: "jwk" });
      const keys = [
        { ...rsa.publicKey.export({ format: "jwk" }), kid: "shared" },
        { ...wrongCurve.publicKey.export({ format: "jwk" }), kid: "shared" },
        { ...publicKey, kid: "shared", use: "enc" },
        { ...publicKey, kid: "shared", alg: "ES384" },
        { ...publicKey, kid: "other" },
        { ...publicKey, kid: "shared" },
      ];
      // Without a kid there are two compatible keys until the unrelated ID is removed.
      if (kid === undefined) keys.splice(4, 1);
      const { token } = await signJwt({
        alg: "ES256",
        header: JSON.stringify({ kid }),
        payload: PAYLOAD,
        key: JSON.stringify(privateKey),
      });
      expect(
        (await verifyJwt({ token, key: JSON.stringify({ keys }) })).valid,
      ).toBe(true);
      expect(
        (
          await verifyJwt({
            token,
            key: JSON.stringify({ keys: [...keys].reverse() }),
          })
        ).valid,
      ).toBe(true);
      const signed = await signJwt({
        alg: "ES256",
        header: JSON.stringify({ kid }),
        payload: PAYLOAD,
        key: JSON.stringify({
          keys: [...keys, { ...privateKey, kid: "shared" }],
        }),
      });
      expect(
        (
          await verifyJwt({
            token: signed.token,
            key: JSON.stringify(publicKey),
          })
        ).valid,
      ).toBe(true);
    },
  );

  it("rejects genuinely ambiguous or incompatible JWKS candidates", async () => {
    const pair = generateKeyPairSync("ec", { namedCurve: "prime256v1" });
    const key = pair.publicKey.export({ format: "jwk" });
    const { token } = await signJwt({
      alg: "ES256",
      header: '{"kid":"same"}',
      payload: PAYLOAD,
      key: JSON.stringify(pair.privateKey.export({ format: "jwk" })),
    });
    await expect(
      verifyJwt({
        token,
        key: JSON.stringify({
          keys: [
            { ...key, kid: "same" },
            { ...key, kid: "same" },
          ],
        }),
      }),
    ).rejects.toThrow(/2 keys/);
    await expect(
      verifyJwt({
        token,
        key: JSON.stringify({ keys: [{ ...key, kid: "other" }] }),
      }),
    ).rejects.toThrow(/0 keys/);
  });

  it("verifies with a private key by deriving its public half", async () => {
    for (const alg of ["RS256", "PS256", "ES256", "EdDSA"] as const) {
      const token = nodeSignToken(alg, PAYLOAD);
      const result = await verifyJwt({ token, key: KEYS[alg].privatePem });
      expect(result.valid, alg).toBe(true);
    }
  });

  it("accepts JWKs and picks from a JWK Set by kid", async () => {
    const subtle = globalThis.crypto.subtle;
    const pair = (await subtle.generateKey(
      { name: "ECDSA", namedCurve: "P-256" },
      true,
      ["sign", "verify"],
    )) as CryptoKeyPair;
    const priv = await subtle.exportKey("jwk", pair.privateKey);
    const pub = await subtle.exportKey("jwk", pair.publicKey);

    const { token } = await signJwt({
      alg: "ES256",
      header: '{"kid":"b"}',
      payload: PAYLOAD,
      key: JSON.stringify(priv),
    });

    const other = ecPair("prime256v1");
    const otherJwk = await subtle.exportKey(
      "jwk",
      await subtle.importKey(
        "spki",
        Buffer.from(
          other.publicPem.replace(/-----[^-]+-----|\s/g, ""),
          "base64",
        ),
        { name: "ECDSA", namedCurve: "P-256" },
        true,
        ["verify"],
      ),
    );
    const jwks = JSON.stringify({
      keys: [
        { ...otherJwk, kid: "a" },
        { ...pub, kid: "b" },
      ],
    });
    expect((await verifyJwt({ token, key: jwks })).valid).toBe(true);

    const unnamed = await signJwt({
      alg: "ES256",
      header: "",
      payload: PAYLOAD,
      key: JSON.stringify(priv),
    });
    await expect(
      verifyJwt({ token: unnamed.token, key: jwks }),
    ).rejects.toThrow(/no kid/);
  });

  it("takes a browser's Ed25519 JWK, whose alg is Ed25519", async () => {
    const { privateKey, publicKey } = generateKeyPairSync("ed25519");
    const named = (key: typeof publicKey) => ({
      ...key.export({ format: "jwk" }),
      alg: "Ed25519",
    });
    const { token } = await signJwt({
      alg: "EdDSA",
      header: "",
      payload: PAYLOAD,
      key: JSON.stringify(named(privateKey)),
    });
    const jwk = named(publicKey);
    for (const key of [jwk, { keys: [jwk] }]) {
      const result = await verifyJwt({ token, key: JSON.stringify(key) });
      expect(result.valid).toBe(true);
    }
    // The name fits no other algorithm.
    await expect(
      signJwt({
        alg: "ES256",
        header: "",
        payload: PAYLOAD,
        key: JSON.stringify(named(privateKey)),
      }),
    ).rejects.toThrow(/for Ed25519/);
  });

  it("lets key_ops settle which key of a set to use, and nothing more", async () => {
    const { privateKey, publicKey } = generateKeyPairSync("ec", {
      namedCurve: "P-256",
    });
    const signing = {
      ...privateKey.export({ format: "jwk" }),
      key_ops: ["sign"],
    };
    const verifying = {
      ...publicKey.export({ format: "jwk" }),
      key_ops: ["verify"],
    };
    const { token } = await signJwt({
      alg: "ES256",
      header: "",
      payload: PAYLOAD,
      key: JSON.stringify({ keys: [verifying, signing] }),
    });
    const verify = async (key: unknown) =>
      (await verifyJwt({ token, key: JSON.stringify(key) })).valid;
    expect(await verify({ keys: [signing, verifying] })).toBe(true);
    // The only candidate is used, whatever its key_ops say.
    expect(await verify(signing)).toBe(true);
    expect(await verify({ keys: [signing] })).toBe(true);
    // Two that may both verify are still ambiguous.
    await expect(verify({ keys: [verifying, verifying] })).rejects.toThrow(
      /2 keys/,
    );
  });

  it("names the member of a JWK that carries = padding", async () => {
    const { publicKey, privateKey } = generateKeyPairSync("ed25519");
    const jwk = privateKey.export({ format: "jwk" });
    const { token } = await signJwt({
      alg: "EdDSA",
      header: "",
      payload: PAYLOAD,
      key: JSON.stringify(jwk),
    });
    const padded = { ...publicKey.export({ format: "jwk" }), x: `${jwk.x}=` };
    await expect(
      verifyJwt({ token, key: JSON.stringify(padded) }),
    ).rejects.toThrow(/"x" ends with = padding/);
    // An Ed25519 key has no y, so one that is there is ignored.
    const extra = { ...publicKey.export({ format: "jwk" }), y: "YXNk=" };
    expect((await verifyJwt({ token, key: JSON.stringify(extra) })).valid).toBe(
      true,
    );
    // Verifying never reads d, so its padding does not matter there.
    const secret = JSON.stringify({ ...jwk, d: `${jwk.d}=` });
    expect((await verifyJwt({ token, key: secret })).valid).toBe(true);
    await expect(
      signJwt({ alg: "EdDSA", header: "", payload: PAYLOAD, key: secret }),
    ).rejects.toThrow(/"d" ends with = padding/);
  });

  it("rejects a JWK whose alg or curve does not match", async () => {
    const token = nodeSignToken("ES256", PAYLOAD);
    await expect(
      verifyJwt({
        token,
        key: JSON.stringify({ kty: "EC", crv: "P-384", x: "a", y: "b" }),
      }),
    ).rejects.toThrow(/P-256/);
    await expect(
      verifyJwt({
        token,
        key: JSON.stringify({ kty: "EC", crv: "P-256", alg: "ES384" }),
      }),
    ).rejects.toThrow(/for ES384/);
  });

  it("explains a key of the wrong type", async () => {
    const token = nodeSignToken("ES256", PAYLOAD);
    await expect(
      verifyJwt({ token, key: KEYS.RS256.publicPem }),
    ).rejects.toThrow(/ES256 needs an EC key on curve P-256/);
  });

  it("names the conversion for PKCS#1, SEC1 and certificate PEMs", async () => {
    const token = nodeSignToken("RS256", PAYLOAD);
    const pem = (label: string) =>
      `-----BEGIN ${label}-----\nAAAA\n-----END ${label}-----`;
    await expect(
      verifyJwt({ token, key: pem("RSA PUBLIC KEY") }),
    ).rejects.toThrow(/openssl rsa -RSAPublicKey_in/);
    await expect(verifyJwt({ token, key: pem("CERTIFICATE") })).rejects.toThrow(
      /openssl x509 -pubkey/,
    );
    await expect(
      signJwt({
        alg: "ES256",
        header: "",
        payload: PAYLOAD,
        key: pem("EC PRIVATE KEY"),
      }),
    ).rejects.toThrow(/SEC1/);
  });

  it("refuses to sign with a public key", async () => {
    await expect(
      signJwt({
        alg: "RS256",
        header: "",
        payload: PAYLOAD,
        key: RSA.publicPem,
      }),
    ).rejects.toThrow(/needs a private key/);
  });

  it("warns about RSA keys below 2048 bits", async () => {
    const small = rsaPair(1024);
    const { warnings } = await signJwt({
      alg: "RS256",
      header: "",
      payload: PAYLOAD,
      key: small.privatePem,
    });
    expect(warnings.join(" ")).toMatch(/1024 bits/);
  });
});

describe("jwt-sign secrets", () => {
  it("decodes each secret encoding to the same bytes", () => {
    const expected = new TextEncoder().encode("hi?>");
    expect(decodeHmacSecret("hi?>", "utf8")).toEqual(expected);
    expect(decodeHmacSecret("6869 3f3e", "hex")).toEqual(expected);
    expect(decodeHmacSecret("aGk/Pg==", "base64")).toEqual(expected);
    expect(decodeHmacSecret("aGk_Pg", "base64url")).toEqual(expected);
    expect(() => decodeHmacSecret("zz", "hex")).toThrow(/not valid hex/);
  });

  it("keeps whitespace in a UTF-8 secret and says so", async () => {
    const { token, warnings } = await signJwt({
      alg: "HS256",
      header: "",
      payload: PAYLOAD,
      key: `${SECRET}\n`,
    });
    expect(warnings.join(" ")).toMatch(/whitespace/);
    expect((await verifyJwt({ token, key: SECRET })).valid).toBe(false);
    expect((await verifyJwt({ token, key: `${SECRET}\n` })).valid).toBe(true);
  });

  it("warns about short secrets and PEM-as-secret", async () => {
    const short = await signJwt({
      alg: "HS512",
      header: "",
      payload: PAYLOAD,
      key: "short",
    });
    expect(short.warnings.join(" ")).toMatch(
      /at least 64 bytes; this one is 5/,
    );

    const confused = await signJwt({
      alg: "HS256",
      header: "",
      payload: PAYLOAD,
      key: RSA.publicPem,
    });
    expect(confused.warnings.join(" ")).toMatch(/algorithm-confusion/);
  });
});

describe("jwt-sign token handling", () => {
  it("puts alg first and overrides any alg in the header text", async () => {
    const { token } = await signJwt({
      alg: "HS256",
      header: '{"typ":"JWT","alg":"none","kid":"k1"}',
      payload: PAYLOAD,
      key: SECRET,
    });
    const header = JSON.parse(
      Buffer.from(token.split(".")[0], "base64url").toString(),
    );
    expect(Object.keys(header)).toEqual(["alg", "typ", "kid"]);
    expect(header.alg).toBe("HS256");
    expect(tokenAlgorithm(token)).toBe("HS256");
  });

  it("signs numeric claims exactly as typed", async () => {
    const payload =
      '{"id":9007199254740993,"sub":12345678901234567890,"amt":1.10,"x":1e2,"n":1e400}';
    const { token } = await signJwt({
      alg: "HS256",
      header: '{"typ":"JWT","v":10000000000000000001}',
      payload,
      key: SECRET,
    });
    const [h, p] = token.split(".");
    expect(Buffer.from(p, "base64url").toString()).toBe(payload);
    expect(Buffer.from(h, "base64url").toString()).toBe(
      '{"alg":"HS256","typ":"JWT","v":10000000000000000001}',
    );
    expect(nodeVerifyToken("HS256", token)).toBe(true);
  });

  it("requires JSON objects for header and payload", async () => {
    const base = { alg: "HS256" as const, key: SECRET };
    await expect(
      signJwt({ ...base, header: "", payload: "[1]" }),
    ).rejects.toThrow(/Payload must be a JSON object/);
    await expect(
      signJwt({ ...base, header: "{", payload: PAYLOAD }),
    ).rejects.toThrow(/Header is not valid JSON/);
    await expect(
      signJwt({ ...base, header: "", payload: " " }),
    ).rejects.toThrow(/Payload is required/);
  });

  it("strips a Bearer prefix", async () => {
    const token = nodeSignToken("HS256", PAYLOAD);
    const result = await verifyJwt({ token: `Bearer ${token}`, key: SECRET });
    expect(result.valid).toBe(true);
  });

  it("rejects alg none, unknown algorithms, crit and JWE", async () => {
    const b64 = (v: unknown) =>
      Buffer.from(JSON.stringify(v)).toString("base64url");
    const body = b64({ sub: "1" });

    await expect(
      verifyJwt({ token: `${b64({ alg: "none" })}.${body}.`, key: SECRET }),
    ).rejects.toThrow(/unsecured/);
    await expect(
      verifyJwt({ token: `${b64({ alg: "HS999" })}.${body}.AA`, key: SECRET }),
    ).rejects.toThrow(/Unsupported algorithm "HS999"/);
    await expect(
      verifyJwt({
        token: `${b64({ alg: "HS256", crit: ["exp"], exp: 1 })}.${body}.AA`,
        key: SECRET,
      }),
    ).rejects.toThrow(/crit/);
    await expect(
      verifyJwt({ token: "a.b.c.d.e", key: SECRET }),
    ).rejects.toThrow(/JWE/);
    await expect(
      verifyJwt({ token: `${b64({ alg: "HS256" })}.${body}.`, key: SECRET }),
    ).rejects.toThrow(/no signature/);
  });

  it("reports a DER-length ECDSA signature instead of a bare failure", async () => {
    const token = nodeSignToken("ES256", PAYLOAD);
    const [h, p] = token.split(".");
    const der = nodeSign("sha256", Buffer.from(`${h}.${p}`), {
      key: KEYS.ES256.privatePem,
    }).toString("base64url");
    const result = await verifyJwt({
      token: `${h}.${p}.${der}`,
      key: KEYS.ES256.publicPem,
    });
    expect(result.valid).toBe(false);
    expect(result.reason).toMatch(/64 bytes.*not DER/);
  });

  it("reports exp and nbf against the supplied clock", async () => {
    const { token } = await signJwt({
      alg: "HS256",
      header: "",
      payload: '{"exp":2000,"nbf":1000}',
      key: SECRET,
    });
    const at = (seconds: number) =>
      verifyJwt({ token, key: SECRET, now: seconds * 1000 });

    expect(await at(999)).toMatchObject({
      isNotYetValid: true,
      isExpired: false,
    });
    expect(await at(1000)).toMatchObject({
      isNotYetValid: false,
      isExpired: false,
    });
    // RFC 7519 §4.1.4: the token must be rejected *on or after* exp.
    expect(await at(2000)).toMatchObject({ isExpired: true });
  });
});

describe("review findings", () => {
  // 7. RFC 7797: JWTs cannot use the unencoded payload option.
  it("refuses to sign with crit or b64 headers", async () => {
    const base = { alg: "HS256" as const, payload: PAYLOAD, key: SECRET };
    await expect(
      signJwt({ ...base, header: '{"b64":false,"crit":["b64"]}' }),
    ).rejects.toThrow(/crit/);
    await expect(signJwt({ ...base, header: '{"b64":false}' })).rejects.toThrow(
      /b64/,
    );
  });

  it("refuses to verify a token whose header says b64:false", async () => {
    const b64 = (v: unknown) =>
      Buffer.from(JSON.stringify(v)).toString("base64url");
    const input = `${b64({ alg: "HS256", b64: false })}.${b64({ sub: "1" })}`;
    const sig = createHmac("sha256", SECRET).update(input).digest("base64url");
    await expect(
      verifyJwt({ token: `${input}.${sig}`, key: SECRET }),
    ).rejects.toThrow(/b64/);
  });

  // 8. HMAC JWKs get the same key-length warning as raw secrets.
  it("warns about a short HMAC JWK", async () => {
    const { warnings } = await signJwt({
      alg: "HS256",
      header: "",
      payload: PAYLOAD,
      key: '{"kty":"oct","k":"YQ"}',
    });
    expect(warnings.join(" ")).toMatch(/at least 32 bytes; this one is 1/);
  });
});
