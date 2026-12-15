import { describe, expect, it } from "vitest";
import {
  matchRegex,
  regexFlagStateFromFlags,
  regexFlagsToString,
  regexPresets,
} from "./regex";

describe("regex flags", () => {
  it("preserves unicode flags from presets", () => {
    const hashtagPreset = regexPresets.find(
      (preset) => preset.name === "Hashtag",
    );

    if (!hashtagPreset) {
      throw new Error("Hashtag preset not found");
    }

    const flagState = regexFlagStateFromFlags(hashtagPreset.flags);

    expect(flagState).toEqual({
      g: true,
      i: false,
      m: false,
      s: false,
      u: true,
    });
    expect(regexFlagsToString(flagState)).toBe("gu");
  });
});

describe("worker matching", () => {
  it("advances zero-width Unicode matches by code point", () => {
    const result = matchRegex("(?=.)", "gu", "😀a");
    expect(result.matches.map((m) => m.index)).toEqual([0, 2]);
    expect(result.truncated).toBe(false);
  });
  it("keeps named and optional groups and handles non-global matches", () => {
    const result = matchRegex("(?<letter>a)(b)?", "", "aa");
    expect(result.matches).toEqual([
      {
        fullMatch: "a",
        index: 0,
        length: 1,
        groups: ["a", ""],
        namedGroups: { letter: "a" },
      },
    ]);
    expect(matchRegex("(", "g", "a").error).toBeTruthy();
  });
  it("reports partial results only when a match was omitted", () => {
    expect(matchRegex("x", "g", "x".repeat(10000)).truncated).toBe(false);
    const result = matchRegex("x", "g", "x".repeat(10001));
    expect(result.matches).toHaveLength(10000);
    expect(result.truncated).toBe(true);
  });
});
