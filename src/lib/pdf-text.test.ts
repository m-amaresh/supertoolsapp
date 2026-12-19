import { describe, expect, it } from "vitest";
import {
  comparePdfText,
  countWords,
  extractPages,
  hasNoText,
  joinPages,
  type PdfTextSource,
  pageText,
  textFileName,
} from "./pdf-text";

function fakeDocument(pages: { str: string; hasEOL?: boolean }[][]) {
  const cleaned: number[] = [];
  const document: PdfTextSource = {
    numPages: pages.length,
    getPage: async (number) => ({
      getTextContent: async () => ({ items: pages[number - 1] }),
      cleanup: () => cleaned.push(number),
    }),
  };
  return { document, cleaned };
}

describe("pageText", () => {
  it("joins items and breaks lines where pdf.js marks them", () => {
    expect(
      pageText([
        { str: "Hello", hasEOL: false },
        { str: " world", hasEOL: true },
        { str: "Second line", hasEOL: false },
      ]),
    ).toBe("Hello world\nSecond line");
  });

  it("drops trailing spaces and collapses blank runs", () => {
    expect(
      pageText([
        { str: "a  ", hasEOL: true },
        { str: "", hasEOL: true },
        { str: "", hasEOL: true },
        { str: "", hasEOL: true },
        { str: "b", hasEOL: true },
      ]),
    ).toBe("a\n\nb");
  });

  it("tolerates marked-content items without text", () => {
    expect(pageText([{}, { str: "x" }])).toBe("x");
  });
});

describe("joinPages", () => {
  it("joins with or without page markers", () => {
    expect(joinPages(["one", "", "three"], false)).toBe("one\n\nthree");
    expect(joinPages(["one", "", "three"], true)).toBe(
      "--- Page 1 ---\none\n\n--- Page 2 ---\n\n--- Page 3 ---\nthree",
    );
  });
});

describe("extractPages", () => {
  it("reads every page in order, reporting progress and releasing pages", async () => {
    const { document, cleaned } = fakeDocument([
      [{ str: "first", hasEOL: true }],
      [{ str: "second" }],
    ]);
    const progress: string[] = [];
    const pages = await extractPages(document, {
      onProgress: (done, total) => progress.push(`${done}/${total}`),
    });
    expect(pages).toEqual(["first", "second"]);
    expect(progress).toEqual(["1/2", "2/2"]);
    expect(cleaned).toEqual([1, 2]);
  });

  it("stops between pages when cancelled", async () => {
    const { document } = fakeDocument([[{ str: "a" }], [{ str: "b" }]]);
    let calls = 0;
    await expect(
      extractPages(document, { isCancelled: () => ++calls > 1 }),
    ).rejects.toThrow(/Cancelled/);
  });
});

describe("helpers", () => {
  it("detects image-only documents", () => {
    expect(hasNoText(["", "  \n"])).toBe(true);
    expect(hasNoText(["", "x"])).toBe(false);
  });

  it("counts words", () => {
    expect(countWords("It's a well-known fact, 42 times.")).toBe(6);
    expect(countWords("")).toBe(0);
  });

  it("names the text file", () => {
    expect(textFileName("Scan 01.pdf")).toBe("Scan 01.txt");
  });
});

describe("comparePdfText", () => {
  const options = {
    ignoreWhitespace: false,
    ignoreCase: false,
    trimLines: false,
  };

  it("ignores where page breaks fall", () => {
    const result = comparePdfText(["a\nb", "c"], ["a", "b\nc"], options);
    expect(result.ok && result.lines.every((l) => l.type === "equal")).toBe(
      true,
    );
  });

  it("reports added and removed lines", () => {
    const result = comparePdfText(["a\nb"], ["a\nc"], options);
    expect(result.ok && result.lines.map((l) => l.type)).toEqual([
      "equal",
      "removed",
      "added",
    ]);
  });

  it("returns the size limit as a message instead of throwing", () => {
    const big = [Array.from({ length: 6000 }, (_, i) => `l${i}`).join("\n")];
    const result = comparePdfText(big, ["x"], options);
    expect(result.ok).toBe(false);
    expect(!result.ok && result.message).toMatch(/too large/);
  });
});

describe("comparePdfText: the line-pair limit has its own message", () => {
  it("does not ask for a per-side limit both sides already meet", () => {
    const pages = Array.from({ length: 3200 }, (_, i) => `line ${i}`);
    const result = comparePdfText(
      pages,
      pages.map((p) => `${p}!`),
      {
        ignoreCase: false,
        ignoreWhitespace: false,
        trimLines: false,
      },
    );
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.message).not.toMatch(/Limit each side/);
      expect(result.message).toBe(
        "Comparing 3,200 × 3,200 lines exceeds the limit of 10,000,000 line pairs. Shorten one or both inputs.",
      );
    }
  });
});
