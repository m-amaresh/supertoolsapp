import { describe, expect, it } from "vitest";
import {
  decryptPayloadAesGcm,
  encryptBytesAesGcm,
  isAesPayload,
  MAX_AES_FILE_BYTES,
  MAX_AES_PAYLOAD_BYTES,
  maxAesPayloadLength,
  parseAesPayload,
  serializeAesPayload,
} from "./aes";
import {
  base64ToBase64Url,
  bytesToBase64,
  bytesToText,
  textToBytes,
} from "./bytes";
import { MAX_INPUT_SIZE } from "./constants";

describe("aes", () => {
  it("round-trips encrypted payload", async () => {
    const plaintext = textToBytes("supertools secret", "utf8");
    const payload = await encryptBytesAesGcm(plaintext, "passphrase", {
      iterations: 100_000,
      name: "test.txt",
      type: "text/plain",
    });

    const decrypted = await decryptPayloadAesGcm(payload, "passphrase");
    expect(bytesToText(decrypted, "utf8")).toBe("supertools secret");
  });

  it("fails with wrong passphrase", async () => {
    const payload = await encryptBytesAesGcm(
      textToBytes("data", "utf8"),
      "correct",
      { iterations: 100_000 },
    );
    await expect(decryptPayloadAesGcm(payload, "wrong")).rejects.toThrow(
      /Decryption failed/,
    );
  });

  it("serializes and parses payload", async () => {
    const payload = await encryptBytesAesGcm(textToBytes("abc", "utf8"), "pw", {
      iterations: 100_000,
    });

    const serialized = serializeAesPayload(payload);
    const parsed = parseAesPayload(serialized);

    expect(parsed.v).toBe(2);
    expect(parsed.alg).toBe("A256GCM");
    expect(parsed.kdf).toBe("PBKDF2-SHA256");
    expect(parsed.ct.length).toBeGreaterThan(0);
  });

  it.each([
    ["name", { name: "report.html" }],
    ["type", { type: "text/html" }],
    ["removed name", { name: undefined }],
    ["downgrade to v1", { v: 1 as const }],
  ])("fails when the %s is changed", async (_label, change) => {
    const payload = await encryptBytesAesGcm(textToBytes("pdf", "utf8"), "pw", {
      iterations: 100_000,
      name: "report.pdf",
      type: "application/pdf",
    });
    await expect(
      decryptPayloadAesGcm({ ...payload, ...change }, "pw"),
    ).rejects.toThrow(/Decryption failed/);
  });

  it("still decrypts legacy v1 payloads without additional data", async () => {
    const salt = new Uint8Array(16).fill(1);
    const iv = new Uint8Array(12).fill(2);
    const base = await crypto.subtle.importKey(
      "raw",
      new TextEncoder().encode("pw"),
      "PBKDF2",
      false,
      ["deriveKey"],
    );
    const key = await crypto.subtle.deriveKey(
      { name: "PBKDF2", hash: "SHA-256", salt, iterations: 100_000 },
      base,
      { name: "AES-GCM", length: 256 },
      false,
      ["encrypt"],
    );
    const ct = await crypto.subtle.encrypt(
      { name: "AES-GCM", iv },
      key,
      new TextEncoder().encode("legacy"),
    );
    const b64url = (bytes: Uint8Array) =>
      Buffer.from(bytes).toString("base64url");
    const payload = parseAesPayload(
      JSON.stringify({
        v: 1,
        alg: "A256GCM",
        kdf: "PBKDF2-SHA256",
        it: 100_000,
        salt: b64url(salt),
        iv: b64url(iv),
        ct: b64url(new Uint8Array(ct)),
        name: "old.txt",
      }),
    );
    const decrypted = await decryptPayloadAesGcm(payload, "pw");
    expect(bytesToText(decrypted, "utf8")).toBe("legacy");
  });

  it("omits over-long metadata so the payload still round-trips", async () => {
    const payload = await encryptBytesAesGcm(textToBytes("x", "utf8"), "pw", {
      iterations: 100_000,
      name: "a".repeat(600),
    });
    expect(payload.name).toBeUndefined();
    const parsed = parseAesPayload(serializeAesPayload(payload));
    await expect(decryptPayloadAesGcm(parsed, "pw")).resolves.toBeDefined();
  });

  it("rejects latin1 out-of-range characters", () => {
    expect(() => textToBytes("€", "latin1")).toThrow(/Latin-1 range/);
  });

  it("rejects malformed serialized payload", () => {
    expect(() => parseAesPayload("not-a-payload")).toThrow(
      /Invalid encrypted payload format/,
    );
  });
});

