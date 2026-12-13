import { describe, expect, it } from "vitest";
import {
  buildStampArgs,
  buildStampPdf,
  encodeWinAnsi,
  type PageNumberOptions,
  pageNumberContent,
  pageNumberTexts,
  pdfString,
  readDisplayedSizes,
  STAMP_MARGIN,
  stampedFileName,
  textWidth,
  watermarkContent,
} from "./pdf-stamp";

const numbering: PageNumberOptions = {
  template: "{n}",
  position: "bottom-center",
  startAt: 1,
  skipFirst: false,
  fontSize: 10,
};

/** Parse the numbers before an operator, e.g. the x and y before `Td`. */
function operands(content: string, operator: string): number[] {
  const match = content.match(new RegExp(`([-\\d. ]+) ${operator}\\b`));
  if (!match) throw new Error(`no ${operator} in ${content}`);
  return match[1].trim().split(/\s+/).map(Number);
}

describe("encodeWinAnsi", () => {
  it("encodes ASCII, Latin-1 and the CP1252 extras", () => {
    expect(encodeWinAnsi("Aé€—")).toEqual({
      ok: true,
      codes: [0x41, 0xe9, 0x80, 0x97],
    });
  });

  it("refuses characters the standard fonts cannot show", () => {
    expect(encodeWinAnsi("Page ✓")).toEqual({ ok: false, character: "✓" });
    expect(encodeWinAnsi("頁")).toEqual({ ok: false, character: "頁" });
    expect(encodeWinAnsi("a\nb")).toEqual({ ok: false, character: "\n" });
  });
});

describe("pdfString", () => {
  it("escapes delimiters and writes high bytes as octal", () => {
    expect(pdfString([0x28, 0x61, 0x29, 0x5c])).toBe("(\\(a\\)\\\\)");
    expect(pdfString([0xe9, 0x80])).toBe("(\\351\\200)");
  });
});

describe("textWidth", () => {
  it("uses Helvetica's metrics", () => {
    // A is 667 units, space 278; bold A is 722.
    expect(textWidth([0x41], 10)).toBeCloseTo(6.67);
    expect(textWidth([0x41, 0x20], 1000)).toBe(945);
    expect(textWidth([0x41], 10, true)).toBeCloseTo(7.22);
  });
});

describe("pageNumberTexts", () => {
  it("fills {n} and {total}", () => {
    expect(
      pageNumberTexts(3, { ...numbering, template: "Page {n} of {total}" }),
    ).toEqual(["Page 1 of 3", "Page 2 of 3", "Page 3 of 3"]);
  });

  it("skips the cover and numbers from the next page", () => {
    expect(
      pageNumberTexts(4, {
        ...numbering,
        template: "{n}/{total}",
        skipFirst: true,
      }),
    ).toEqual([null, "1/3", "2/3", "3/3"]);
  });

  it("starts at any number, with {total} the last number given", () => {
    expect(
      pageNumberTexts(3, {
        ...numbering,
        template: "{n} of {total}",
        startAt: 10,
      }),
    ).toEqual(["10 of 12", "11 of 12", "12 of 12"]);
  });
});

describe("pageNumberContent", () => {
  const size = { width: 600, height: 800 };

  it("centres, left-aligns and right-aligns using the text's width", () => {
    const width = textWidth([0x37], 10); // "7"
    expect(
      operands(pageNumberContent("7", size, "bottom-center", 10), "Td"),
    ).toEqual([(600 - width) / 2, STAMP_MARGIN]);
    expect(
      operands(pageNumberContent("7", size, "bottom-left", 10), "Td"),
    ).toEqual([STAMP_MARGIN, STAMP_MARGIN]);
    const [right] = operands(
      pageNumberContent("7", size, "top-right", 10),
      "Td",
    );
    expect(right).toBeCloseTo(600 - STAMP_MARGIN - width, 3);
  });

  it("keeps top text inside the margin", () => {
    const [, y] = operands(
      pageNumberContent("7", size, "top-center", 10),
      "Td",
    );
    expect(y).toBeCloseTo(800 - STAMP_MARGIN - 7.18, 3);
  });

  it("refuses text it cannot encode", () => {
    expect(() => pageNumberContent("№ 1", size, "bottom-center", 10)).toThrow(
      /Western European/,
    );
  });
});

