import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { encodeBase32 } from "./base32";
import {
  decodeSecret,
  groupCode,
  hotp,
  MAX_TOTP_INPUT,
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
  it("carries the counter into the upper 32 bits", async () => {
    for (const n of [
      2 ** 32 - 1,
      2 ** 32,
      2 ** 32 + 1,
      Number.MAX_SAFE_INTEGER,
    ]) {
      const counter = Buffer.alloc(8);
      counter.writeBigUInt64BE(BigInt(n));
      const mac = createHmac("sha1", SEED_SHA1).update(counter).digest();
      const expected = (mac.readUInt32BE(mac[19] & 15) & 0x7fffffff) % 1000000;
      expect(await hotp(SEED_SHA1, n, 6, "SHA-1")).toBe(
        String(expected).padStart(6, "0"),
      );
    }
  });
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

  it("decodes every possible length, refusing the impossible ones", () => {
    // Base32 symbols per remainder: 0, 2, 4, 5 and 7 end on a byte
    // boundary's worth of bits; 1, 3 and 6 cannot come from any encoder.
    const bytes = [0x66, 0x6f, 0x6f, 0x62, 0x61];
    const encoded = encodeBase32(String.fromCharCode(...bytes), {
      padding: false,
    }); // "MZXW6YTB"
    for (let length = 1; length <= 8; length++) {
      const result = decodeSecret(encoded.slice(0, length));
      if ([1, 3, 6].includes(length % 8)) {
        expect(result, `length ${length}`).toMatchObject({
          ok: false,
          message: expect.stringMatching(/cannot be \d+ characters long/),
        });
      } else {
        expect(result.ok, `length ${length}`).toBe(true);
        const wholeBytes = Math.floor((length * 5) / 8);
        expect(result.ok && [...result.key]).toEqual(
          bytes.slice(0, wholeBytes),
        );
      }
    }
  });

  it("reports leftover bits instead of dropping them silently", () => {
    // MY is 0x66 with two zero bits after it; MZ has a one there.
    expect(decodeSecret("MY")).toEqual({ ok: true, key: Uint8Array.of(0x66) });
    expect(decodeSecret("MZ")).toEqual({
      ok: true,
      key: Uint8Array.of(0x66),
      warning: expect.stringMatching(/Z, ends with 2 bits past/),
    });
    // 13 characters = 65 bits: 8 bytes and one spare bit, set here.
    const result = decodeSecret("JBSWY3DPEHPK3");
    expect(result.ok && result.key.length).toBe(8);
    expect(result.ok && result.warning).toMatch(/ends with a bit past/);
    expect(decodeSecret("MYZ")).toMatchObject({ ok: false });
  });

  it("refuses characters that only look valid once uppercased", () => {
    // "ß".toUpperCase() is "SS", which is Base32.
    expect(decodeSecret("JBSWY3DPEHPKß")).toMatchObject({
      ok: false,
      message: expect.stringMatching(/A–Z and the digits 2–7/),
    });
  });

  it("bounds its work on hostile input", () => {
    expect(decodeSecret(`${"=".repeat(50_000)}A`)).toMatchObject({
      ok: false,
      message: expect.stringMatching(/2,048 characters/),
    });
    const start = performance.now();
    decodeSecret(`${"=".repeat(MAX_TOTP_INPUT - 1)}A`);
    decodeSecret(`A${"=".repeat(MAX_TOTP_INPUT - 1)}`);
    expect(performance.now() - start).toBeLessThan(50);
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

  it("rejects ambiguous or malformed provisioning settings", () => {
    for (const param of [
      "secret=MZXQ",
      "algorithm=SH-A1",
      "period=3e1",
      "digits=0x6",
      "period=30&period=60",
    ]) {
      expect(parseOtpauthUri(`otpauth://totp/demo?secret=MY&${param}`).ok).toBe(
        false,
      );
    }
    expect(parseOtpauthUri("otpauth://unknown/demo?secret=MY")).toMatchObject({
      ok: false,
      message: expect.stringMatching(/Unknown link type/),
    });
    expect(
      parseOtpauthUri("otpauth://totp/demo?secret=MY&algorithm=SHA-256").ok,
    ).toBe(true);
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

  it("refuses a broken percent escape or invalid UTF-8 in the label", () => {
    for (const uri of [
      "otpauth://totp/%?secret=MY",
      "otpauth://totp/%C3%28?secret=MY",
    ]) {
      expect(parseOtpauthUri(uri)).toMatchObject({
        ok: false,
        message: expect.stringMatching(/broken % escape/),
      });
    }
  });

  it("refuses links above the input limit", () => {
    expect(
      parseOtpauthUri(`otpauth://totp/x?secret=${"A".repeat(MAX_TOTP_INPUT)}`),
    ).toMatchObject({
      ok: false,
      message: expect.stringMatching(/2,048 characters/),
    });
  });
});

describe("groupCode", () => {
  it("splits the code in half", () => {
    expect(groupCode("123456")).toBe("123 456");
    expect(groupCode("12345678")).toBe("1234 5678");
  });
});
