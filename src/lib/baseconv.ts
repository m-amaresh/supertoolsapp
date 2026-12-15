import { MAX_INPUT_SIZE } from "./constants";

export type NumberBase = "bin" | "oct" | "dec" | "hex";

export interface BaseConversionResult {
  bin: string;
  oct: string;
  dec: string;
  hex: string;
  error: string | null;
}

const PREFIX: Record<NumberBase, string> = {
  bin: "0b",
  oct: "0o",
  dec: "",
  hex: "0x",
};

const VALIDATION_PATTERNS: Record<NumberBase, RegExp> = {
  bin: /^[01]+$/,
  oct: /^[0-7]+$/,
  dec: /^[0-9]+$/,
  hex: /^[0-9a-fA-F]+$/,
};

const BASE_LABELS: Record<NumberBase, string> = {
  bin: "Binary",
  oct: "Octal",
  dec: "Decimal",
  hex: "Hexadecimal",
};

export { BASE_LABELS };

export function convertBase(
  input: string,
  fromBase: NumberBase,
): BaseConversionResult {
  const empty: BaseConversionResult = {
    bin: "",
    oct: "",
    dec: "",
    hex: "",
    error: null,
  };

  if (input.length > MAX_INPUT_SIZE)
    return { ...empty, error: "Input exceeds 1,000,000 characters." };
  const trimmed = input.trim();
  if (!trimmed) return empty;

  const negative = trimmed.startsWith("-");
  const unsigned = negative ? trimmed.slice(1) : trimmed;
  const prefix = PREFIX[fromBase];
  const digits =
    unsigned.slice(0, 2).toLowerCase() === prefix
      ? unsigned.slice(prefix.length)
      : unsigned;
  if (!VALIDATION_PATTERNS[fromBase].test(digits)) {
    return {
      ...empty,
      error: `Invalid ${BASE_LABELS[fromBase].toLowerCase()} number`,
    };
  }

  try {
    // Native parsing avoids repeatedly copying a growing BigInt for each digit.
    const absParsed = BigInt(prefix + digits);
    const sign = negative && absParsed !== 0n ? "-" : "";
    return {
      bin: sign + absParsed.toString(2),
      oct: sign + absParsed.toString(8),
      dec: sign + absParsed.toString(10),
      hex: sign + absParsed.toString(16).toUpperCase(),
      error: null,
    };
  } catch {
    return { ...empty, error: "Number too large or invalid" };
  }
}
