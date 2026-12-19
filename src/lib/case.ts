export type CaseType =
  | "camel"
  | "snake"
  | "pascal"
  | "kebab"
  | "upper"
  | "lower"
  | "title"
  | "constant";

export interface CaseOption {
  value: CaseType;
  label: string;
  example: string;
}

export const caseOptions: CaseOption[] = [
  { value: "camel", label: "camelCase", example: "myVariableName" },
  { value: "pascal", label: "PascalCase", example: "MyVariableName" },
  { value: "snake", label: "snake_case", example: "my_variable_name" },
  { value: "kebab", label: "kebab-case", example: "my-variable-name" },
  { value: "constant", label: "CONSTANT_CASE", example: "MY_VARIABLE_NAME" },
  { value: "upper", label: "UPPERCASE", example: "MY VARIABLE NAME" },
  { value: "lower", label: "lowercase", example: "my variable name" },
  { value: "title", label: "Title Case", example: "My Variable Name" },
];

// Split input into words by detecting boundaries in any naming convention,
// in any script with case (Latin with accents, Greek, Cyrillic, Deseret…):
// 1. Split before an uppercase letter after a lowercase letter or digit
//    (camelCase → camel Case, caféPrice → café Price). Combining marks
//    stay with the letter they follow.
// 2. Split inside runs of capitals (XMLParser → XML Parser)
// 3. Treat common separators (_-./\) as word boundaries
function splitIntoWords(input: string): string[] {
  return input
    .replace(/([\p{Ll}\p{N}]\p{M}*)(\p{Lu})/gu, "$1 $2")
    .replace(/(\p{Lu}\p{M}*)(\p{Lu}\p{M}*\p{Ll})/gu, "$1 $2")
    .replace(/[_\-./\\]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .split(" ")
    .filter((w) => w.length > 0);
}

// Uppercase the first code point, not the first UTF-16 unit, so a letter
// outside the Basic Multilingual Plane (𐐨 → 𐐀) is capitalized too.
function capitalize(word: string): string {
  if (!word) return word;
  const first = String.fromCodePoint(word.codePointAt(0) ?? 0);
  return first.toUpperCase() + word.slice(first.length).toLowerCase();
}

function convertCase(input: string, targetCase: CaseType): string {
  if (targetCase === "upper") return input.toUpperCase();
  if (targetCase === "lower") return input.toLowerCase();

  if (targetCase === "title") {
    return input.replace(/\S+/g, (word) => capitalize(word));
  }

  const words = splitIntoWords(input);
  if (words.length === 0) return input;

  switch (targetCase) {
    case "camel":
      return words
        .map((w, i) => (i === 0 ? w.toLowerCase() : capitalize(w)))
        .join("");
    case "pascal":
      return words.map((w) => capitalize(w)).join("");
    case "snake":
      return words.map((w) => w.toLowerCase()).join("_");
    case "kebab":
      return words.map((w) => w.toLowerCase()).join("-");
    case "constant":
      return words.map((w) => w.toUpperCase()).join("_");
    default:
      return input;
  }
}

// Convert each line independently for multi-line input
export function convertCaseMultiline(
  input: string,
  targetCase: CaseType,
): string {
  return input
    .split(/(\r\n|\r|\n)/)
    .map((line) => (line.trim() ? convertCase(line, targetCase) : line))
    .join("");
}
