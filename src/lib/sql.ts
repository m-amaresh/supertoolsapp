import {
  bigquery,
  type DialectOptions,
  formatDialect,
  mariadb,
  mysql,
  plsql,
  postgresql,
  redshift,
  snowflake,
  sql,
  sqlite,
  transactsql,
} from "sql-formatter";

// Dialects are imported one by one so the bundle carries only these.
const DIALECTS = {
  sql: { label: "Standard SQL", dialect: sql },
  postgresql: { label: "PostgreSQL", dialect: postgresql },
  mysql: { label: "MySQL", dialect: mysql },
  mariadb: { label: "MariaDB", dialect: mariadb },
  sqlite: { label: "SQLite", dialect: sqlite },
  transactsql: { label: "SQL Server (T-SQL)", dialect: transactsql },
  plsql: { label: "Oracle PL/SQL", dialect: plsql },
  bigquery: { label: "BigQuery", dialect: bigquery },
  snowflake: { label: "Snowflake", dialect: snowflake },
  redshift: { label: "Redshift", dialect: redshift },
} satisfies Record<string, { label: string; dialect: DialectOptions }>;

export type SqlDialect = keyof typeof DIALECTS;

export const SQL_DIALECT_OPTIONS = (
  Object.entries(DIALECTS) as [SqlDialect, { label: string }][]
).map(([value, { label }]) => ({ value, label }));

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
export function formatSql(
  text: string,
  options: SqlFormatOptions,
): SqlFormatResult {
  if (!text.trim()) return { ok: true, output: "" };
  try {
    const output = formatDialect(text, {
      dialect: DIALECTS[options.dialect].dialect,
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
