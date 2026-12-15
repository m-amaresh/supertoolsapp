import { checkJsonTree, jsonInteger, sortJsonKeys } from "./json";

export interface YamlError {
  message: string;
  line?: number;
  column?: number;
}

export interface YamlConversion {
  output?: string;
  error?: YamlError;
}

function toYamlError(error: unknown): YamlError {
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
    const value = sortKeys ? sortJsonKeys(parsed) : parsed;
    return { output: stringify(value) };
  } catch (error) {
    if (error instanceof Error) {
      return { error: { message: error.message } };
    }
    return { error: { message: "Failed to parse JSON input" } };
  }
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
    const { parse } = await getYamlModule();
    const parsed = parse(input, {
      logLevel: "error",
      maxAliasCount: 100,
      intAsBigInt: true,
    });
    checkJsonTree(parsed, indent);
    const value = sortKeys ? sortJsonKeys(parsed) : parsed;
    return {
      output: JSON.stringify(
        value,
        (_key, item) => (typeof item === "bigint" ? jsonInteger(item) : item),
        indent,
      ),
    };
  } catch (error) {
    return { error: toYamlError(error) };
  }
}
