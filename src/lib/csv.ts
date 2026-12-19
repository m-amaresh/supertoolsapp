import { isRawNumber, parseJsonPreservingNumbers } from "./json";

export type DelimitedFormat = "csv" | "tsv";

export interface DelimitedToJsonOptions {
  format: DelimitedFormat;
  hasHeader: boolean;
  indent: number | string;
}

export interface JsonToDelimitedOptions {
  format: DelimitedFormat;
  includeHeader: boolean;
}

const delimiterByFormat: Record<DelimitedFormat, string> = {
  csv: ",",
  tsv: "\t",
};

// A single wide row or a union of disjoint keys can turn a small input
// into a huge rectangular table once missing cells are filled in.
function checkTableSize(rows: number, columns: number) {
  if (rows * columns > 1_000_000)
    throw new Error(
      "The expanded table exceeds 1,000,000 cells. Convert fewer rows or columns.",
    );
}

function delimiterFor(format: DelimitedFormat): string {
  return delimiterByFormat[format];
}

function normalizeHeaderCell(value: string, index: number): string {
  const trimmed = value.trim();
  if (!trimmed) return `column_${index + 1}`;
  return trimmed;
}

function stringifyCell(value: unknown): string {
  if (value == null) return "";
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean") {
    return String(value);
  }
  return JSON.stringify(value);
}

function encodeField(field: string, delimiter: string): string {
  const needsQuote =
    // Unquoted, a leading U+FEFF at the start of the file would be read
    // back as a byte-order mark and dropped.
    field.startsWith("\uFEFF") ||
    field.includes('"') ||
    field.includes("\n") ||
    field.includes("\r") ||
    field.includes(delimiter);
  if (!needsQuote) return field;
  return `"${field.replace(/"/g, '""')}"`;
}

// RFC 4180-style parser: handles quoted fields, escaped quotes (""), and
// mixed line endings (LF, CRLF). Strips the trailing empty row that a
// final newline produces.
function parseDelimitedRows(input: string, delimiter: string): string[][] {
  const rows: string[][] = [];
  let currentRow: string[] = [];
  let currentFieldChars: string[] = [];
  let inQuotes = false;
  let justClosedQuote = false;

  const pushField = () => {
    currentRow.push(currentFieldChars.join(""));
    currentFieldChars = [];
    justClosedQuote = false;
  };

  const pushRow = () => {
    pushField();
    rows.push(currentRow);
    currentRow = [];
  };

  for (let i = 0; i < input.length; i++) {
    const ch = input[i];

    if (inQuotes) {
      if (ch === '"') {
        if (input[i + 1] === '"') {
          currentFieldChars.push('"');
          i++;
        } else {
          inQuotes = false;
          justClosedQuote = true;
        }
      } else {
        currentFieldChars.push(ch);
      }
      continue;
    }

    if (justClosedQuote) {
      if (ch === delimiter) {
        pushField();
        continue;
      }
      if (ch === "\n" || ch === "\r") {
        if (ch === "\r" && input[i + 1] === "\n") {
          i++;
        }
        pushRow();
        continue;
      }
      throw new Error("Unexpected character after closing quote in field");
    }

    if (ch === '"') {
      if (currentFieldChars.length === 0) {
        inQuotes = true;
        continue;
      }
      throw new Error("Unexpected quote in unquoted field");
    }

    if (ch === delimiter) {
      pushField();
      continue;
    }

    if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && input[i + 1] === "\n") {
        i++;
      }
      pushRow();
      continue;
    }

    currentFieldChars.push(ch);
  }

  if (inQuotes) {
    throw new Error("Unclosed quoted field in delimited input");
  }

  pushField();
  rows.push(currentRow);

  const last = rows.at(-1);
  if (
    last &&
    last.length === 1 &&
    last[0] === "" &&
    (input.endsWith("\n") || input.endsWith("\r"))
  ) {
    rows.pop();
  }

  return rows;
}

