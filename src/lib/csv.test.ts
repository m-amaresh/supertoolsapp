import { describe, expect, it } from "vitest";
import { convertDelimitedToJson, convertJsonToDelimited } from "./csv";

describe("csv", () => {
  it("converts CSV with headers to JSON objects", () => {
    const input = 'name,role\n"Alice","Developer"\n"Bob","QA"';
    const output = convertDelimitedToJson(input, {
      format: "csv",
      hasHeader: true,
      indent: 2,
    });

    expect(JSON.parse(output)).toEqual([
      { name: "Alice", role: "Developer" },
      { name: "Bob", role: "QA" },
    ]);
  });

  it("handles escaped quotes and embedded newlines", () => {
    const input = 'name,note\n"Alice","Line 1\nLine ""2"""';
    const output = convertDelimitedToJson(input, {
      format: "csv",
      hasHeader: true,
      indent: 2,
    });

    expect(JSON.parse(output)).toEqual([
      { name: "Alice", note: 'Line 1\nLine "2"' },
    ]);
  });

  it("rejects malformed quote usage", () => {
    expect(() =>
      convertDelimitedToJson('name\nA"B"C', {
        format: "csv",
        hasHeader: false,
        indent: 2,
      }),
    ).toThrow(/quote/i);
  });

  it("converts JSON objects to TSV with header", () => {
    const json = JSON.stringify([
      { name: "Alice", score: 10 },
      { name: "Bob", score: 20 },
    ]);

    const output = convertJsonToDelimited(json, {
      format: "tsv",
      includeHeader: true,
    });

    expect(output).toBe("name\tscore\nAlice\t10\nBob\t20");
  });

  it("converts JSON arrays to CSV rows", () => {
    const json = JSON.stringify([
      ["name", "score"],
      ["Alice", 10],
    ]);

    const output = convertJsonToDelimited(json, {
      format: "csv",
      includeHeader: false,
    });

    expect(output).toBe("name,score\nAlice,10");
  });

  it("keeps cells beyond the header as column_N keys", () => {
    const output = convertDelimitedToJson("a,b\n1,2,3\n4,5", {
      format: "csv",
      hasHeader: true,
      indent: 0,
    });
    expect(output).toBe(
      '[{"a":"1","b":"2","column_3":"3"},{"a":"4","b":"5","column_3":""}]',
    );
  });

  it("keeps a __proto__ header as an ordinary key", () => {
    const output = convertDelimitedToJson("__proto__,name\nx,y", {
      format: "csv",
      hasHeader: true,
      indent: 0,
    });
    expect(output).toBe('[{"__proto__":"x","name":"y"}]');
  });

  it("never lets a generated or suffixed header overwrite a real one", () => {
    const convert = (input: string) =>
      convertDelimitedToJson(input, {
        format: "csv",
        hasHeader: true,
        indent: 0,
      });
    expect(convert("column_3,column_3_2\na,b,c")).toBe(
      '[{"column_3":"a","column_3_2":"b","column_3_3":"c"}]',
    );
    expect(convert("a,a,a_2\n1,2,3")).toBe('[{"a":"1","a_3":"2","a_2":"3"}]');
  });

  it("converts inputs with more rows than the argument limit", () => {
    const output = convertDelimitedToJson(`header\n${"x\n".repeat(150_000)}`, {
      format: "csv",
      hasHeader: true,
      indent: 0,
    });
    expect(JSON.parse(output)).toHaveLength(150_000);
  });
});

it("leaves missing object properties empty, even for inherited names", () => {
  const json = '[{"constructor":"x","__proto__":"y","toString":"z"},{}]';
  expect(
    convertJsonToDelimited(json, { format: "csv", includeHeader: true }),
  ).toBe("constructor,__proto__,toString\nx,y,z\n,,");
});

it("recognizes a BOM before a quoted first field", () => {
  expect(
    convertDelimitedToJson('\uFEFF"name"\nAda', {
      format: "csv",
      hasHeader: true,
      indent: 0,
    }),
  ).toBe('[{"name":"Ada"}]');
});

