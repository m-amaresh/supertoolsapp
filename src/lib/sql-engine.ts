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

/**
 * sql-formatter and the dialects the SQL Formatter offers. sql.ts loads this
 * module on first use, so the parser is not part of the page's first load;
 * the dialects are imported one by one so the chunk carries only these.
 */
export const SQL_DIALECTS = {
  sql,
  postgresql,
  mysql,
  mariadb,
  sqlite,
  transactsql,
  plsql,
  bigquery,
  snowflake,
  redshift,
} satisfies Record<string, DialectOptions>;

export { formatDialect };
