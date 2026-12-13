import { describe, expect, it } from "vitest";
import { encodeBase32 } from "./base32";
import {
  decodeSecret,
  groupCode,
  hotp,
  parseOtpauthUri,
  secondsRemaining,
  totp,
  totpCounter,
} from "./totp";

const ascii = (text: string) => new TextEncoder().encode(text);

// RFC 6238 Appendix B: each algorithm has its own seed length.
const SEED_SHA1 = ascii("12345678901234567890");
const SEED_SHA256 = ascii("12345678901234567890123456789012");
const SEED_SHA512 = ascii(
  "1234567890123456789012345678901234567890123456789012345678901234",
);

describe("hotp", () => {
  it("matches RFC 4226 Appendix D", async () => {
    const expected = [
      "755224",
      "287082",
      "359152",
      "969429",
      "338314",
      "254676",
      "287922",
      "162583",
      "399871",
      "520489",
    ];
    for (const [counter, code] of expected.entries()) {
      expect(await hotp(SEED_SHA1, counter, 6, "SHA-1")).toBe(code);
    }
  });
});

describe("totp", () => {
  const vectors: [number, string, string, string][] = [
    [59, "94287082", "46119246", "90693936"],
    [1111111109, "07081804", "68084774", "25091201"],
    [1111111111, "14050471", "67062674", "99943326"],
    [1234567890, "89005924", "91819424", "93441116"],
    [2000000000, "69279037", "90698825", "38618901"],
    [20000000000, "65353130", "77737706", "47863826"],
  ];

  it("matches RFC 6238 Appendix B for SHA-1, SHA-256 and SHA-512", async () => {
    for (const [seconds, sha1, sha256, sha512] of vectors) {
      const ms = seconds * 1000;
      expect(
        await totp(SEED_SHA1, ms, {
          algorithm: "SHA-1",
          digits: 8,
          period: 30,
        }),
      ).toBe(sha1);
      expect(
        await totp(SEED_SHA256, ms, {
          algorithm: "SHA-256",
          digits: 8,
          period: 30,
        }),
      ).toBe(sha256);
      expect(
        await totp(SEED_SHA512, ms, {
          algorithm: "SHA-512",
          digits: 8,
          period: 30,
        }),
      ).toBe(sha512);
    }
  });

  it("counts time steps and the seconds left in one", () => {
    expect(totpCounter(59_000, 30)).toBe(1);
    expect(totpCounter(60_000, 30)).toBe(2);
    expect(secondsRemaining(60_000, 30)).toBe(30);
    expect(secondsRemaining(89_999, 30)).toBe(1);
    expect(secondsRemaining(61_000, 60)).toBe(59);
  });
});

describe("decodeSecret", () => {
  it("accepts the forms authenticator apps accept", () => {
    const secret = encodeBase32("12345678901234567890", { padding: false });
    const spaced = secret.toLowerCase().replace(/(.{4})/g, "$1 ");
    const result = decodeSecret(spaced);
    expect(result.ok && [...result.key]).toEqual([...SEED_SHA1]);
    expect(decodeSecret(`${secret}====`).ok).toBe(true);
  });

  it("accepts an odd-length secret by dropping its spare bits", () => {
    // 13 characters = 65 bits: 8 bytes and one spare bit.
    const result = decodeSecret("JBSWY3DPEHPK3");
    expect(result.ok && result.key.length).toBe(8);
  });

  it("explains a key that is not Base32", () => {
    expect(decodeSecret("")).toMatchObject({ ok: false });
    expect(decodeSecret("not-base32!")).toMatchObject({
      ok: false,
      message: expect.stringMatching(/A–Z and the digits 2–7/),
    });
    expect(decodeSecret("JBSW1")).toMatchObject({ ok: false });
  });
});

describe("parseOtpauthUri", () => {
  it("reads the secret, settings, issuer and account", () => {
    expect(
      parseOtpauthUri(
        "otpauth://totp/ACME%20Co:jane@example.com?secret=JBSWY3DPEHPK3PXP&issuer=ACME%20Co&algorithm=SHA256&digits=8&period=60",
      ),
    ).toEqual({
      ok: true,
      secret: "JBSWY3DPEHPK3PXP",
      settings: { algorithm: "SHA-256", digits: 8, period: 60 },
      issuer: "ACME Co",
      account: "jane@example.com",
    });
  });

  it("defaults what the link leaves out", () => {
    expect(
      parseOtpauthUri("otpauth://totp/Example:alice?secret=JBSWY3DPEHPK3PXP"),
    ).toMatchObject({
      ok: true,
      settings: { algorithm: "SHA-1", digits: 6, period: 30 },
      issuer: "Example",
      account: "alice",
    });
  });

  it("refuses HOTP links, missing secrets and unsupported settings", () => {
    expect(
      parseOtpauthUri("otpauth://hotp/x?secret=AAAA&counter=1"),
    ).toMatchObject({
      ok: false,
      message: expect.stringMatching(/HOTP/),
    });
    expect(parseOtpauthUri("otpauth://totp/x")).toMatchObject({ ok: false });
    expect(
      parseOtpauthUri("otpauth://totp/x?secret=AAAA&digits=7"),
    ).toMatchObject({ ok: false });
    expect(parseOtpauthUri("https://example.com")).toMatchObject({ ok: false });
  });
});

describe("groupCode", () => {
  it("splits the code in half", () => {
    expect(groupCode("123456")).toBe("123 456");
    expect(groupCode("12345678")).toBe("1234 5678");
  });
});