it("round-trips a final empty single-field record and tab-only rows", () => {
  const csv = convertJsonToDelimited('[["name"],[""]]', {
    format: "csv",
    includeHeader: false,
  });
  expect(
    convertDelimitedToJson(csv, { format: "csv", hasHeader: false, indent: 0 }),
  ).toBe('[["name"],[""]]');
  expect(
    convertDelimitedToJson("\t", {
      format: "tsv",
      hasHeader: false,
      indent: 0,
    }),
  ).toBe('[["",""]]');
});

it("refuses sparse tables before expanding every row to full width", () => {
  expect(() =>
    convertDelimitedToJson(`${",".repeat(1000)}\n${"x\n".repeat(1000)}`, {
      format: "csv",
      hasHeader: true,
      indent: 0,
    }),
  ).toThrow(/cells/);
  const rows = Array.from({ length: 1001 }, (_, i) => ({ [i]: i }));
  expect(() =>
    convertJsonToDelimited(JSON.stringify(rows), {
      format: "tsv",
      includeHeader: true,
    }),
  ).toThrow(/cells/);
});

it("bounds repeated header text and preserves duplicate names", () => {
  expect(() =>
    convertDelimitedToJson(`${"x".repeat(10000)}\n${"1\n".repeat(1000)}`, {
      format: "csv",
      hasHeader: true,
      indent: 0,
    }),
  ).toThrow(/header/i);
  expect(
    convertDelimitedToJson("x,x,x,x_2,x\n1,2,3,4,5", {
      format: "csv",
      hasHeader: true,
      indent: 0,
    }),
  ).toBe('[{"x":"1","x_3":"2","x_4":"3","x_2":"4","x_5":"5"}]');
});

it("preserves exact JSON number tokens in cells and rejects numeric rows", () => {
  const options = { format: "csv", includeHeader: true } as const;
  expect(
    convertJsonToDelimited('[{"id":9007199254740993,"rate":0.00200}]', options),
  ).toBe("id,rate\n9007199254740993,0.00200");
  expect(() => convertJsonToDelimited("[1,2]", options)).toThrow(
    /objects or only arrays/,
  );
});

describe("csv round trips keep every row and character", () => {
  for (const format of ["csv", "tsv"] as const) {
    it(`${format}: keeps a first cell that starts with U+FEFF`, () => {
      const json = JSON.stringify([["\ufeffok", "b"]]);
      const text = convertJsonToDelimited(json, {
        format,
        includeHeader: false,
      });
      expect(text.startsWith('"\ufeffok"')).toBe(true);
      const back = convertDelimitedToJson(text, {
        format,
        hasHeader: false,
        indent: 0,
      });
      expect(JSON.parse(back)).toEqual([["\ufeffok", "b"]]);
    });
  }

  it("still strips a real byte-order mark before the first cell", () => {
    expect(
      JSON.parse(
        convertDelimitedToJson("\ufeffa,b", {
          format: "csv",
          hasHeader: false,
          indent: 0,
        }),
      ),
    ).toEqual([["a", "b"]]);
  });

  it.each([
    [[["x"], []], 2],
    [[[], ["y"], []], 1],
  ])("refuses an empty array row in %j, naming row %i", (rows, row) => {
    expect(() =>
      convertJsonToDelimited(JSON.stringify(rows), {
        format: "csv",
        includeHeader: false,
      }),
    ).toThrow(
      `Row ${row} is an empty array: CSV cannot hold a row with no fields.`,
    );
  });

  it("still writes a row of one empty field so it reads back", () => {
    const text = convertJsonToDelimited('[["x"],[""]]', {
      format: "csv",
      includeHeader: false,
    });
    expect(
      JSON.parse(
        convertDelimitedToJson(text, {
          format: "csv",
          hasHeader: false,
          indent: 0,
        }),
      ),
    ).toEqual([["x"], [""]]);
  });
});