describe("isAesPayload", () => {
  const make = (options?: { name?: string }) =>
    encryptBytesAesGcm(
      new TextEncoder().encode("hello"),
      "correct horse",
      options,
    );
  const armor = (json: string) =>
    `st-aesgcm:${base64ToBase64Url(bytesToBase64(textToBytes(json, "utf8")))}`;

  it("accepts what Encrypt writes, with space around it", async () => {
    for (const payload of [await make(), await make({ name: "plan é.txt" })]) {
      const text = serializeAesPayload(payload);
      expect(isAesPayload(text)).toBe(true);
      expect(isAesPayload(`\n  ${text}\n`)).toBe(true);
    }
  });

  it("refuses a payload with anything added or missing", async () => {
    const text = serializeAesPayload(await make());
    expect(isAesPayload(`${text} my notes`)).toBe(false);
    expect(isAesPayload(`my notes ${text}`)).toBe(false);
    expect(isAesPayload(text.slice(0, -40))).toBe(false);
  });

  it("refuses a payload holding text that decrypting ignores", async () => {
    const payload = await make();
    const json = JSON.stringify(payload);
    for (const held of [
      JSON.stringify({ ...payload, notes: "private" }),
      json.replace('"ct"', '"ct":"private","ct"'),
      JSON.stringify({ ...payload, name: "private ".repeat(100) }),
    ]) {
      // Each one opens, so only the ignored text rules it out.
      expect(
        await decryptPayloadAesGcm(
          parseAesPayload(armor(held)),
          "correct horse",
        ),
      ).toEqual(textToBytes("hello", "utf8"));
      expect(isAesPayload(armor(held))).toBe(false);
      expect(isAesPayload(held)).toBe(false);
    }
  });

  it("refuses a payload that could never be decrypted", async () => {
    const payload = await make();
    for (const wrong of [
      { it: 1 },
      { salt: "private" },
      { iv: "private" },
      { ct: "private" },
    ]) {
      expect(isAesPayload(serializeAesPayload({ ...payload, ...wrong }))).toBe(
        false,
      );
    }
  });

  it("refuses raw JSON, which Encrypt never writes", async () => {
    expect(isAesPayload(JSON.stringify(await make()))).toBe(false);
  });

  it.each([
    "",
    "plaintext",
    "st-aesgcm:",
    "st-aesgcm: my confidential plaintext",
    "st-aesgcm:plaintext",
  ])("refuses %j", (text) => {
    expect(isAesPayload(text)).toBe(false);
  });

  it("refuses a payload over the text limit", async () => {
    const payload = { ...(await make()), ct: "A".repeat(MAX_INPUT_SIZE) };
    expect(isAesPayload(serializeAesPayload(payload))).toBe(false);
  });
});

describe("AES round-trip size policy", () => {
  it("bounds the payload of the largest accepted file within what decrypt accepts", () => {
    const longName = "\u00e9".repeat(512);
    expect(
      maxAesPayloadLength(MAX_AES_FILE_BYTES, longName, longName),
    ).toBeLessThanOrEqual(MAX_AES_PAYLOAD_BYTES);
  });

  it("predicts an upper bound of the real serialized length", async () => {
    for (const size of [0, 1, 2, 3, 1000, 65_537]) {
      const payload = await encryptBytesAesGcm(
        new Uint8Array(size),
        "passphrase",
        {
          iterations: 100_000,
          name: 'f\u00fcr "x".bin',
          type: "application/octet-stream",
        },
      );
      const armored = serializeAesPayload(payload);
      expect(armored.length).toBeLessThanOrEqual(
        maxAesPayloadLength(size, payload.name, payload.type),
      );
    }
  });

  it("decrypts the payload of the largest accepted file", async () => {
    const plaintext = new Uint8Array(MAX_AES_FILE_BYTES);
    plaintext[plaintext.length - 1] = 7;
    const payload = await encryptBytesAesGcm(plaintext, "passphrase", {
      iterations: 100_000,
      name: "big.bin",
    });
    const armored = serializeAesPayload(payload);
    expect(armored.length).toBeGreaterThan(32 * 1024 * 1024);
    expect(armored.length).toBeLessThanOrEqual(MAX_AES_PAYLOAD_BYTES);
    const decrypted = await decryptPayloadAesGcm(
      parseAesPayload(armored),
      "passphrase",
    );
    expect(decrypted.length).toBe(MAX_AES_FILE_BYTES);
    expect(decrypted[decrypted.length - 1]).toBe(7);
  }, 60_000);
});
