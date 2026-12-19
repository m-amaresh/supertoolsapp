import { describe, expect, it, vi } from "vitest";
import { pickRandom, randomInt, shuffleInPlace } from "./random";

describe("random", () => {
  it("stays within range", () => {
    for (let i = 0; i < 2000; i++) {
      const value = randomInt(7);
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThan(7);
      expect(Number.isInteger(value)).toBe(true);
    }
  });

  it("reaches every value of a small range", () => {
    const seen = new Set<number>();
    for (let i = 0; i < 2000; i++) seen.add(randomInt(10));
    expect(seen.size).toBe(10);
  });

  it("rejects an empty or invalid range", () => {
    expect(() => randomInt(0)).toThrow();
    expect(() => randomInt(-1)).toThrow();
    expect(() => randomInt(1.5)).toThrow();
    expect(() => randomInt(0x100000001)).toThrow();
    expect(randomInt(1)).toBe(0);
  });

  it("picks from strings and arrays", () => {
    expect("abc").toContain(pickRandom("abc"));
    expect(["x", "y"]).toContain(pickRandom(["x", "y"]));
    expect(() => pickRandom([])).toThrow(/empty/);
  });

  it("shuffles without losing items", () => {
    const items = Array.from({ length: 50 }, (_, i) => i);
    shuffleInPlace(items);
    expect([...items].sort((a, b) => a - b)).toEqual(
      Array.from({ length: 50 }, (_, i) => i),
    );
  });
});

describe("randomInt rejection sampling", () => {
  it("draws again when a value would bias the result", async () => {
    // A fresh module, so its pool is empty and fills from the stub below.
    vi.resetModules();
    const values = [0xffffffff, 7];
    vi.stubGlobal("crypto", {
      getRandomValues: (buffer: Uint32Array) => {
        buffer.fill(0);
        buffer.set(values);
        return buffer;
      },
    });
    try {
      const { randomInt: freshRandomInt } = await import("./random");
      // For 3, every value from 4294967295 up is rejected: 2^32 is not a
      // multiple of 3. Taken modulo 3 it would be 0; the next draw, 7, gives 1.
      expect(freshRandomInt(3)).toBe(1);
    } finally {
      vi.unstubAllGlobals();
      vi.resetModules();
    }
  });

  it("keeps a value just under the limit", async () => {
    vi.resetModules();
    vi.stubGlobal("crypto", {
      getRandomValues: (buffer: Uint32Array) => {
        buffer.fill(0);
        buffer[0] = 0xfffffffe;
        buffer[1] = 7;
        return buffer;
      },
    });
    try {
      const { randomInt: freshRandomInt } = await import("./random");
      expect(freshRandomInt(3)).toBe(0xfffffffe % 3);
    } finally {
      vi.unstubAllGlobals();
      vi.resetModules();
    }
  });
});
