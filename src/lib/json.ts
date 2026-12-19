// TypeScript's JSON declarations still omit the source-text APIs.
const json = JSON as JSON & {
  rawJSON?: (token: string) => object;
  isRawJSON?: (value: unknown) => boolean;
};

export function isRawNumber(value: unknown): boolean {
  return json.isRawJSON?.(value) ?? false;
}

// A JSON number may have rounded or overflowed by the time the reviver runs.
// Only use the parser's original token, never a user-supplied string property.
export function parseJsonPreservingNumbers(input: string): unknown {
  return JSON.parse(
    input,
    (_key: string, value: unknown, context?: { source?: string }) => {
      if (typeof value !== "number") return value;
      if (context?.source && json.rawJSON) return json.rawJSON(context.source);
      if (Number.isSafeInteger(value) && !Object.is(value, -0)) return value;
      throw new Error(
        "This browser cannot preserve JSON numbers. Update it to convert numeric data.",
      );
    },
  );
}

export function jsonInteger(value: bigint): number | object {
  const numeric = Number(value);
  if (Number.isSafeInteger(numeric)) return numeric;
  if (json.rawJSON) return json.rawJSON(value.toString());
  throw new Error("This browser cannot preserve large integers in JSON.");
}

export interface JsonValidationResult {
  valid: boolean;
  error?: {
    message: string;
    line?: number;
    column?: number;
  };
  parsed?: unknown;
}

// Parse JSON and extract error position as line/column.
// V8 (Chrome/Edge/Node): "at position N" — derive line/col from char offset.
// Firefox: "at line N column M" — read directly.
// Safari: no position info — raw message only.
export function validateJson(
  input: string,
  preserveNumbers = false,
): JsonValidationResult {
  if (!input.trim()) {
    return { valid: true };
  }

  try {
    const parsed = preserveNumbers
      ? parseJsonPreservingNumbers(input)
      : JSON.parse(input);
    return { valid: true, parsed };
  } catch (e) {
    const error = e as SyntaxError;

    let line: number | undefined;
    let column: number | undefined;

    // V8: "Unexpected token x at position 12"
    const v8Match = error.message.match(/at position (\d+)/);
    if (v8Match) {
      const position = parseInt(v8Match[1], 10);
      const lines = input.substring(0, position).split("\n");
      line = lines.length;
      column = lines[lines.length - 1].length + 1;
    } else {
      // Firefox: "JSON.parse: unexpected character at line 3 column 5 of the JSON data"
      const ffMatch = error.message.match(/at line (\d+) column (\d+)/);
      if (ffMatch) {
        line = parseInt(ffMatch[1], 10);
        column = parseInt(ffMatch[2], 10);
      }
    }

    return {
      valid: false,
      error: {
        message:
          error instanceof RangeError
            ? "JSON is nested too deeply."
            : error.message,
        line,
        column,
      },
    };
  }
}

export interface FormattedJson {
  output?: string;
  error?: JsonValidationResult["error"];
}

/** Check before sorting or stringifying. A small document can expand to
 * hundreds of megabytes through indentation or repeated YAML aliases. */
export function checkJsonTree(value: unknown, indent: number | string) {
  const ancestors = new Set<object>();
  const width = typeof indent === "string" ? indent.length : indent;
  let budget = 16_000_000;
  function visit(node: unknown, depth: number) {
    if (depth > 256) throw new Error("Nesting exceeds 256 levels.");
    budget -= 1 + width * depth + (typeof node === "string" ? node.length : 0);
    if (budget < 0)
      throw new Error(
        "Expanded data and indentation exceed the formatting limit. Use a smaller document or less indentation.",
      );
    if (typeof node === "number" && !Number.isFinite(node))
      throw new Error("JSON cannot represent non-finite numbers.");
    if (node === null || typeof node !== "object" || isRawNumber(node)) return;
    if (ancestors.has(node))
      throw new Error("JSON cannot represent cyclic references.");
    ancestors.add(node);
    for (const [key, child] of Object.entries(node)) {
      budget -= key.length + 1;
      visit(child, depth + 1);
    }
    ancestors.delete(node);
  }
  visit(value, 0);
}

