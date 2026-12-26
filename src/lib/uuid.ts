export interface UuidOptions {
  uppercase: boolean;
  hyphens: boolean;
  braces: boolean;
}

/** The versions offered: 4 is all random, 7 starts with the time (RFC 9562). */
export type UuidVersion = 4 | 7;

/** Set the version and variant bits, then write the 16 bytes as a UUID. */
function toUuid(bytes: Uint8Array, version: UuidVersion): string {
  // The version is the high half of byte 6.
  bytes[6] = (bytes[6] & 0x0f) | (version << 4);
  // The variant is 10 in the top bits of byte 8.
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join(
    "",
  );
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

// Generate a UUID v4 using the Web Crypto API. Falls back to manual
// construction when crypto.randomUUID is unavailable (e.g. non-secure contexts).
export function generateUuid(): string {
  if (typeof crypto !== "undefined" && crypto.randomUUID) {
    return crypto.randomUUID();
  }
  return toUuid(crypto.getRandomValues(new Uint8Array(16)), 4);
}

/**
 * A UUID v7: 48 bits of Unix time in milliseconds, then 74 random bits.
 * `now` is when it is made; tests pass a fixed one.
 */
export function generateUuidV7(now = Date.now()): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  let rest = now;
  for (let i = 5; i >= 0; i--) {
    // Not bit shifts: those are 32-bit, and the time needs 41 bits.
    bytes[i] = rest % 256;
    rest = Math.floor(rest / 256);
  }
  return toUuid(bytes, 7);
}

export function formatUuid(uuid: string, options: UuidOptions): string {
  let result = uuid;

  if (!options.hyphens) {
    result = result.replace(/-/g, "");
  }

  if (options.uppercase) {
    result = result.toUpperCase();
  }

  if (options.braces) {
    result = `{${result}}`;
  }

  return result;
}

/** The most UUIDs one Generate makes. */
export const MAX_UUID_COUNT = 1000;

export function generateBulkUuids(
  count: number,
  options: UuidOptions,
  version: UuidVersion = 4,
): string[] {
  const safeCount = Math.min(Math.max(1, count), MAX_UUID_COUNT);
  let uuids: string[];
  if (version === 7) {
    // One batch shares one millisecond, so its order would be random. Sorting
    // the batch keeps every random bit and lists the IDs in the order a
    // database will.
    const now = Date.now();
    uuids = Array.from({ length: safeCount }, () => generateUuidV7(now)).sort();
  } else {
    uuids = Array.from({ length: safeCount }, generateUuid);
  }
  return uuids.map((uuid) => formatUuid(uuid, options));
}
