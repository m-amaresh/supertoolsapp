/** The dialects offered, by the name sql-engine.ts exports each under. */
const DIALECT_LABELS = {
  sql: "Standard SQL",
  postgresql: "PostgreSQL",
  mysql: "MySQL",
  mariadb: "MariaDB",
  sqlite: "SQLite",
  transactsql: "SQL Server (T-SQL)",
  plsql: "Oracle PL/SQL",
  bigquery: "BigQuery",
  snowflake: "Snowflake",
  redshift: "Redshift",
} satisfies Record<keyof typeof import("./sql-engine").SQL_DIALECTS, string>;

export type SqlDialect = keyof typeof DIALECT_LABELS;

export const SQL_DIALECT_OPTIONS = (
  Object.entries(DIALECT_LABELS) as [SqlDialect, string][]
).map(([value, label]) => ({ value, label }));

// The parser is loaded on first use, not with the page.
let enginePromise: Promise<typeof import("./sql-engine")> | null = null;

function loadEngine() {
  if (!enginePromise) {
    enginePromise = import("./sql-engine").catch((error) => {
      enginePromise = null;
      throw error;
    });
  }
  return enginePromise;
}

export type SqlKeywordCase = "preserve" | "upper" | "lower";

export interface SqlFormatOptions {
  dialect: SqlDialect;
  keywordCase: SqlKeywordCase;
  /** Spaces per level, or "tab". */
  indent: 2 | 4 | "tab";
}

export type SqlFormatResult =
  | { ok: true; output: string }
  | { ok: false; error: string; line?: number; column?: number };

/**
 * Pretty-print SQL. Formatting only re-lays out whitespace and, if asked,
 * keyword case; identifiers, strings and comments are kept as written.
 * The parser's errors carry a long grammar trace, so only the first line —
 * the token, line and column — is returned.
 */
export async function formatSql(
  text: string,
  options: SqlFormatOptions,
): Promise<SqlFormatResult> {
  if (!text.trim()) return { ok: true, output: "" };
  const { formatDialect, SQL_DIALECTS } = await loadEngine();
  try {
    const output = formatDialect(text, {
      dialect: SQL_DIALECTS[options.dialect],
      keywordCase: options.keywordCase,
      tabWidth: options.indent === "tab" ? 2 : options.indent,
      useTabs: options.indent === "tab",
    });
    return { ok: true, output };
  } catch (error) {
    const raw = error instanceof Error ? error.message : String(error);
    const first = raw.split("\n")[0].trim() || "Could not parse this SQL";
    const position = first.match(/at line (\d+) column (\d+)/);
    return {
      ok: false,
      error: first,
      ...(position
        ? { line: Number(position[1]), column: Number(position[2]) }
        : {}),
    };
  }
}
