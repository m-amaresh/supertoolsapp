import { describe, expect, it, vi } from "vitest";
import {
  formatUuid,
  generateBulkUuids,
  generateUuid,
  generateUuidV7,
} from "./uuid";

describe("uuid", () => {
  it("generates v4 uuid format", () => {
    const uuid = generateUuid();
    expect(uuid).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
    );
  });

  it("formats uuid with options", () => {
    const base = "123e4567-e89b-42d3-a456-426614174000";
    expect(
      formatUuid(base, { uppercase: true, hyphens: true, braces: false }),
    ).toBe("123E4567-E89B-42D3-A456-426614174000");
    expect(
      formatUuid(base, { uppercase: false, hyphens: false, braces: true }),
    ).toBe("{123e4567e89b42d3a456426614174000}");
  });

  it("clamps bulk generation count", () => {
    const many = generateBulkUuids(5000, {
      uppercase: false,
      hyphens: true,
      braces: false,
    });
    expect(many).toHaveLength(1000);
  });

  it("produces unique values in a batch", () => {
    const batch = generateBulkUuids(100, {
      uppercase: false,
      hyphens: true,
      braces: false,
    });
    expect(new Set(batch).size).toBe(100);
  });
});

describe("generateUuidV7", () => {
  const plain = { uppercase: false, hyphens: true, braces: false };
  const V7 =
    /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

  it("matches the example in RFC 9562, appendix A.6", () => {
    // The appendix's rand_a (cc3) and rand_b (18c4dc0c0c07398f), with other
    // bits where the time, version and variant must overwrite them.
    const random = [
      0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xfc, 0xc3, 0x58, 0xc4, 0xdc, 0x0c,
      0x0c, 0x07, 0x39, 0x8f,
    ];
    vi.stubGlobal("crypto", {
      getRandomValues: (bytes: Uint8Array) => {
        bytes.set(random);
        return bytes;
      },
    });
    try {
      expect(generateUuidV7(Date.UTC(2022, 1, 22, 19, 22, 22))).toBe(
        "017f22e2-79b0-7cc3-98c4-dc0c0c07398f",
      );
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("starts with the current time and sorts by it", () => {
    const before = Date.now();
    const uuid = generateUuidV7();
    const after = Date.now();
    expect(uuid).toMatch(V7);
    const time = Number.parseInt(uuid.replace("-", "").slice(0, 12), 16);
    expect(time).toBeGreaterThanOrEqual(before);
    expect(time).toBeLessThanOrEqual(after);
    expect(generateUuidV7(1000) < generateUuidV7(1001)).toBe(true);
  });

  it("lists a batch in sorted order, whatever the formatting", () => {
    const batch = generateBulkUuids(1000, plain, 7);
    expect(new Set(batch).size).toBe(1000);
    for (const uuid of batch) expect(uuid).toMatch(V7);
    expect(batch).toEqual([...batch].sort());
    const formatted = generateBulkUuids(
      50,
      { uppercase: true, hyphens: false, braces: true },
      7,
    );
    expect(formatted).toEqual([...formatted].sort());
    expect(formatted[0]).toMatch(/^\{[0-9A-F]{12}7[0-9A-F]{19}\}$/);
  });

  it("makes version 4 unless asked for 7", () => {
    expect(generateBulkUuids(1, plain)[0][14]).toBe("4");
    expect(generateBulkUuids(1, plain, 7)[0][14]).toBe("7");
  });
});

describe("generateUuid without crypto.randomUUID", () => {
  it("sets the version 4 and RFC 9562 variant bits itself", () => {
    const real = globalThis.crypto;
    for (const [fill, expected] of [
      [0xff, "ffffffff-ffff-4fff-bfff-ffffffffffff"],
      [0x00, "00000000-0000-4000-8000-000000000000"],
    ] as const) {
      vi.stubGlobal("crypto", {
        getRandomValues: (bytes: Uint8Array) => bytes.fill(fill),
      });
      try {
        expect(generateUuid()).toBe(expected);
      } finally {
        vi.unstubAllGlobals();
      }
    }
    expect(globalThis.crypto).toBe(real);
  });
});
