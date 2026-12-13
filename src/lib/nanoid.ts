import { pickRandom } from "./random";

/** The alphabets offered, keyed for the select. `urlSafe` is Nano ID's own. */
export const NANOID_ALPHABETS = {
  urlSafe: "useandom-26T198340PX75pxJACKVERYMINDBUSHWOLF_GQZbfghjklqvwyzrict",
  alphanumeric:
    "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz",
  lowercase: "0123456789abcdefghijklmnopqrstuvwxyz",
  hex: "0123456789abcdef",
  numbers: "0123456789",
} as const;

export type NanoidAlphabet = keyof typeof NANOID_ALPHABETS;

export const DEFAULT_NANOID_SIZE = 21;
export const MIN_NANOID_SIZE = 2;
export const MAX_NANOID_SIZE = 256;
export const MAX_NANOID_COUNT = 1000;

export interface NanoidOptions {
  size: number;
  alphabet: NanoidAlphabet;
}

/**
 * One Nano ID: `size` characters, each drawn uniformly from the alphabet with
 * crypto.getRandomValues (rejection sampling, so no modulo bias). With the
 * default URL-safe alphabet and size 21 it matches the `nanoid` package's
 * format and its 126 bits of randomness.
 */
export function generateNanoid(options: NanoidOptions): string {
  const { size } = options;
  if (
    !Number.isInteger(size) ||
    size < MIN_NANOID_SIZE ||
    size > MAX_NANOID_SIZE
  ) {
    throw new Error(
      `Size must be between ${MIN_NANOID_SIZE} and ${MAX_NANOID_SIZE}`,
    );
  }
  const alphabet = NANOID_ALPHABETS[options.alphabet];
  if (!alphabet) {
    throw new Error("Unknown alphabet");
  }
  let id = "";
  for (let i = 0; i < size; i++) {
    id += pickRandom(alphabet);
  }
  return id;
}

export function generateBulkNanoids(
  count: number,
  options: NanoidOptions,
): string[] {
  if (!Number.isInteger(count) || count < 1 || count > MAX_NANOID_COUNT) {
    throw new Error(`Count must be between 1 and ${MAX_NANOID_COUNT}`);
  }
  return Array.from({ length: count }, () => generateNanoid(options));
}

/** Bits of randomness in one ID: size × log2(alphabet length). */
export function nanoidEntropyBits(options: NanoidOptions): number {
  const alphabet = NANOID_ALPHABETS[options.alphabet];
  if (!alphabet) return 0;
  return options.size * Math.log2(alphabet.length);
}
