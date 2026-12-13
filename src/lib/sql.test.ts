import { describe, expect, it } from "vitest";
import { formatSql, SQL_DIALECT_OPTIONS, type SqlFormatOptions } from "./sql";

const base: SqlFormatOptions = {
  dialect: "sql",
  keywordCase: "preserve",
  indent: 2,
};

function output(text: string, options: Partial<SqlFormatOptions> = {}) {
  const result = formatSql(text, { ...base, ...options });
  if (!result.ok) throw new Error(result.error);
  return result.output;
}

describe("formatSql", () => {
  it("returns nothing for blank input", () => {
    expect(formatSql("  \n", base)).toEqual({ ok: true, output: "" });
  });

  it("lays out clauses and keeps literals as written", () => {
    expect(output("select a,b from t where x=1 and y='It''s'")).toBe(
      [
        "select",
        "  a,",
        "  b",
        "from",
        "  t",
        "where",
        "  x = 1",
        "  and y = 'It''s'",
      ].join("\n"),
    );
  });

  it("changes keyword case only when asked", () => {
    expect(output("select Name from Users", { keywordCase: "upper" })).toBe(
      "SELECT\n  Name\nFROM\n  Users",
    );
    expect(output("SELECT Name FROM Users", { keywordCase: "lower" })).toBe(
      "select\n  Name\nfrom\n  Users",
    );
  });

  it("indents with four spaces or a tab", () => {
    expect(output("select a from t", { indent: 4 })).toBe(
      "select\n    a\nfrom\n    t",
    );
    expect(output("select a from t", { indent: "tab" })).toBe(
      "select\n\ta\nfrom\n\tt",
    );
  });

  it("keeps comments", () => {
    expect(output("-- top\nselect a /* why */ from t")).toContain("-- top");
    expect(output("-- top\nselect a /* why */ from t")).toContain("/* why */");
  });

  it("understands dialect syntax", () => {
    expect(
      output("select $$a;b$$ as body", { dialect: "postgresql" }),
    ).toContain("$$a;b$$");
    expect(
      output("select [order] from [t]", { dialect: "transactsql" }),
    ).toContain("[order]");
    expect(output("select `x` from `t`", { dialect: "mysql" })).toContain(
      "`x`",
    );
  });

  it("reports the first line of a parse error with its position", () => {
    const result = formatSql("select (", base);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error).toMatch(/^Parse error/);
    expect(result.error).not.toContain("\n");
    expect(result.line).toBe(1);
    expect(result.column).toBe(9);
  });

  it("offers every dialect it can format", () => {
    for (const { value } of SQL_DIALECT_OPTIONS) {
      expect(output("select 1", { dialect: value })).toBe("select\n  1");
    }
  });
});
