import { describe, expect, it } from "vitest";
import {
  buildPagesArgs,
  buildStampArgs,
  buildStampUpdate,
  DAMAGED_TREE,
  displayedSize,
  displayMatrix,
  encodeWinAnsi,
  MAX_STAMP_TEXT,
  type PageGeometry,
  type PageNumberOptions,
  pageNumberContent,
  pageNumberContents,
  pageNumberFitProblem,
  pageNumberTexts,
  parseStampPages,
  pdfString,
  prepareStamp,
  readPageGeometry,
  STAMP_LIMIT_MESSAGE,
  STAMP_MARGIN,
  type StampPagesJson,
  stampedFileName,
  stampTextProblem,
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
    // The baseline sits above the margin by Helvetica's descender (0.207 em).
    const bottom = STAMP_MARGIN + 2.07;
    const [centreX, centreY] = operands(
      pageNumberContent("7", size, "bottom-center", 10),
      "Td",
    );
    expect(centreX).toBeCloseTo((600 - width) / 2, 3);
    expect(centreY).toBeCloseTo(bottom, 3);
    expect(
      operands(pageNumberContent("7", size, "bottom-left", 10), "Td"),
    ).toEqual([STAMP_MARGIN, bottom]);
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

describe("page number fit", () => {
  const letter = { width: 612, height: 792 };

  it("accepts text that fits between the margins", () => {
    expect(pageNumberFitProblem("Page 12 of 300", letter, 14)).toBeNull();
  });

  it("refuses text wider than the page allows", () => {
    // 120 W's at 14 pt are about 1,586 pt wide.
    expect(pageNumberFitProblem("W".repeat(120), letter, 14)).toMatch(
      /1586 pt wide at 14 pt.*room for 556 pt/,
    );
  });

  it("refuses a page too short for the text", () => {
    expect(pageNumberFitProblem("1", { width: 300, height: 60 }, 14)).toMatch(
      /too short/,
    );
  });

  it("names the first page the number cannot fit on", () => {
    const result = pageNumberContents([letter, { width: 80, height: 792 }], {
      ...numbering,
      template: "Page {n} of {total}",
    });
    expect(result).toMatchObject({
      ok: false,
      message: expect.stringMatching(/^Page 2 cannot fit its number/),
    });
  });

  it("leaves unnumbered pages empty", () => {
    expect(
      pageNumberContents([letter, letter], { ...numbering, skipFirst: true }),
    ).toMatchObject({ ok: true, contents: ["", expect.stringMatching(/Tj/)] });
  });
});

describe("stampTextProblem", () => {
  it("counts the whole text, so nothing is cut short silently", () => {
    expect(stampTextProblem("x".repeat(MAX_STAMP_TEXT))).toBeNull();
    expect(stampTextProblem("x".repeat(MAX_STAMP_TEXT + 1))).toMatch(
      /120 characters or fewer \(it has 121\)/,
    );
  });

  it("names a character the fonts cannot show", () => {
    expect(stampTextProblem("Страница")).toMatch(/"С" cannot be stamped/);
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
    // The middle of the text's whole box, from the lowest point a glyph
    // reaches to the highest, lands on the middle of the page.
    const u = width / 2 / fontSize;
    const v = (0.734 - 0.208) / 2;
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

  it("shrinks short text so it stays on the page", () => {
    // A lone "I" sized only by width would be over 1,100 pt tall.
    for (const diagonal of [false, true]) {
      const [a, b] = operands(
        watermarkContent(size, {
          ...options,
          text: "I",
          size: "large",
          diagonal,
        }),
        "Tm",
      );
      const fontSize = Math.hypot(a, b);
      const angle = Math.atan2(b, a);
      const width = textWidth([0x49], fontSize, true);
      const height = fontSize * (0.718 + 0.207);
      expect(
        width * Math.cos(angle) + height * Math.sin(angle),
      ).toBeLessThanOrEqual(600 * 0.9 + 0.01);
      expect(
        width * Math.sin(angle) + height * Math.cos(angle),
      ).toBeLessThanOrEqual(800 * 0.9 + 0.01);
    }
  });

  it("keeps every glyph on the page, descenders and accents included", () => {
    const pages = [
      { width: 400, height: 300 },
      { width: 100, height: 600 },
      { width: 600, height: 100 },
    ];
    for (const page of pages) {
      for (const text of ["g", "gy", "Àgy", "Ç"]) {
        for (const diagonal of [false, true]) {
          const [a, b, , , x, y] = operands(
            watermarkContent(page, {
              ...options,
              text,
              size: "large",
              diagonal,
            }),
            "Tm",
          );
          const fontSize = Math.hypot(a, b);
          const [cos, sin] = [a / fontSize, b / fontSize];
          const codes = [...text].map((c) => c.charCodeAt(0));
          const ascii = codes.every((c) => c < 0x80);
          // The extents verticalExtent allows for, per point.
          const up = (ascii ? 0.734 : 0.962) * fontSize;
          const down = (ascii ? 0.208 : 0.228) * fontSize;
          const width = textWidth(codes, fontSize, true);
          for (const along of [0, width]) {
            for (const across of [-down, up]) {
              const px = x + cos * along - sin * across;
              const py = y + sin * along + cos * across;
              const where = `${text} on ${page.width}×${page.height}${diagonal ? " diagonal" : ""}`;
              expect(px, where).toBeGreaterThanOrEqual(-0.01);
              expect(px, where).toBeLessThanOrEqual(page.width + 0.01);
              expect(py, where).toBeGreaterThanOrEqual(-0.01);
              expect(py, where).toBeLessThanOrEqual(page.height + 0.01);
            }
          }
        }
      }
    }
  });
});

/** A qpdf JSON v2 document with the given objects and page list. */
function pagesJson(
  objects: Record<string, unknown>,
  pages: string[],
  maxobjectid = 20,
): StampPagesJson {
  return {
    pages: pages.map((object) => ({ object })),
    qpdf: [{ maxobjectid }, objects],
  } as StampPagesJson;
}

describe("stamp preparation", () => {
  const tree = (kids: string[], count = 1) => {
    const objects = {
      trailer: { value: { "/Root": "1 0 R" } },
      "obj:1 0 R": { value: { "/Pages": "2 0 R" } },
      "obj:2 0 R": { value: { "/Type": "/Pages", "/Kids": "3 0 R" } },
      "obj:3 0 R": { value: kids },
      "obj:4 0 R": { value: { "/Type": "/Page", "/Contents": "6 0 R" } },
      "obj:5 0 R": { value: { "/Type": "/Page", "/Contents": "6 0 R" } },
      "obj:6 0 R": { value: Array(count).fill("7 0 R") },
      "obj:7 0 R": { stream: { dict: {} } },
      "obj:8 0 R": { value: { "/Type": "/Pages", "/Kids": ["4 0 R"] } },
    };
    return new TextEncoder().encode(
      JSON.stringify({ qpdf: [{ maxobjectid: 8 }, objects] }),
    );
  };
  it("walks nested page trees in order with indirect Kids", () => {
    const bytes = tree(["5 0 R", "8 0 R"]);
    expect(parseStampPages(bytes).pages).toEqual([
      { object: "5 0 R" },
      { object: "4 0 R" },
    ]);
    expect(prepareStamp(bytes, numbering)).toMatchObject({
      ok: true,
      count: 2,
    });
  });
  it("takes a leaf without /Type as a page, as qpdf does", () => {
    const bytes = tree(["9 0 R"]);
    const json = JSON.parse(new TextDecoder().decode(bytes));
    json.qpdf[1]["obj:9 0 R"] = { value: { "/Contents": "6 0 R" } };
    expect(
      parseStampPages(new TextEncoder().encode(JSON.stringify(json))).pages,
    ).toEqual([{ object: "9 0 R" }]);
  });
  it("rejects cycles and duplicate page references", () => {
    for (const kids of [["2 0 R"], ["4 0 R", "4 0 R"]]) {
      expect(() => parseStampPages(tree(kids))).toThrow(DAMAGED_TREE);
    }
  });
  it("limits the total work when a content array is shared", () => {
    const bytes = tree(["4 0 R", "5 0 R"], 125001);
    expect(() => prepareStamp(bytes, numbering)).toThrow(STAMP_LIMIT_MESSAGE);
  });
});

describe("page geometry", () => {
  it("clips the CropBox to the MediaBox and inherits from the tree", () => {
    const json = pagesJson(
      {
        "obj:2 0 R": {
          value: {
            "/Type": "/Pages",
            "/MediaBox": [0, 0, 500, 600],
            "/Rotate": 90,
          },
        },
        "obj:3 0 R": {
          value: {
            "/Type": "/Page",
            "/Parent": "2 0 R",
            "/CropBox": [340, 460, 40, -10],
          },
        },
        "obj:4 0 R": {
          value: {
            "/Type": "/Page",
            "/Parent": "2 0 R",
            "/MediaBox": "9 0 R",
            "/Rotate": -90,
          },
        },
        "obj:9 0 R": { value: [0, 0, 200, 100] },
      },
      ["3 0 R", "4 0 R"],
    );
    expect(readPageGeometry(json)).toEqual([
      { box: [40, 0, 340, 460], rotate: 90, unit: 1 },
      { box: [0, 0, 200, 100], rotate: 270, unit: 1 },
    ]);
  });

  it("falls back to Letter, and ignores a rotation readers ignore", () => {
    const json = pagesJson(
      { "obj:3 0 R": { value: { "/Type": "/Page", "/Rotate": 45 } } },
      ["3 0 R"],
    );
    expect(readPageGeometry(json)).toEqual([
      { box: [0, 0, 612, 792], rotate: 0, unit: 1 },
    ]);
  });

  it("measures a page with /UserUnit in points", () => {
    const json = pagesJson(
      {
        "obj:3 0 R": {
          value: {
            "/Type": "/Page",
            "/MediaBox": [0, 0, 200, 200],
            "/UserUnit": 3,
          },
        },
        "obj:4 0 R": {
          value: {
            "/Type": "/Page",
            "/MediaBox": [0, 0, 200, 200],
            "/UserUnit": -1,
          },
        },
      },
      ["3 0 R", "4 0 R"],
    );
    const [scaled, invalid] = readPageGeometry(json);
    expect(scaled.unit).toBe(3);
    expect(invalid.unit).toBe(1);
    // Displayed 600 pt square; a point in display space is a third of a
    // unit, so a 28 pt margin lands 28/3 units in.
    expect(displayedSize(scaled)).toEqual({ width: 600, height: 600 });
    const [a, b, c, d, e, f] = displayMatrix(scaled);
    expect(a * 28 + c * 28 + e).toBeCloseTo(28 / 3, 6);
    expect(b * 28 + d * 28 + f).toBeCloseTo(28 / 3, 6);
    // Through buildStampUpdate, the form maps 600 pt onto the 200-unit box.
    const update = JSON.parse(buildStampUpdate(json, ["x\n", ""])).qpdf[1];
    const form = Object.values(update).find(
      (o) =>
        (o as { stream?: { dict: Record<string, unknown> } }).stream?.dict[
          "/Subtype"
        ] === "/Form",
    ) as { stream: { dict: Record<string, unknown> } };
    expect(form.stream.dict["/BBox"]).toEqual([0, 0, 600, 600]);
    expect(form.stream.dict["/Matrix"]).toEqual([
      0.333333, 0, 0, 0.333333, 0, 0,
    ]);
  });

  it("preserves fractional origins at maximum UserUnit", () => {
    const json = pagesJson(
      {
        "obj:3 0 R": {
          value: {
            "/Type": "/Page",
            "/MediaBox": [0.00049, 0.00049, 0.01049, 0.01049],
            "/Rotate": 90,
            "/UserUnit": 75000,
          },
        },
      },
      ["3 0 R"],
    );
    const objects = JSON.parse(buildStampUpdate(json, ["x\n"])).qpdf[1];
    expect(Object.values(objects)).toContainEqual(
      expect.objectContaining({
        stream: expect.objectContaining({
          dict: expect.objectContaining({
            "/Matrix": [0, 0.0000133333, -0.0000133333, 0, 0.01049, 0.00049],
          }),
        }),
      }),
    );
  });

  it("turns display space back onto the page", () => {
    const box: PageGeometry["box"] = [40, 60, 340, 460];
    /** Where a display point lands in user space. */
    const map = (rotate: PageGeometry["rotate"], u: number, v: number) => {
      const [a, b, c, d, e, f] = displayMatrix({ box, rotate, unit: 1 });
      return [a * u + c * v + e, b * u + d * v + f];
    };
    // The display origin is the visible bottom-left corner as the reader
    // sees it; /Rotate turns the page clockwise.
    expect(map(0, 0, 0)).toEqual([40, 60]);
    expect(map(90, 0, 0)).toEqual([340, 60]);
    expect(map(180, 0, 0)).toEqual([340, 460]);
    expect(map(270, 0, 0)).toEqual([40, 460]);
    // Display "up" is user-space left on a page turned a quarter clockwise.
    expect(map(90, 0, 10)).toEqual([330, 60]);
    expect(displayedSize({ box, rotate: 90, unit: 1 })).toEqual({
      width: 400,
      height: 300,
    });
  });
});

describe("buildStampUpdate", () => {
  const decode = (data: string | undefined) => atob(data ?? "");

  it("adds a form per page and wraps the page's own content", () => {
    const json = pagesJson(
      {
        "obj:2 0 R": {
          value: {
            "/Type": "/Pages",
            "/Resources": { "/Font": { "/F1": "8 0 R" } },
            "/MediaBox": [0, 0, 300, 400],
          },
        },
        "obj:3 0 R": {
          value: { "/Type": "/Page", "/Parent": "2 0 R", "/Contents": "5 0 R" },
        },
        "obj:4 0 R": {
          value: {
            "/Type": "/Page",
            "/Parent": "2 0 R",
            "/Contents": ["6 0 R", "7 0 R"],
          },
        },
        "obj:5 0 R": { stream: { dict: {} } },
        "obj:6 0 R": { stream: { dict: {} } },
        "obj:7 0 R": { stream: { dict: {} } },
      },
      ["3 0 R", "4 0 R"],
      10,
    );
    const update = JSON.parse(
      buildStampUpdate(json, ["BT (A) Tj ET\n", ""], 0.3),
    ).qpdf[1];

    // Page 2 is left alone; page 1 gets resources copied from the tree
    // into a new object, with the stamp added under a fresh name.
    expect(update["obj:4 0 R"]).toBeUndefined();
    const page = update["obj:3 0 R"].value;
    const resources = update[`obj:${page["/Resources"]}`].value;
    expect(resources).toEqual({
      "/Font": { "/F1": "8 0 R" },
      "/XObject": { "/SuperToolsStamp1": expect.stringMatching(/ 0 R$/) },
    });
    // The parent's dictionary is not changed.
    expect(update["obj:2 0 R"]).toBeUndefined();

    const [open, original, close] = page["/Contents"];
    expect(original).toBe("5 0 R");
    expect(decode(update[`obj:${open}`].stream.data)).toBe("q\n");
    expect(decode(update[`obj:${close}`].stream.data)).toBe(
      "Q\nq /SuperToolsStamp1 Do Q\n",
    );

    const form = update[`obj:${resources["/XObject"]["/SuperToolsStamp1"]}`];
    expect(form.stream.dict).toMatchObject({
      "/Subtype": "/Form",
      "/BBox": [0, 0, 300, 400],
      "/Matrix": [1, 0, 0, 1, 0, 0],
    });
    expect(decode(form.stream.data)).toBe("BT (A) Tj ET\n");
    const stampResources =
      update[`obj:${form.stream.dict["/Resources"]}`].value;
    const state = stampResources["/ExtGState"]["/GS1"];
    expect(update[`obj:${state}`].value).toMatchObject({ "/ca": 0.3 });
    // New objects start after the document's last one.
    expect(
      Object.keys(update).filter((key) => /^obj:1[1-9] /.test(key)),
    ).not.toHaveLength(0);
    expect(update["obj:10 0 R"]).toBeUndefined();
  });

  it("copies inherited resources once, not once per page", () => {
    // 400 pages inheriting one direct dictionary of 1,200 font aliases: a
    // copy per page made a 56 KB file's update over 9 MB.
    const fonts: Record<string, string> = {};
    for (let n = 0; n < 1200; n++) fonts[`/F${n}`] = "9 0 R";
    const objects: Record<string, unknown> = {
      "obj:2 0 R": {
        value: {
          "/Type": "/Pages",
          "/Resources": { "/Font": fonts },
          "/MediaBox": [0, 0, 300, 400],
        },
      },
    };
    const pages: string[] = [];
    for (let n = 0; n < 400; n++) {
      const ref = `${100 + n} 0 R`;
      objects[`obj:${ref}`] = {
        value: { "/Type": "/Page", "/Parent": "2 0 R" },
      };
      pages.push(ref);
    }
    const json = pagesJson(objects, pages, 600);
    const text = buildStampUpdate(
      json,
      pages.map(() => "x\n"),
    );
    const update = JSON.parse(text).qpdf[1];
    const shared = update["obj:100 0 R"].value["/Resources"];
    expect(typeof shared).toBe("string");
    expect(update["obj:499 0 R"].value["/Resources"]).toBe(shared);
    expect(Object.keys(update[`obj:${shared}`].value["/Font"])).toHaveLength(
      1200,
    );
    // Linear in pages, not pages × resources.
    expect(text.length).toBeLessThan(250_000);
  });

  it("edits shared resources in place and never reuses a name", () => {
    const json = pagesJson(
      {
        "obj:3 0 R": {
          value: {
            "/Type": "/Page",
            "/MediaBox": [0, 0, 100, 100],
            "/Resources": "4 0 R",
          },
        },
        "obj:5 0 R": {
          value: {
            "/Type": "/Page",
            "/MediaBox": [0, 0, 100, 100],
            "/Resources": "4 0 R",
          },
        },
        "obj:4 0 R": { value: { "/XObject": "6 0 R" } },
        "obj:6 0 R": { value: { "/SuperToolsStamp1": "7 0 R" } },
      },
      ["3 0 R", "5 0 R"],
    );
    const update = JSON.parse(buildStampUpdate(json, ["x\n", "y\n"])).qpdf[1];
    // The pages keep pointing at the shared dictionary, which gains one
    // entry per page beside the name already taken.
    expect(update["obj:3 0 R"].value["/Resources"]).toBe("4 0 R");
    expect(Object.keys(update["obj:6 0 R"].value)).toEqual([
      "/SuperToolsStamp1",
      "/SuperToolsStamp2",
      "/SuperToolsStamp3",
    ]);
    expect(update["obj:6 0 R"].value["/SuperToolsStamp1"]).toBe("7 0 R");
    // A page with no content gets just the stamp.
    const [only] = update["obj:3 0 R"].value["/Contents"];
    expect(atob(update[`obj:${only}`].stream.data)).toBe(
      "q /SuperToolsStamp2 Do Q\n",
    );
  });

  it("refuses JSON that does not describe pages", () => {
    expect(() => buildStampUpdate({} as StampPagesJson, ["x"])).toThrow(
      /pages/,
    );
  });
});

describe("helpers", () => {
  it("builds the argv the worker allows", () => {
    expect(buildPagesArgs("in.pdf", "out.pdf")).toEqual([
      "--json-output",
      "--json-key=qpdf",
      "--json-stream-data=none",
      "--",
      "in.pdf",
      "out.pdf",
    ]);
    expect(buildStampArgs("in.pdf", "out.pdf")).toEqual([
      "--update-from-json=stamp-update.json",
      "--",
      "in.pdf",
      "out.pdf",
    ]);
    expect(stampedFileName("a.pdf", "numbered")).toBe("a-numbered.pdf");
  });
});
