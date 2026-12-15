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
