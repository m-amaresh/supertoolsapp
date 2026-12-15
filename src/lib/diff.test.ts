import { describe, expect, it } from "vitest";
import { computeDiff, getDiffStats, textDiffProblem } from "./diff";

describe("diff", () => {
  it("returns equal lines for identical inputs", () => {
    const lines = computeDiff("a\nb", "a\nb", {
      ignoreWhitespace: false,
      ignoreCase: false,
      trimLines: false,
    });

    expect(lines).toHaveLength(2);
    expect(lines.every((l) => l.type === "equal")).toBe(true);
    expect(getDiffStats(lines)).toEqual({ added: 0, removed: 0, unchanged: 2 });
  });

  it("detects additions and removals", () => {
    const lines = computeDiff("a\nb", "a\nc", {
      ignoreWhitespace: false,
      ignoreCase: false,
      trimLines: false,
    });

    const stats = getDiffStats(lines);
    expect(stats.added).toBe(1);
    expect(stats.removed).toBe(1);
    expect(stats.unchanged).toBe(1);
  });

  it("respects normalization options", () => {
    const lines = computeDiff("Hello   ", " hello", {
      ignoreWhitespace: true,
      ignoreCase: true,
      trimLines: true,
    });

    expect(lines).toHaveLength(1);
    expect(lines[0].type).toBe("equal");
  });

  it("treats CRLF, CR and LF line endings alike", () => {
    const options = {
      ignoreWhitespace: false,
      ignoreCase: false,
      trimLines: false,
    };
    const lines = computeDiff("a\r\nb\r\nc", "a\nb\rc", options);
    expect(lines.every((line) => line.type === "equal")).toBe(true);
    expect(lines.map((line) => line.text)).toEqual(["a", "b", "c"]);
  });

  it("diffs inputs at the line limit", () => {
    const options = {
      ignoreWhitespace: false,
      ignoreCase: false,
      trimLines: false,
    };
    const left = Array.from({ length: 3000 }, (_, i) => `line ${i}`);
    const right = left.filter((_, i) => i % 3 !== 0);
    const stats = getDiffStats(
      computeDiff(left.join("\n"), right.join("\n"), options),
    );
    expect(stats).toEqual({ added: 0, removed: 1000, unchanged: 2000 });
  });
});

describe("text comparisons", () => {
  const options = {
    ignoreWhitespace: false,
    ignoreCase: false,
    trimLines: false,
  };
  it("applies the text tool limits before building the comparison table", () => {
    expect(textDiffProblem("a\r\n".repeat(499), "b\r".repeat(499))).toBeNull();
    expect(textDiffProblem("a\n".repeat(500), "b\r".repeat(499))).toMatch(
      /250,000/,
    );
    expect(textDiffProblem("a\r".repeat(3000), "")).toMatch(/3,000/);
    expect(textDiffProblem("", "a".repeat(1_000_001))).toMatch(/characters/);
  });
  it("does not invent an empty line when comparing against an empty file", () => {
    expect(computeDiff("", "", options)).toEqual([]);
    expect(computeDiff("", " ", options)).toEqual([
      { type: "added", rightNum: 1, text: " " },
    ]);
    expect(getDiffStats(computeDiff("a\nb", "", options))).toEqual({
      added: 0,
      removed: 2,
      unchanged: 0,
    });
  });
});
