import { describe, expect, it } from "vitest";
import {
  DEFAULT_LINE_OPTIONS,
  type LineOptions,
  processLines,
  splitLines,
} from "./lines";

const run = (text: string, options: Partial<LineOptions>) =>
  processLines(text, { ...DEFAULT_LINE_OPTIONS, ...options });

describe("splitLines", () => {
  it("handles every line ending and one trailing newline", () => {
    expect(splitLines("")).toEqual([]);
    expect(splitLines("a")).toEqual(["a"]);
    expect(splitLines("a\nb\r\nc\rd")).toEqual(["a", "b", "c", "d"]);
    expect(splitLines("a\nb\n")).toEqual(["a", "b"]);
    expect(splitLines("a\n\n")).toEqual(["a", ""]);
    expect(splitLines("\n")).toEqual([""]);
  });
});

describe("processLines", () => {
  it("leaves text unchanged with no options, normalising line endings", () => {
    const result = run("b\r\na\n", {});
    expect(result.output).toBe("b\na");
    expect(result.inputLines).toBe(2);
    expect(result.outputLines).toBe(2);
  });

  it("removes duplicates keeping the first occurrence", () => {
    const result = run("b\na\nb\nA\na", { removeDuplicates: true });
    expect(result.output).toBe("b\na\nA");
    expect(result.duplicatesRemoved).toBe(2);
    expect(
      run("b\na\nA", { removeDuplicates: true, ignoreCase: true }).output,
    ).toBe("b\na");
  });

  it("trims before comparing, so padded duplicates are caught", () => {
    expect(run(" a\na \na", { removeDuplicates: true }).output).toBe(
      " a\na \na",
    );
    expect(
      run(" a\na \na", { removeDuplicates: true, trim: true }).output,
    ).toBe("a");
  });

  it("removes empty and whitespace-only lines", () => {
    const result = run("a\n\n  \nb", { removeEmpty: true });
    expect(result.output).toBe("a\nb");
    expect(result.emptyRemoved).toBe(2);
  });

  it("sorts alphabetically, in reverse, and naturally", () => {
    expect(run("b\nc\na", { sort: "asc" }).output).toBe("a\nb\nc");
    expect(run("b\nc\na", { sort: "desc" }).output).toBe("c\nb\na");
    expect(run("item10\nitem2\nitem1", { sort: "asc" }).output).toBe(
      "item1\nitem10\nitem2",
    );
    expect(run("item10\nitem2\nitem1", { sort: "natural" }).output).toBe(
      "item1\nitem2\nitem10",
    );
  });

  it("orders case deterministically, or ignores it", () => {
    expect(run("b\nB\na\nA", { sort: "asc" }).output).toBe("A\na\nB\nb");
    // Ignoring case, the sort is stable: equal lines keep their order.
    expect(run("b\nB\na\nA", { sort: "asc", ignoreCase: true }).output).toBe(
      "a\nA\nb\nB",
    );
  });

  it("sorts by length in characters, not UTF-16 units", () => {
    expect(run("ccc\na\nbb", { sort: "shortest" }).output).toBe("a\nbb\nccc");
    expect(run("ccc\na\nbb", { sort: "longest" }).output).toBe("ccc\nbb\na");
    // One emoji is one character but two UTF-16 units.
    expect(run("ab\n😀", { sort: "shortest" }).output).toBe("😀\nab");
  });

  it("reverses last, after sorting", () => {
    expect(run("a\nb\nc", { reverse: true }).output).toBe("c\nb\na");
    expect(run("b\na\nc", { sort: "asc", reverse: true }).output).toBe(
      "c\nb\na",
    );
  });

  it("combines every option in the documented order", () => {
    const result = run("  pear\napple\n\nPear\napple \n", {
      trim: true,
      removeEmpty: true,
      removeDuplicates: true,
      ignoreCase: true,
      sort: "asc",
    });
    expect(result.output).toBe("apple\npear");
    expect(result.inputLines).toBe(5);
    expect(result.emptyRemoved).toBe(1);
    expect(result.duplicatesRemoved).toBe(2);
  });
});

describe("processLines keeps an empty last line on reuse", () => {
  it.each([
    ["\na", { ...DEFAULT_LINE_OPTIONS, sort: "desc" as const }],
    ["a\n\n", DEFAULT_LINE_OPTIONS],
    ["\n\n", DEFAULT_LINE_OPTIONS],
    ["b\n\na", { ...DEFAULT_LINE_OPTIONS, reverse: true }],
  ])("%j: the output reads back as the lines it reports", (input, options) => {
    const result = processLines(input, options);
    expect(splitLines(result.output)).toHaveLength(result.outputLines);
    // Using the output as input changes nothing more.
    expect(processLines(result.output, DEFAULT_LINE_OPTIONS).output).toBe(
      result.output,
    );
  });
});
