import { pickRandom, shuffleInPlace } from "./random";

export interface PasswordOptions {
  length: number;
  includeUppercase: boolean;
  includeLowercase: boolean;
  includeNumbers: boolean;
  includeSymbols: boolean;
  excludeSimilar: boolean;
  excludeChars: string;
}

const UPPERCASE = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
const LOWERCASE = "abcdefghijklmnopqrstuvwxyz";
const NUMBERS = "0123456789";
const SYMBOLS = "!@#$%^&*()-_=+[]{};:,.?/|~";
const SIMILAR_CHARS = "Il1O0o";

function uniqueChars(input: string): string {
  return [...new Set(input)].join("");
}

function filterExcluded(input: string, excluded: Set<string>): string {
  return [...input].filter((char) => !excluded.has(char)).join("");
}

function buildCharSets(options: PasswordOptions): string[] {
  const excluded = new Set(options.excludeChars.split(""));
  if (options.excludeSimilar) {
    for (const char of SIMILAR_CHARS) {
      excluded.add(char);
    }
  }

  const sets: string[] = [];
  if (options.includeUppercase) {
    sets.push(filterExcluded(UPPERCASE, excluded));
  }
  if (options.includeLowercase) {
    sets.push(filterExcluded(LOWERCASE, excluded));
  }
  if (options.includeNumbers) {
    sets.push(filterExcluded(NUMBERS, excluded));
  }
  if (options.includeSymbols) {
    sets.push(filterExcluded(SYMBOLS, excluded));
  }

  return sets;
}

export function passwordSettingsError(options: PasswordOptions): string | null {
  return validateSets(buildCharSets(options), options.length);
}

function validateSets(sets: string[], length: number): string | null {
  if (!sets.length) return "Select at least one character group.";
  if (sets.some((set) => !set.length))
    return "You excluded every character from a selected group. Allow at least one character or deselect that group.";
  if (!Number.isInteger(length) || length < sets.length || length > 512)
    return `Length must be a whole number between ${sets.length} and 512.`;
  return null;
}

// Generate a cryptographically random password. Guarantees at least one
// character from each selected set, fills the rest from the combined pool,
// then Fisher-Yates shuffles the result to eliminate positional bias.
export function generatePassword(options: PasswordOptions): string {
  return generatePasswords(options, 1)[0];
}

function drawPassword(length: number, sets: string[], pool: string): string {
  const passwordChars: string[] = [];

  // Guarantee at least one character from each selected set.
  for (const set of sets) {
    passwordChars.push(pickRandom(set));
  }

  for (let i = passwordChars.length; i < length; i++) {
    passwordChars.push(pickRandom(pool));
  }

  shuffleInPlace(passwordChars);
  return passwordChars.join("");
}

/** The most passwords one Generate makes. */
export const MAX_PASSWORD_COUNT = 200;

export function generatePasswords(
  options: PasswordOptions,
  count: number,
): string[] {
  if (!Number.isInteger(count) || count < 1 || count > MAX_PASSWORD_COUNT) {
    throw new Error(
      `Count must be an integer between 1 and ${MAX_PASSWORD_COUNT}`,
    );
  }
  const sets = buildCharSets(options);
  const error = validateSets(sets, options.length);
  if (error) throw new Error(error);
  const pool = uniqueChars(sets.join(""));
  return Array.from({ length: count }, () =>
    drawPassword(options.length, sets, pool),
  );
}

export function estimateEntropyBits(options: PasswordOptions): number {
  const sets = buildCharSets(options);
  if (validateSets(sets, options.length)) return 0;
  const poolSize = uniqueChars(sets.join("")).length;
  if (poolSize <= 1) return 0;

  // The generator guarantees one char from each set, then fills the rest from
  // the full pool. Account for the constrained picks honestly rather than
  // assuming every position is uniformly random from the full pool.
  let bits = 0;
  for (const set of sets) {
    bits += Math.log2(set.length);
  }
  bits += (options.length - sets.length) * Math.log2(poolSize);

  return bits;
}