// Convert parsed rows to JSON. With a header row, produces an array of objects
// keyed by header names. Duplicate headers get a _N suffix. Without a header,
// produces an array of arrays.
function rowsToObjectRecords(rows: string[][], hasHeader: boolean): unknown[] {
  if (rows.length === 0) return [];

  if (!hasHeader) {
    return rows;
  }

  // Rows wider than the header get column_N keys rather than losing cells.
  // A loop, not Math.max(...rows), which overflows the argument limit on
  // inputs with ~100k+ rows.
  let width = 0;
  for (const row of rows) width = Math.max(width, row.length);

  checkTableSize(rows.length - 1, width);

  // Explicit header names are reserved up front, so neither a generated
  // column_N nor a _N duplicate suffix can take a name a real column uses.
  const reserved = new Set(
    rows[0].map((cell) => cell.trim()).filter((cell) => cell.length > 0),
  );
  const used = new Set<string>();
  const nextSuffix = new Map<string, number>();
  const stableHeaders = Array.from({ length: width }, (_, index) => {
    const header = normalizeHeaderCell(rows[0][index] ?? "", index);
    const generated = !(rows[0][index] ?? "").trim();
    let name = header;
    let suffix = nextSuffix.get(header) ?? 2;
    // A real header keeps its own name; anything else must avoid reserved ones.
    while (
      used.has(name) ||
      ((generated || name !== header) && reserved.has(name))
    ) {
      name = `${header}_${suffix++}`;
    }
    nextSuffix.set(header, suffix);
    used.add(name);
    return name;
  });

  // Each JSON record repeats every header, including JSON escaping.
  if (JSON.stringify(stableHeaders).length * (rows.length - 1) > 8_000_000) {
    throw new Error(
      "Repeated JSON headers exceed 8,000,000 characters. Shorten the headers or convert fewer rows.",
    );
  }

  // Object.fromEntries keeps a "__proto__" header as an ordinary key.
  return rows
    .slice(1)
    .map((row) =>
      Object.fromEntries(
        stableHeaders.map((header, i) => [header, row[i] ?? ""]),
      ),
    );
}

function objectRecordsToRows(
  value: unknown,
  includeHeader: boolean,
): string[][] {
  if (!Array.isArray(value)) {
    throw new Error("JSON input must be an array of objects or arrays");
  }

  if (value.length === 0) return [];

  if (value.every(Array.isArray)) {
    // A row with no fields would be an empty line, which reads back as
    // nothing (or as one empty field): refuse it rather than lose it.
    const empty = value.findIndex((row) => (row as unknown[]).length === 0);
    if (empty !== -1) {
      throw new Error(
        `Row ${empty + 1} is an empty array: CSV cannot hold a row with no fields.`,
      );
    }
    return value.map((row) =>
      (row as unknown[]).map((cell) => stringifyCell(cell)),
    );
  }

  if (
    !value.every(
      (row) =>
        row !== null &&
        typeof row === "object" &&
        !Array.isArray(row) &&
        !isRawNumber(row),
    )
  ) {
    throw new Error("JSON array must contain only objects or only arrays");
  }

  const keySet = new Set<string>();
  for (const row of value as Array<Record<string, unknown>>) {
    for (const key of Object.keys(row)) {
      keySet.add(key);
    }
  }
  const keys = [...keySet];
  checkTableSize(value.length, keys.length);

  const rows: string[][] = [];
  if (includeHeader) {
    rows.push(keys);
  }
  for (const row of value as Array<Record<string, unknown>>) {
    rows.push(
      keys.map((key) =>
        Object.hasOwn(row, key) ? stringifyCell(row[key]) : "",
      ),
    );
  }

  return rows;
}

function stringifyRows(rows: string[][], delimiter: string): string {
  return rows
    .map((row) =>
      row.length === 1 && row[0] === ""
        ? '""'
        : row.map((field) => encodeField(field, delimiter)).join(delimiter),
    )
    .join("\n");
}

export function convertDelimitedToJson(
  input: string,
  options: DelimitedToJsonOptions,
): string {
  // Whitespace is data here: "\t" is a TSV row of two empty cells.
  if (!input) return "";

  const delimiter = delimiterFor(options.format);
  const rows = parseDelimitedRows(input.replace(/^\uFEFF/, ""), delimiter);
  const value = rowsToObjectRecords(rows, options.hasHeader);
  return JSON.stringify(value, null, options.indent);
}

export function convertJsonToDelimited(
  input: string,
  options: JsonToDelimitedOptions,
): string {
  if (!input.trim()) return "";

  const parsed = parseJsonPreservingNumbers(input);
  const rows = objectRecordsToRows(parsed, options.includeHeader);
  const delimiter = delimiterFor(options.format);
  return stringifyRows(rows, delimiter);
}
