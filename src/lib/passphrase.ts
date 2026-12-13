import { pickRandom, randomInt } from "./random";

export interface PassphraseOptions {
  words: number;
  separator: string;
  capitalize: boolean;
  includeNumber: boolean;
}

export const MIN_PASSPHRASE_WORDS = 3;
export const MAX_PASSPHRASE_WORDS = 12;
export const EFF_WORDLIST_SIZE = 7776;

let wordlistPromise: Promise<readonly string[]> | null = null;

/**
 * The EFF large wordlist, fetched as its own chunk the first time it is asked
 * for, then cached. A failed load is not cached, so a retry can succeed.
 */
export function loadEffWordlist(): Promise<readonly string[]> {
  if (!wordlistPromise) {
    wordlistPromise = import("./wordlists/eff-large")
      .then(({ EFF_LARGE_WORDLIST }) => {
        const words = EFF_LARGE_WORDLIST.split(" ");
        if (new Set(words).size !== EFF_WORDLIST_SIZE) {
          throw new Error("Wordlist is damaged");
        }
        return Object.freeze(words);
      })
      .catch((error: unknown) => {
        wordlistPromise = null;
        throw error;
      });
  }
  return wordlistPromise;
}

function validate(options: PassphraseOptions, wordlist: readonly string[]) {
  if (
    !Number.isInteger(options.words) ||
    options.words < MIN_PASSPHRASE_WORDS ||
    options.words > MAX_PASSPHRASE_WORDS
  ) {
    throw new Error(
      `Word count must be between ${MIN_PASSPHRASE_WORDS} and ${MAX_PASSPHRASE_WORDS}`,
    );
  }
  if (wordlist.length < 2) {
    throw new Error("Wordlist must contain at least two words");
  }
}

function capitalizeWord(word: string): string {
  return word.charAt(0).toUpperCase() + word.slice(1);
}

/**
 * A passphrase of independently, uniformly chosen words. With
 * `includeNumber`, one random digit is appended to one randomly chosen word.
 * Capitalising every word adds readability, not entropy.
 */
export function generatePassphrase(
  options: PassphraseOptions,
  wordlist: readonly string[],
): string {
  validate(options, wordlist);
  const words = Array.from({ length: options.words }, () =>
    pickRandom(wordlist),
  );
  const shaped = options.capitalize ? words.map(capitalizeWord) : words;
  if (options.includeNumber) {
    const index = randomInt(shaped.length);
    shaped[index] = `${shaped[index]}${randomInt(10)}`;
  }
  return shaped.join(options.separator);
}

export function generatePassphrases(
  options: PassphraseOptions,
  wordlist: readonly string[],
  count: number,
): string[] {
  if (!Number.isInteger(count) || count < 1 || count > 200) {
    throw new Error("Count must be an integer between 1 and 200");
  }
  return Array.from({ length: count }, () =>
    generatePassphrase(options, wordlist),
  );
}

/**
 * Entropy of the generator, assuming the attacker knows the wordlist and every
 * setting: log2(listSize) per word, plus, for the number, log2(10) for the
 * digit and log2(words) for which word carries it. Capitalisation and the
 * separator are fixed by the settings, so they add nothing.
 */
export function estimatePassphraseEntropyBits(
  options: PassphraseOptions,
  wordlistSize: number = EFF_WORDLIST_SIZE,
): number {
  if (wordlistSize < 2 || options.words < 1) return 0;
  let bits = options.words * Math.log2(wordlistSize);
  if (options.includeNumber) {
    bits += Math.log2(10) + Math.log2(options.words);
  }
  return bits;
}
