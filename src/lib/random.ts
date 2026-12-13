// Shared cryptographic randomness for the generators (passwords, passphrases,
// Nano IDs). Every value comes from crypto.getRandomValues, never Math.random.

// Pre-filled CSPRNG buffer to amortize the cost of crypto.getRandomValues calls.
const randomPool = { buf: new Uint32Array(256), idx: 256 };

function getRandomUint32(): number {
  if (randomPool.idx >= randomPool.buf.length) {
    crypto.getRandomValues(randomPool.buf);
    randomPool.idx = 0;
  }
  const idx = randomPool.idx++;
  const value = randomPool.buf[idx];
  randomPool.buf[idx] = 0;
  return value;
}

/**
 * A uniformly random integer in [0, maxExclusive). Rejection sampling avoids
 * the modulo bias a plain `% maxExclusive` would add.
 */
export function randomInt(maxExclusive: number): number {
  if (!Number.isInteger(maxExclusive) || maxExclusive <= 0) {
    throw new Error("maxExclusive must be a positive integer");
  }
  if (maxExclusive > 0x100000000) {
    throw new Error("maxExclusive must be at most 2^32");
  }
  const UINT32_MAX_PLUS_ONE = 0x100000000;
  const limit = Math.floor(UINT32_MAX_PLUS_ONE / maxExclusive) * maxExclusive;

  let value = getRandomUint32();
  while (value >= limit) {
    value = getRandomUint32();
  }

  return value % maxExclusive;
}

/** A uniformly random element of a non-empty list or string. */
export function pickRandom<T>(items: ArrayLike<T>): T {
  if (items.length === 0) {
    throw new Error("Cannot pick from an empty list");
  }
  return items[randomInt(items.length)];
}

/** Fisher–Yates shuffle, in place. */
export function shuffleInPlace<T>(items: T[]): void {
  for (let i = items.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [items[i], items[j]] = [items[j], items[i]];
  }
}
