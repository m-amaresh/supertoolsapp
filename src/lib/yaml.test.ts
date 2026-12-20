import { describe, expect, it } from "vitest";
import { convertJsonToYaml, convertYamlToJson } from "./yaml";

describe("YAML conversion", () => {
  it("round-trips values and sorts nested keys", async () => {
    const yaml = await convertJsonToYaml('{"b":[false,null],"a":"true"}', true);
    expect((await convertYamlToJson(yaml.output ?? "", 0, false)).output).toBe(
      '{"a":"true","b":[false,null]}',
    );
  });
  it("reports the line of a duplicate key", async () => {
    expect((await convertYamlToJson("x: 1\nx: 2", 2, false)).error?.line).toBe(
      2,
    );
  });
  it("expands ordinary aliases but rejects cycles and non-finite numbers", async () => {
    expect((await convertYamlToJson("a: &v [1]\nb: *v", 0, true)).output).toBe(
      '{"a":[1],"b":[1]}',
    );
    expect(
      (await convertYamlToJson("a: &a [*a]", 2, true)).error?.message,
    ).toMatch(/cyclic/i);
    expect(
      (await convertYamlToJson("n: .inf", 2, false)).error?.message,
    ).toMatch(/finite/i);
  });
});

it("round-trips integer identifiers beyond Number precision as numbers", async () => {
  const input = '{"ids":[-9007199254740993,12345678901234567890,42],"ok":true}';
  const yaml = await convertJsonToYaml(input, true);
  expect(yaml.output).toContain("-9007199254740993");
  expect((await convertYamlToJson(yaml.output ?? "", 0, true)).output).toBe(
    input,
  );
});

describe("YAML to JSON never drops data silently", () => {
  it.each([
    ["a: !!set {x: null, y: null}", /!!set .*line 1/],
    ["a: !!omap [b: 1, c: 2]", /!!omap .*line 1/],
    ["a: !!binary aGVsbG8=", /!!binary .*line 1/],
  ])("refuses %j rather than writing {}", async (input, message) => {
    const result = await convertYamlToJson(input, 0, false);
    expect(result.output).toBeUndefined();
    expect(result.error?.message).toMatch(message);
    expect(result.error?.line).toBe(1);
  });

  it("refuses tagged collections when sorting too", async () => {
    expect(
      (await convertYamlToJson("a: !!set {x: null}", 0, true)).error,
    ).toBeDefined();
  });

  it.each([
    ['1: first\n"1": second', '"1"', 1, 2],
    ['true: a\n"true": b', '"true"', 1, 2],
    ['~: a\n"": b', '""', 1, 2],
    ["&k x: 1\n*k : 2", '"x"', 1, 2],
  ])(
    "refuses keys %j that become the same JSON key",
    async (input, key, first, second) => {
      const result = await convertYamlToJson(input, 0, false);
      expect(result.output).toBeUndefined();
      expect(result.error?.message).toBe(
        `Keys on lines ${first} and ${second} both become ${key} in JSON.`,
      );
      expect(result.error?.line).toBe(second);
    },
  );

  it("refuses a list or map used as a key", async () => {
    const result = await convertYamlToJson("? [a, b]\n: 1", 0, false);
    expect(result.error?.message).toMatch(/JSON keys are strings/);
    expect(result.error?.line).toBe(1);
  });

  it("still converts distinct keys, nested maps and !!pairs", async () => {
    expect(
      (await convertYamlToJson("1: a\n2: b\nn:\n  1: c", 0, false)).output,
    ).toBe('{"1":"a","2":"b","n":{"1":"c"}}');
    expect(
      (await convertYamlToJson("a: !!pairs [b: 1, b: 2]", 0, false)).output,
    ).toBe('{"a":[{"b":1},{"b":2}]}');
  });

  it("still reports a syntax error with its line", async () => {
    const result = await convertYamlToJson("a: [1, 2\nb: 3", 0, false);
    expect(result.error?.line).toBeGreaterThan(0);
  });

  it("refuses multiple documents as before", async () => {
    expect(
      (await convertYamlToJson("a: 1\n---\nb: 2", 0, false)).error,
    ).toBeDefined();
  });
});

describe("YAML to JSON stays linear in the number of keys", () => {
  it("converts a long list of small maps without rescanning the input", async () => {
    // 40,000 one-key maps (280 KB). Counting lines for every key made this
    // take about 18 s; checked linearly it takes a fraction of a second, so
    // the bound leaves room for a slow machine without hiding the regression.
    const input = "- x: 1\n".repeat(40_000);
    const started = performance.now();
    const result = await convertYamlToJson(input, 0, false);
    expect(performance.now() - started).toBeLessThan(3_000);
    expect(result.output?.length).toBe(1 + 40_000 * 8);
  }, 30_000);
});

describe("YAML Sort Keys orders integer-like keys as strings", () => {
  it("in both directions", async () => {
    expect(
      (await convertYamlToJson('"2": a\n"10": b\n"1": c', 0, true)).output,
    ).toBe('{"1":"c","10":"b","2":"a"}');
    expect((await convertJsonToYaml('{"2":1,"10":2,"1":3}', true)).output).toBe(
      '"1": 3\n"10": 2\n"2": 1\n',
    );
  });
});
