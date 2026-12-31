import { createHash, createHmac } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  generateAllHashesFromBytes,
  generateAllHmacs,
  generateAllHmacsFromBytes,
  generateHash,
  generateHmac,
  hmacAlgorithms,
} from "./hash";

describe("hash", () => {
  it("matches known SHA-256 vector", async () => {
    await expect(generateHash("abc", "SHA-256")).resolves.toBe(
      "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
    );
  });

  it("matches known MD5 and SHA3-256 vectors", async () => {
    await expect(generateHash("abc", "MD5")).resolves.toBe(
      "900150983cd24fb0d6963f7d28e17f72",
    );
    await expect(generateHash("abc", "SHA3-256")).resolves.toBe(
      "3a985da74fe225b2045c172d6bd390bd855f086e3e9d525b46bfe24511431532",
    );
  });

  it("matches node:crypto MD5 across every padding boundary", async () => {
    // Lengths 55-57, 119-121, … straddle the point where the 0x80 marker and
    // the 8-byte length no longer fit in the final block.
    for (let n = 0; n < 200; n++) {
      const input = "a".repeat(n);
      await expect(generateHash(input, "MD5")).resolves.toBe(
        createHash("md5").update(input).digest("hex"),
      );
    }
  });

  it("matches node:crypto on input hashed in several chunks", async () => {
    const chunk = 256 * 1024;
    for (const size of [chunk - 1, chunk, chunk + 1, 3 * chunk + 17]) {
      const bytes = Uint8Array.from({ length: size }, (_, i) => (i * 31) & 255);
      const digests = await generateAllHashesFromBytes(bytes);
      const macs = await generateAllHmacsFromBytes(bytes, "key");
      for (const [name, node] of [
        ["SHA-1", "sha1"],
        ["SHA-256", "sha256"],
        ["SHA-512", "sha512"],
        ["SHA3-256", "sha3-256"],
      ] as const) {
        expect(digests[name], `${name} ${size}`).toBe(
          createHash(node).update(bytes).digest("hex"),
        );
        expect(macs[name], `HMAC ${name} ${size}`).toBe(
          createHmac(node, "key").update(bytes).digest("hex"),
        );
      }
      expect(digests.MD5).toBe(createHash("md5").update(bytes).digest("hex"));
    }
  });

  it("matches known HMAC-SHA-256 vector", async () => {
    await expect(
      generateHmac(
        "The quick brown fox jumps over the lazy dog",
        "key",
        "SHA-256",
      ),
    ).resolves.toBe(
      "f7bc83f430538424b13298e6aa6fb143ef4d59a14946175997479dbc2d1a3cd8",
    );
  });

  it("rejects unsupported HMAC-MD5", async () => {
    await expect(generateHmac("abc", "key", "MD5")).rejects.toThrow(
      /not supported/,
    );
  });

  it("rejects latin1 out-of-range characters", async () => {
    await expect(
      generateHash("€", "SHA-256", { inputEncoding: "latin1" }),
    ).rejects.toThrow(/Latin-1 range/);
  });
});

describe("generateAllHmacs", () => {
  it("lists only the algorithms HMAC is offered for, with real digests", async () => {
    const result = await generateAllHmacs("abc", "key");
    expect(Object.keys(result)).toEqual(hmacAlgorithms);
    expect(hmacAlgorithms).not.toContain("MD5");
    // Python: hmac.new(b"key", b"abc", hashlib.sha256).hexdigest()
    expect(result["SHA-256"]).toBe(
      "9c196e32dc0175f86f4b1cb89289d6619de6bee699e4c378e68309ed97a1a6ab",
    );
    for (const digest of Object.values(result)) {
      expect(digest).toMatch(/^[0-9a-f]+$/);
    }
  });

  it("rejects once with the key's own error when the key does not decode", async () => {
    await expect(
      generateAllHmacs("abc", "zz", { keyEncoding: "hex" }),
    ).rejects.toThrow(/^HMAC key: /);
    await expect(
      generateAllHmacsFromBytes(new Uint8Array([1]), "zz", {
        keyEncoding: "hex",
      }),
    ).rejects.toThrow(/^HMAC key: /);
  });

  it("refuses a key that decodes to no bytes", async () => {
    for (const [key, keyEncoding] of [
      [" ", "hex"],
      ["", "utf8"],
    ] as const) {
      await expect(
        generateAllHmacs("abc", key, { keyEncoding }),
      ).rejects.toThrow("HMAC key: it has no bytes");
    }
    // A space is a byte like any other in text.
    await expect(generateAllHmacs("abc", " ")).resolves.toBeDefined();
  });
});

describe("a hash library that does not load", () => {
  afterEach(() => {
    vi.doUnmock("@noble/hashes/sha3.js");
    vi.resetModules();
  });

  it("fails the whole list, in words, instead of leaving a hole", async () => {
    vi.resetModules();
    vi.doMock("@noble/hashes/sha3.js", () => {
      throw new Error("Failed to load chunk 123");
    });
    const hash = await import("./hash");
    await expect(hash.generateAllHashes("abc")).rejects.toThrow(
      /could not be loaded\. Check your connection/,
    );
    await expect(hash.generateAllHmacs("abc", "key")).rejects.toThrow(
      /could not be loaded\. Check your connection/,
    );
    await expect(hash.generateHash("abc", "SHA-256")).resolves.toMatch(/^ba78/);
  });
});