describe("watermarkContent", () => {
  const size = { width: 600, height: 800 };
  const options = {
    text: "DRAFT",
    color: "gray" as const,
    size: "medium" as const,
    opacity: 0.3,
    diagonal: true,
  };

  it("centres the text on the page at the page's diagonal angle", () => {
    const content = watermarkContent(size, options);
    const [a, b, c, d, x, y] = operands(content, "Tm");
    const fontSize = Math.hypot(a, b);
    expect(Math.atan2(b, a)).toBeCloseTo(Math.atan2(800, 600), 3);
    expect(c).toBeCloseTo(-b, 3);
    expect(d).toBeCloseTo(a, 3);
    // Spans 55% of the diagonal.
    const width = textWidth([0x44, 0x52, 0x41, 0x46, 0x54], fontSize, true);
    expect(width).toBeCloseTo(0.55 * 1000, 0);
    // The middle of the text box lands on the middle of the page.
    const u = width / 2 / fontSize;
    const v = 0.718 / 2;
    expect(x + a * u + c * v).toBeCloseTo(300, 1);
    expect(y + b * u + d * v).toBeCloseTo(400, 1);
    expect(content).toMatch(/\/GS1 gs 0\.5 0\.5 0\.5 rg/);
  });

  it("can lie level across the page", () => {
    const [a, b] = operands(
      watermarkContent(size, { ...options, diagonal: false }),
      "Tm",
    );
    expect(b).toBe(0);
    expect(a).toBeGreaterThan(0);
  });
});

describe("buildStampPdf", () => {
  it("writes one page per entry with a correct xref table", () => {
    const pdf = new TextDecoder().decode(
      buildStampPdf(
        [
          { size: { width: 200, height: 300 }, content: "" },
          { size: { width: 300, height: 200 }, content: "BT ET\n" },
        ],
        0.25,
      ),
    );
    expect(pdf).toMatch(/\/Count 2/);
    expect(pdf).toMatch(/\/MediaBox\[0 0 200 300\]>>/);
    expect(pdf).toMatch(/\/MediaBox\[0 0 300 200\]\/Contents/);
    expect(pdf).toMatch(/\/ca 0\.25\/CA 0\.25/);
    // Every xref offset points at the object it names.
    const xref = pdf.slice(pdf.lastIndexOf("xref"));
    const offsets = [...xref.matchAll(/(\d{10}) 00000 n/g)].map((m) =>
      Number(m[1]),
    );
    offsets.forEach((offset, index) => {
      expect(pdf.slice(offset).startsWith(`${index + 1} 0 obj`)).toBe(true);
    });
    const start = Number(pdf.match(/startxref\n(\d+)/)?.[1]);
    expect(pdf.slice(start).startsWith("xref")).toBe(true);
  });

  it("needs at least one page", () => {
    expect(() => buildStampPdf([])).toThrow();
  });
});

describe("helpers", () => {
  it("reads each page's displayed size", async () => {
    const sizes = await readDisplayedSizes({
      numPages: 2,
      getPage: async (n) => ({
        getViewport: () =>
          n === 1 ? { width: 612, height: 792 } : { width: 792, height: 612 },
      }),
    });
    expect(sizes).toEqual([
      { width: 612, height: 792 },
      { width: 792, height: 612 },
    ]);
  });

  it("builds the argv the worker allows", () => {
    expect(buildStampArgs("in.pdf", "out.pdf")).toEqual([
      "--overlay",
      "stamp.pdf",
      "--to=1-z",
      "--from=1-z",
      "--",
      "--",
      "in.pdf",
      "out.pdf",
    ]);
    expect(stampedFileName("a.pdf", "numbered")).toBe("a-numbered.pdf");
  });
});
