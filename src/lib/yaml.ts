import { checkJsonTree, jsonInteger, stringifySortedJson } from "./json";

export interface YamlError {
  message: string;
  line?: number;
  column?: number;
}

export interface YamlConversion {
  output?: string;
  error?: YamlError;
}

/** A node JSON cannot hold faithfully, with where it starts. */
class YamlProjectionError extends Error {
  constructor(
    message: string,
    readonly line: number,
    readonly column: number,
  ) {
    super(message);
    this.name = "YamlProjectionError";
  }
}

function toYamlError(error: unknown): YamlError {
  if (error instanceof YamlProjectionError) {
    return { message: error.message, line: error.line, column: error.column };
  }
  if (!(error instanceof Error)) {
    return { message: "Failed to process YAML" };
  }

  const yamlError = error as Error & {
    linePos?: Array<{ line: number; col: number }>;
  };
  const position = yamlError.linePos?.[0];

  return {
    message: yamlError.message,
    line: position?.line,
    column: position?.col,
  };
}

// Lazy-load the yaml package so it's only fetched when a YAML tool is used.
let yamlModulePromise: Promise<typeof import("yaml")> | null = null;

async function getYamlModule() {
  if (!yamlModulePromise) {
    yamlModulePromise = import("yaml").catch((err) => {
      yamlModulePromise = null;
      throw err;
    });
  }
  return yamlModulePromise;
}

export async function convertJsonToYaml(
  input: string,
  sortKeys: boolean,
): Promise<YamlConversion> {
  if (!input.trim()) {
    return {};
  }

  try {
    const { stringify } = await getYamlModule();
    // YAML's serializer handles bigint natively. Decimal and exponent
    // notation use the YAML library's ordinary floating-point semantics.
    const parsed = JSON.parse(
      input,
      (_key: string, value: unknown, context?: { source?: string }) => {
        if (typeof value !== "number" || Number.isSafeInteger(value))
          return value;
        if (context?.source && /^-?\d+$/.test(context.source))
          return BigInt(context.source);
        if (!context?.source && Number.isInteger(value))
          throw new Error("This browser cannot preserve large JSON integers.");
        return value;
      },
    );
    checkJsonTree(parsed, 2);
    // The serializer sorts each map's entries by key as strings; a sorted
    // plain object would still list integer-like keys first.
    return { output: stringify(parsed, { sortMapEntries: sortKeys }) };
  } catch (error) {
    if (error instanceof Error) {
      return { error: { message: error.message } };
    }
    return { error: { message: "Failed to parse JSON input" } };
  }
}

/** Tags whose JavaScript value JSON.stringify cannot see or keep. */
const UNSUPPORTED_TAGS: Record<string, string> = {
  "tag:yaml.org,2002:set": "!!set",
  "tag:yaml.org,2002:omap": "!!omap",
  "tag:yaml.org,2002:binary": "!!binary",
};

type YamlModule = typeof import("yaml");
type YamlDocument = ReturnType<YamlModule["parseDocument"]>;

/**
 * Walks the parsed document before it becomes JavaScript and refuses what
 * the conversion would lose without a word: sets, ordered maps and binary
 * (they stringify to {} or a Buffer), keys that are lists or maps, and
 * distinct YAML keys that become one JSON key (1 and "1", null and "").
 * Aliased values are checked where their anchor is defined.
 */
function checkJsonProjection(
  yaml: YamlModule,
  doc: YamlDocument,
  input: string,
) {
  const { isAlias, isMap, isScalar, isSeq } = yaml;
  const offset = (node: { range?: unknown } | null | undefined) =>
    (node?.range as [number, number, number] | undefined)?.[0] ?? 0;
  // Lines are counted only for the error message: counting them for every
  // key made a long list of small maps quadratic.
  const position = (node: { range?: unknown } | null | undefined) => {
    const before = input.slice(0, offset(node)).split("\n");
    return { line: before.length, column: (before.at(-1)?.length ?? 0) + 1 };
  };
  const lineAt = (at: number) => input.slice(0, at).split("\n").length;
  const fail = (
    message: string,
    node: { range?: unknown } | null | undefined,
  ): never => {
    const { line, column } = position(node);
    throw new YamlProjectionError(message, line, column);
  };

  function visit(node: unknown, depth: number): void {
    if (depth > 256) throw new Error("Nesting exceeds 256 levels.");
    if (!node || isAlias(node)) return;
    const tag = (node as { tag?: string }).tag;
    if (tag && UNSUPPORTED_TAGS[tag]) {
      const name = UNSUPPORTED_TAGS[tag];
      fail(
        `JSON has no equivalent of ${name} (line ${position(node as { range?: unknown }).line}). Rewrite it as a list or a map.`,
        node as { range?: unknown },
      );
    }
    if (isSeq(node)) {
      for (const item of node.items) visit(item, depth + 1);
      return;
    }
    if (!isMap(node)) return;
    const seen = new Map<string, number>();
    for (const pair of node.items) {
      const keyNode = isAlias(pair.key) ? pair.key.resolve(doc) : pair.key;
      let name: string;
      if (keyNode == null) {
        name = "";
      } else if (isScalar(keyNode)) {
        const value = keyNode.value;
        if (value !== null && typeof value === "object") {
          fail(
            "JSON keys are strings: this key has a type JSON cannot name.",
            keyNode,
          );
        }
        name = value === null ? "" : String(value);
      } else {
        name = fail(
          "JSON keys are strings: a list or map cannot be a key.",
          keyNode as { range?: unknown },
        );
      }
      const keyNodeAt = (pair.key ?? pair.value) as { range?: unknown };
      const earlier = seen.get(name);
      if (earlier !== undefined) {
        fail(
          `Keys on lines ${lineAt(earlier)} and ${position(keyNodeAt).line} both become ${JSON.stringify(name)} in JSON.`,
          keyNodeAt,
        );
      }
      seen.set(name, offset(keyNodeAt));
      visit(pair.value, depth + 1);
    }
  }
  visit(doc.contents, 0);
}

export async function convertYamlToJson(
  input: string,
  indent: number | string,
  sortKeys: boolean,
): Promise<YamlConversion> {
  if (!input.trim()) {
    return {};
  }

  try {
    const yaml = await getYamlModule();
    // What yaml.parse does, with a check of the nodes before toJS.
    const doc = yaml.parseDocument(input, {
      logLevel: "error",
      intAsBigInt: true,
    });
    if (doc.errors.length > 0) throw doc.errors[0];
    checkJsonProjection(yaml, doc, input);
    const parsed: unknown = doc.toJS({ maxAliasCount: 100 });
    checkJsonTree(parsed, indent);
    const replacer = (_key: string, item: unknown) =>
      typeof item === "bigint" ? jsonInteger(item) : item;
    return {
      output: sortKeys
        ? stringifySortedJson(parsed, indent, replacer)
        : JSON.stringify(parsed, replacer, indent),
    };
  } catch (error) {
    return { error: toYamlError(error) };
  }
}
