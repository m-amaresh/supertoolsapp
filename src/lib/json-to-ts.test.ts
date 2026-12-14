import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  type JsonToTsOptions,
  jsonToTypeScript,
  MAX_JSON_DEPTH,
  pascalCase,
  propertyKey,
  singular,
} from "./json-to-ts";

const base: JsonToTsOptions = {
  rootName: "Root",
  declaration: "interface",
  exported: true,
};

function ts(value: unknown, options: Partial<JsonToTsOptions> = {}) {
  const result = jsonToTypeScript(value, { ...base, ...options });
  if (!result.ok) throw new Error(result.error);
  return result.output;
}

describe("naming helpers", () => {
  it("makes PascalCase names", () => {
    expect(pascalCase("user_profile")).toBe("UserProfile");
    expect(pascalCase("user-profile")).toBe("UserProfile");
    expect(pascalCase("userProfile")).toBe("UserProfile");
    expect(pascalCase("2fa")).toBe("T2fa");
    expect(pascalCase("!!")).toBe("Item");
  });

  it("singularises plural keys for array items", () => {
    expect(singular("users")).toBe("user");
    expect(singular("categories")).toBe("category");
    expect(singular("status")).toBe("status");
    expect(singular("address")).toBe("address");
    expect(singular("data")).toBe("data");
    // An unchanged word names its array items with an Item suffix instead.
    expect(ts({ data: [{ x: 1 }] })).toContain("data: DataItem[];");
  });

  it("quotes keys that are not identifiers", () => {
    expect(propertyKey("name")).toBe("name");
    expect(propertyKey("$ref")).toBe("$ref");
    expect(propertyKey("first-name")).toBe('"first-name"');
    expect(propertyKey("1st")).toBe('"1st"');
  });
});