export function formatJson(
  input: string,
  indent: number | string,
  sortKeys: boolean,
): FormattedJson {
  if (!input.trim()) return {};
  const validation = validateJson(input, true);
  if (!validation.valid) return { error: validation.error };
  try {
    checkJsonTree(validation.parsed, indent);
    return {
      output: sortKeys
        ? stringifySortedJson(validation.parsed, indent)
        : JSON.stringify(validation.parsed, null, indent),
    };
  } catch (error) {
    return {
      error: {
        message:
          error instanceof Error ? error.message : "Could not format JSON.",
      },
    };
  }
}

export function shouldShowValidJsonStatus(args: {
  input: string;
  hasError: boolean;
  oversized: boolean;
}): boolean {
  return args.input.trim().length > 0 && !args.hasError && !args.oversized;
}

/**
 * JSON text with every object's keys in alphabetical (UTF-16) order, laid
 * out exactly as JSON.stringify(value, replacer, indent) would. A sorted
 * plain object cannot do this: JavaScript always lists integer-like keys
 * ("2", "10") first, in numeric order. `replacer` is called like
 * JSON.stringify's, with each key and value.
 */
export function stringifySortedJson(
  value: unknown,
  indent: number | string,
  replacer?: (key: string, value: unknown) => unknown,
): string {
  const gap =
    typeof indent === "number"
      ? " ".repeat(Math.min(10, Math.max(0, Math.floor(indent))))
      : indent.slice(0, 10);

  function serialize(
    key: string,
    raw: unknown,
    outer: string,
  ): string | undefined {
    let node = raw;
    if (
      node !== null &&
      typeof node === "object" &&
      !isRawNumber(node) &&
      typeof (node as { toJSON?: unknown }).toJSON === "function"
    ) {
      node = (node as { toJSON: (key: string) => unknown }).toJSON(key);
    }
    if (replacer) node = replacer(key, node);
    if (node === null || typeof node !== "object" || isRawNumber(node)) {
      // Primitives and raw number tokens: JSON.stringify's own output
      // (undefined for functions and undefined, a TypeError for bigint).
      return JSON.stringify(node);
    }
    const inner = outer + gap;
    const open = gap ? `\n${inner}` : "";
    const close = gap ? `\n${outer}` : "";
    const separator = gap ? `,\n${inner}` : ",";
    if (Array.isArray(node)) {
      if (node.length === 0) return "[]";
      const items = node.map(
        (item, index) => serialize(String(index), item, inner) ?? "null",
      );
      return `[${open}${items.join(separator)}${close}]`;
    }
    const record = node as Record<string, unknown>;
    const members: string[] = [];
    for (const name of Object.keys(record).sort()) {
      const text = serialize(name, record[name], inner);
      if (text !== undefined) {
        members.push(`${JSON.stringify(name)}:${gap ? " " : ""}${text}`);
      }
    }
    if (members.length === 0) return "{}";
    return `{${open}${members.join(separator)}${close}}`;
  }

  return serialize("", value, "") ?? "undefined";
}

// Recursively sort object keys alphabetically. Arrays are traversed but
// their element order is preserved (only object keys within are sorted).
export function sortJsonKeys(obj: unknown): unknown {
  if (isRawNumber(obj)) return obj;
  if (Array.isArray(obj)) {
    return obj.map(sortJsonKeys);
  }
  if (obj !== null && typeof obj === "object") {
    // Object.fromEntries defines own properties, so a "__proto__" key from
    // JSON.parse stays a key instead of becoming a prototype assignment.
    const record = obj as Record<string, unknown>;
    return Object.fromEntries(
      Object.keys(record)
        .sort()
        .map((key) => [key, sortJsonKeys(record[key])]),
    );
  }
  return obj;
}
