import { describe, expect, it } from "vitest";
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
