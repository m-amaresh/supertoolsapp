import { describe, expect, it } from "vitest";
import { generateLorem } from "./lorem";

describe("Lorem Ipsum", () => {
  it("honours the opening even for one word", () => {
    expect(generateLorem(1, "words", true)).toBe("Lorem");
    expect(generateLorem(2, "words", true)).toBe("Lorem ipsum");
  });
  it("keeps the requested number of sentences and paragraphs", () => {
    const sentences = generateLorem(3, "sentences", true);
    expect(sentences).toMatch(/^Lorem ipsum/);
    expect(sentences.match(/\./g)).toHaveLength(3);
    const paragraphs = generateLorem(2, "paragraphs", false).split("\n\n");
    expect(paragraphs).toHaveLength(2);
    for (const paragraph of paragraphs) {
      const count = paragraph.split(".").length - 1;
      expect(count).toBeGreaterThanOrEqual(4);
      expect(count).toBeLessThanOrEqual(8);
    }
    expect(generateLorem(101, "words", false).split(" ")).toHaveLength(100);
  });
});
