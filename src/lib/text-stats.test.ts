import { describe, expect, it } from "vitest";
import { formatDuration, textStats } from "./text-stats";

describe("textStats", () => {
  it("returns zeros for empty text", () => {
    expect(textStats("")).toEqual({
      characters: 0,
      charactersNoSpaces: 0,
      utf16Units: 0,
      bytes: 0,
      words: 0,
      sentences: 0,
      paragraphs: 0,
      lines: 0,
      readingSeconds: 0,
      speakingSeconds: 0,
    });
  });

  it("counts plain English", () => {
    const stats = textStats("Hello world. How are you?\nFine, thanks!");
    expect(stats.words).toBe(7);
    expect(stats.sentences).toBe(3);
    expect(stats.lines).toBe(2);
    expect(stats.paragraphs).toBe(1);
    expect(stats.characters).toBe(39);
    expect(stats.charactersNoSpaces).toBe(33);
  });

  it("counts emoji and combining marks as single characters", () => {
    const stats = textStats("👍🏽 e\u0301");
    // 👍🏽 is 4 UTF-16 units; é here is e + a combining acute accent.
    expect(stats.characters).toBe(3);
    expect(stats.charactersNoSpaces).toBe(2);
    expect(stats.utf16Units).toBe(7);
    expect(stats.bytes).toBe(12);
  });

  it("counts words in text without spaces", () => {
    // Japanese has no spaces; the segmenter still finds word boundaries.
    expect(textStats("今日は良い天気です").words).toBeGreaterThan(1);
  });

  it("does not count punctuation or numbers-only noise as sentences", () => {
    expect(textStats("...").sentences).toBe(0);
    expect(textStats("It costs 3.50 dollars. Really.").sentences).toBe(2);
  });

  it("separates paragraphs by blank lines, including whitespace-only ones", () => {
    expect(textStats("a\nb\n\nc\n \n\nd").paragraphs).toBe(3);
    expect(textStats("a\r\n\r\nb").paragraphs).toBe(2);
    expect(textStats("\n\n").paragraphs).toBe(0);
  });

  it("counts lines with any ending, including a trailing empty line", () => {
    expect(textStats("a\r\nb\rc\n").lines).toBe(4);
  });

  it("estimates reading and speaking time", () => {
    const text = Array.from({ length: 238 }, () => "word").join(" ");
    const stats = textStats(text);
    expect(stats.words).toBe(238);
    expect(stats.readingSeconds).toBe(60);
    expect(stats.speakingSeconds).toBe(102);
  });
});

describe("formatDuration", () => {
  it("formats seconds, minutes and hours", () => {
    expect(formatDuration(0)).toBe("0 sec");
    expect(formatDuration(45)).toBe("45 sec");
    expect(formatDuration(60)).toBe("1 min");
    expect(formatDuration(200)).toBe("3 min 20 sec");
    expect(formatDuration(3600)).toBe("1 hr");
    expect(formatDuration(3900)).toBe("1 hr 5 min");
  });
});
