export type LineSort =
  | "none"
  | "asc"
  | "desc"
  | "natural"
  | "shortest"
  | "longest";

export interface LineOptions {
  sort: LineSort;
  removeDuplicates: boolean;
  removeEmpty: boolean;
  trim: boolean;
  reverse: boolean;
  /** Duplicates and alphabetical order ignore case. */
  ignoreCase: boolean;
}

export interface LineResult {
  output: string;
  inputLines: number;
  outputLines: number;
  duplicatesRemoved: number;
  emptyRemoved: number;
}

export const DEFAULT_LINE_OPTIONS: LineOptions = {
  sort: "none",
  removeDuplicates: false,
  removeEmpty: false,
  trim: false,
  reverse: false,
  ignoreCase: false,
};

/** Splits on \n, \r\n and lone \r. A single trailing newline is not a line. */
export function splitLines(text: string): string[] {
  if (text === "") return [];
  const lines = text.split(/\r\n|\r|\n/);
  if (lines.length > 1 && lines[lines.length - 1] === "") lines.pop();
  return lines;
}

/**
 * Apply the options in a fixed, documented order: trim → remove empty →
 * remove duplicates (the first occurrence stays) → sort → reverse. Sorting is
 * stable, so lines that compare equal keep their order.
 */
export function processLines(text: string, options: LineOptions): LineResult {
  const original = splitLines(text);
  let lines = options.trim ? original.map((line) => line.trim()) : original;

  let emptyRemoved = 0;
  if (options.removeEmpty) {
    const kept = lines.filter((line) => line.trim() !== "");
    emptyRemoved = lines.length - kept.length;
    lines = kept;
  }

  let duplicatesRemoved = 0;
  if (options.removeDuplicates) {
    const seen = new Set<string>();
    const kept: string[] = [];
    for (const line of lines) {
      const key = options.ignoreCase ? line.toLowerCase() : line;
      if (seen.has(key)) continue;
      seen.add(key);
      kept.push(line);
    }
    duplicatesRemoved = lines.length - kept.length;
    lines = kept;
  }

  if (options.sort !== "none") {
    lines = sortLines(lines, options.sort, options.ignoreCase);
  }
  if (options.reverse) {
    lines = [...lines].reverse();
  }

  // One trailing newline ends the text rather than adding a line (see
  // splitLines), so an empty last line needs one more to read back.
  const output =
    lines.length > 0 && lines[lines.length - 1] === ""
      ? `${lines.join("\n")}\n`
      : lines.join("\n");
  return {
    output,
    inputLines: original.length,
    outputLines: lines.length,
    duplicatesRemoved,
    emptyRemoved,
  };
}

function sortLines(lines: string[], sort: LineSort, ignoreCase: boolean) {
  const collator = new Intl.Collator("en", {
    numeric: sort === "natural",
    // "accent" ignores case only; "variant" orders by case as well.
    sensitivity: ignoreCase ? "accent" : "variant",
    caseFirst: ignoreCase ? "false" : "upper",
  });
  const sorted = [...lines];
  switch (sort) {
    case "asc":
    case "natural":
      return sorted.sort(collator.compare);
    case "desc":
      return sorted.sort((a, b) => collator.compare(b, a));
    case "shortest":
      return sorted.sort((a, b) => [...a].length - [...b].length);
    case "longest":
      return sorted.sort((a, b) => [...b].length - [...a].length);
    default:
      return sorted;
  }
}
