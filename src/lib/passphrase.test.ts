import { describe, expect, it } from "vitest";
import {
  EFF_WORDLIST_SIZE,
  estimatePassphraseEntropyBits,
  generatePassphrase,
  generatePassphrases,
  loadEffWordlist,
  type PassphraseOptions,
} from "./passphrase";

const base: PassphraseOptions = {
  words: 6,
  separator: "-",
  capitalize: false,
  includeNumber: false,
};

const tiny = ["alpha", "bravo", "charlie", "delta"];

describe("passphrase", () => {
  it("loads the full EFF large wordlist", async () => {
    const words = await loadEffWordlist();
    expect(words).toHaveLength(EFF_WORDLIST_SIZE);
    expect(new Set(words).size).toBe(EFF_WORDLIST_SIZE);
    expect(words[0]).toBe("abacus");
    expect(words.at(-1)).toBe("zoom");
    for (const word of words) expect(word).toMatch(/^[a-z-]+$/);
    // Cached: the same frozen list comes back.
    expect(await loadEffWordlist()).toBe(words);
  });

  it("joins the requested number of words with the separator", () => {
    const phrase = generatePassphrase(base, tiny);
    const parts = phrase.split("-");
    expect(parts).toHaveLength(6);
    for (const part of parts) expect(tiny).toContain(part);

    expect(
      generatePassphrase({ ...base, separator: " " }, tiny).split(" "),
    ).toHaveLength(6);
    expect(
      generatePassphrase({ ...base, separator: "" }, ["ab", "cd"]),
    ).toMatch(/^(ab|cd){6}$/);
  });

  it("capitalises every word", () => {
    const phrase = generatePassphrase({ ...base, capitalize: true }, tiny);
    for (const part of phrase.split("-")) expect(part).toMatch(/^[A-Z][a-z]+$/);
  });

  it("appends exactly one digit to one word", () => {
    for (let i = 0; i < 50; i++) {
      const phrase = generatePassphrase({ ...base, includeNumber: true }, tiny);
      const parts = phrase.split("-");
      const withDigit = parts.filter((part) => /\d/.test(part));
      expect(withDigit).toHaveLength(1);
      expect(withDigit[0]).toMatch(/^[a-z]+\d$/);
    }
  });

  it("validates word count and batch size", () => {
    expect(() => generatePassphrase({ ...base, words: 2 }, tiny)).toThrow(
      /between 3 and 12/,
    );
    expect(() => generatePassphrase({ ...base, words: 13 }, tiny)).toThrow(
      /between 3 and 12/,
    );
    expect(() => generatePassphrase(base, ["only"])).toThrow(/two words/);
    expect(() => generatePassphrases(base, tiny, 0)).toThrow(/1 and 200/);
    expect(() => generatePassphrases(base, tiny, 201)).toThrow(/1 and 200/);
    expect(generatePassphrases(base, tiny, 3)).toHaveLength(3);
  });

  it("estimates entropy from the list size and settings", () => {
    // Six EFF words: the well-known ≈77.5 bits.
    expect(estimatePassphraseEntropyBits(base)).toBeCloseTo(77.55, 2);
    expect(
      estimatePassphraseEntropyBits({
        ...base,
        capitalize: true,
        separator: ".",
      }),
    ).toBeCloseTo(77.55, 2);
    expect(
      estimatePassphraseEntropyBits({ ...base, includeNumber: true }),
    ).toBeCloseTo(77.55 + Math.log2(10) + Math.log2(6), 2);
    expect(estimatePassphraseEntropyBits(base, 1)).toBe(0);
  });
});