describe("jsonToTypeScript", () => {
  it("types a flat object", () => {
    expect(ts({ id: 1, name: "Ada", admin: true, deleted: null })).toBe(
      `export interface Root {
  id: number;
  name: string;
  admin: boolean;
  deleted: null;
}
`,
    );
  });

  it("names nested objects and array items after their keys", () => {
    expect(ts({ user: { id: 1 }, tags: ["a"], orders: [{ total: 9.5 }] })).toBe(
      `export interface Root {
  user: User;
  tags: string[];
  orders: Order[];
}

export interface Order {
  total: number;
}

export interface User {
  id: number;
}
`,
    );
  });

  it("merges array items: missing keys are optional, mixed values a union", () => {
    expect(
      ts([
        { id: 1, email: "a@x.io" },
        { id: 2, email: null, phone: "555" },
      ]),
    ).toBe(
      `export type Root = RootItem[];

export interface RootItem {
  id: number;
  email: string | null;
  phone?: string;
}
`,
    );
  });

  it("reuses one declaration for identical shapes", () => {
    const output = ts({
      billing: { street: "x", city: "y" },
      shipping: { street: "z", city: "w" },
    });
    expect(output).toContain("billing: Billing;");
    expect(output).toContain("shipping: Billing;");
    expect(output.match(/interface Billing/g)).toHaveLength(1);
  });

  it("keeps names unique when shapes differ", () => {
    const output = ts({ a: { item: { x: 1 } }, b: { item: { y: "s" } } });
    expect(output).toContain("interface Item {");
    expect(output).toContain("interface Item2 {");
  });

  it("handles empty and mixed arrays and empty objects", () => {
    expect(ts({ none: [], mixed: [1, "a", null], meta: {} })).toContain(
      `  none: unknown[];
  mixed: (string | number | null)[];
  meta: { [key: string]: unknown };`,
    );
    expect(ts({ grid: [[1, 2], [3]] })).toContain("grid: number[][];");
  });

  it("quotes awkward keys", () => {
    expect(ts({ "content-type": "x", "1": 2 })).toContain(
      '"content-type": string;',
    );
  });

  it("writes type aliases, unexported, under a custom root name", () => {
    expect(
      ts(
        { id: 1, owner: { name: "x" } },
        { declaration: "type", exported: false, rootName: "api response" },
      ),
    ).toBe(
      `type ApiResponse = {
  id: number;
  owner: Owner;
};

type Owner = {
  name: string;
};
`,
    );
  });

  it("aliases a root that is not an object", () => {
    expect(ts("hello")).toBe("export type Root = string;\n");
    expect(ts([1, 2])).toBe("export type Root = number[];\n");
  });

  it("does not let a child take the root's name", () => {
    const output = ts({ root: { x: 1 } });
    expect(output).toContain("export interface Root {\n  root: Root2;");
    expect(output).toContain("export interface Root2 {");
  });

  it("refuses absurdly deep nesting instead of overflowing", () => {
    let value: unknown = 1;
    for (let i = 0; i <= MAX_JSON_DEPTH + 1; i++) value = { a: value };
    const result = jsonToTypeScript(value, base);
    expect(result.ok).toBe(false);
  });

  it("never declares a name that shadows a built-in type", () => {
    const output = ts({ record: { a: 1 }, array: { b: 2 }, empty: {} });
    expect(output).toContain("interface Record2 {");
    expect(output).toContain("interface Array2 {");
    expect(output).not.toMatch(/interface (Record|Array) /);
    expect(jsonToTypeScript({}, { ...base, rootName: "record" })).toEqual({
      ok: false,
      error: expect.stringMatching(/Record is a built-in TypeScript type/),
    });
  });

  it("shares a declaration between shapes whose keys come in another order", () => {
    const output = ts({ a: { x: 1, y: 2 }, b: { y: 1, x: 2 } });
    expect(output).toContain("  a: A;\n  b: A;");
    expect(output.match(/interface /g)).toHaveLength(2);
    // The declaration keeps the first shape's order.
    expect(output).toContain("interface A {\n  x: number;\n  y: number;\n}");
  });

  it("names thousands of colliding shapes in linear time", () => {
    const value: Record<string, unknown> = {};
    for (let i = 0; i < 10_000; i++)
      value[`x${i}`] = { item: { [`a${i}`]: 1 } };
    const start = performance.now();
    const output = ts(value);
    expect(performance.now() - start).toBeLessThan(1000);
    expect(output).toContain("interface Item10000 {");
  });

  it("emits declarations TypeScript compiles", () => {
    const samples: unknown[] = [
      { record: { a: 1 }, empty: {}, list: [{ id: 1 }, { id: 2, tag: "x" }] },
      {},
      [],
      [{ a: { b: [{ c: null }] } }, { a: { b: [] } }],
      { "content-type": "x", "1": [1, "a"], nested: { deep: { deeper: {} } } },
      { date: { a: 1 }, promise: { b: 2 }, partial: { c: 3 } },
    ];
    const dir = mkdtempSync(join(tmpdir(), "json-to-ts-"));
    try {
      const files: string[] = [];
      samples.forEach((sample, index) => {
        for (const declaration of ["interface", "type"] as const) {
          for (const exported of [true, false]) {
            const file = join(dir, `s${index}-${declaration}-${exported}.ts`);
            writeFileSync(file, ts(sample, { declaration, exported }));
            files.push(file);
          }
        }
      });
      // Every file is its own module, as a pasted snippet would be.
      execFileSync(
        join(process.cwd(), "node_modules/.bin/tsc"),
        [
          "--ignoreConfig",
          "--noEmit",
          "--strict",
          "--moduleDetection",
          "force",
          "--target",
          "es2022",
          ...files,
        ],
        { stdio: "pipe" },
      );
    } catch (error) {
      const out = (error as { stdout?: Buffer }).stdout?.toString() ?? "";
      throw new Error(`tsc rejected the output:\n${out || String(error)}`);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
