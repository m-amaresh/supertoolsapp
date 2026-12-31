/**
 * Time-based one-time passwords (RFC 6238), as authenticator apps make them.
 *
 * HOTP (RFC 4226) over HMAC from @noble/hashes, with the counter taken from the
 * current time. The secret never leaves the page.
 */

import { hmac } from "@noble/hashes/hmac.js";
import { sha1 } from "@noble/hashes/legacy.js";
import { sha256, sha512 } from "@noble/hashes/sha2.js";
import { decodeBase32Bytes } from "./base32";

export type TotpAlgorithm = "SHA-1" | "SHA-256" | "SHA-512";

export interface TotpSettings {
  algorithm: TotpAlgorithm;
  digits: 6 | 8;
  /** Seconds each code is valid for. */
  period: 30 | 60;
}

export const DEFAULT_TOTP: TotpSettings = {
  algorithm: "SHA-1",
  digits: 6,
  period: 30,
};

/**
 * Longest input the page reads, secret or otpauth:// link. Real secrets are
 * 16 to 103 characters and links a few hundred; anything longer is not one.
 */
export const MAX_TOTP_INPUT = 2048;

export type SecretResult =
  | {
      ok: true;
      key: Uint8Array;
      /** Set when the key's last character had bits that were ignored. */
      warning?: string;
    }
  | { ok: false; message: string };

const BASE32_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

/** Base32 lengths, modulo 8, that end part-way through a byte. */
const IMPOSSIBLE_REMAINDERS = new Set([1, 3, 6]);

/**
 * Decode a Base32 secret as authenticator apps accept it: spaces, hyphens,
 * padding and lowercase are all fine. Nothing else is changed: characters
 * outside the alphabet and lengths no encoder produces are refused, and
 * leftover bits in the last character are reported, not silently dropped.
 */
export function decodeSecret(secret: string): SecretResult {
  if (secret.length > MAX_TOTP_INPUT) return tooLong();
  let cleaned = secret.replace(/[\s-]+/g, "");
  // Trailing padding, by a plain scan: a pattern anchored at the end is
  // retried from every "=" in a long run of them.
  let end = cleaned.length;
  while (end > 0 && cleaned[end - 1] === "=") end--;
  cleaned = cleaned.slice(0, end);
  if (cleaned === "") return { ok: false, message: "Enter a secret key." };
  // Checked before changing case, so a character that only becomes valid
  // when uppercased (ß -> SS) is still refused.
  if (!/^[A-Za-z2-7]+$/.test(cleaned)) {
    return {
      ok: false,
      message:
        "A secret key uses only the letters A–Z and the digits 2–7 (Base32).",
    };
  }
  const symbols = cleaned.toUpperCase();
  const remainder = symbols.length % 8;
  if (IMPOSSIBLE_REMAINDERS.has(remainder)) {
    return {
      ok: false,
      message: `A Base32 key cannot be ${symbols.length} characters long: it would end part-way through a byte. Check for a missing or extra character.`,
    };
  }

  // The last character carries `spare` bits past the final whole byte.
  const spare = (symbols.length * 5) % 8;
  const last = BASE32_ALPHABET.indexOf(symbols[symbols.length - 1]);
  const leftover = last & ((1 << spare) - 1);
  let warning: string | undefined;
  let canonical = symbols;
  if (leftover !== 0) {
    // Authenticator apps ignore them; do the same, and say so.
    canonical =
      symbols.slice(0, -1) + BASE32_ALPHABET[last & ~((1 << spare) - 1)];
    warning = `The last character, ${symbols[symbols.length - 1]}, ends with ${spare === 1 ? "a bit" : `${spare} bits`} past the key's last byte. ${spare === 1 ? "It is" : "They are"} ignored, as authenticator apps do, so check the key was copied completely.`;
  }
  try {
    const key = decodeBase32Bytes(canonical);
    if (key.length === 0) {
      return { ok: false, message: "The secret key is too short." };
    }
    return warning ? { ok: true, key, warning } : { ok: true, key };
  } catch {
    return { ok: false, message: "That secret key is not valid Base32." };
  }
}

function tooLong(): { ok: false; message: string } {
  return {
    ok: false,
    message: `Enter a secret key or otpauth:// link of ${MAX_TOTP_INPUT.toLocaleString("en-US")} characters or fewer.`,
  };
}

export type OtpauthResult =
  | {
      ok: true;
      secret: string;
      settings: TotpSettings;
      issuer: string | null;
      account: string | null;
    }
  | { ok: false; message: string };

/**
 * Read an `otpauth://totp/...` URI, the text inside an authenticator QR code.
 * Settings the URI leaves out take the standard defaults.
 */
export function parseOtpauthUri(uri: string): OtpauthResult {
  if (uri.length > MAX_TOTP_INPUT) return tooLong();
  let url: URL;
  try {
    url = new URL(uri.trim());
  } catch {
    return { ok: false, message: "That is not a valid otpauth:// link." };
  }
  if (url.protocol !== "otpauth:") {
    return { ok: false, message: "That is not a valid otpauth:// link." };
  }
  if (url.hostname.toLowerCase() === "hotp") {
    return {
      ok: false,
      message:
        "This is a counter-based (HOTP) link. Only time-based (TOTP) codes are supported.",
    };
  }
  if (url.hostname.toLowerCase() !== "totp")
    return {
      ok: false,
      message: "Unknown link type. Use an otpauth://totp/ link.",
    };
  for (const name of ["secret", "algorithm", "digits", "period", "issuer"]) {
    if (url.searchParams.getAll(name).length > 1)
      return {
        ok: false,
        message: `The link contains more than one ${name} parameter.`,
      };
  }
  const secret = url.searchParams.get("secret");
  if (!secret) return { ok: false, message: "The link has no secret." };

  const algorithmParam = (url.searchParams.get("algorithm") ?? "SHA1")
    .toUpperCase()
    .replace(/^SHA-/, "SHA");
  const algorithm = (
    { SHA1: "SHA-1", SHA256: "SHA-256", SHA512: "SHA-512" } as const
  )[algorithmParam as "SHA1" | "SHA256" | "SHA512"];
  if (!algorithm) {
    return { ok: false, message: `Unsupported algorithm: ${algorithmParam}.` };
  }
  const digits = url.searchParams.get("digits") ?? "6";
  if (digits !== "6" && digits !== "8") {
    return { ok: false, message: "Only 6- and 8-digit codes are supported." };
  }
  const period = url.searchParams.get("period") ?? "30";
  if (period !== "30" && period !== "60") {
    return {
      ok: false,
      message: "Only 30- and 60-second codes are supported.",
    };
  }

  let label: string;
  try {
    label = decodeURIComponent(url.pathname.replace(/^\/+/, ""));
  } catch {
    return {
      ok: false,
      message:
        "The link's account name has a broken % escape, so it is not a valid otpauth:// link.",
    };
  }
  const [labelIssuer, labelAccount] = label.includes(":")
    ? label.split(/:(.*)/s, 2)
    : [null, label];
  return {
    ok: true,
    secret,
    settings: {
      algorithm,
      digits: digits === "6" ? 6 : 8,
      period: period === "30" ? 30 : 60,
    },
    issuer: url.searchParams.get("issuer") ?? labelIssuer ?? null,
    account: labelAccount?.trim() || null,
  };
}

const HASHES = { "SHA-1": sha1, "SHA-256": sha256, "SHA-512": sha512 };

/** One HOTP value (RFC 4226) for a counter. */
export function hotp(
  key: Uint8Array,
  counter: number,
  digits: number,
  algorithm: TotpAlgorithm,
): string {
  const message = new Uint8Array(8);
  // Counters stay far below 2^53, so split into two 32-bit halves.
  new DataView(message.buffer).setUint32(0, Math.floor(counter / 2 ** 32));
  new DataView(message.buffer).setUint32(4, counter >>> 0);
  const mac = hmac(HASHES[algorithm], key, message);
  const offset = mac[mac.length - 1] & 0x0f;
  const binary =
    ((mac[offset] & 0x7f) << 24) |
    (mac[offset + 1] << 16) |
    (mac[offset + 2] << 8) |
    mac[offset + 3];
  return String(binary % 10 ** digits).padStart(digits, "0");
}

/** The time step a moment falls in. */
export function totpCounter(timeMs: number, period: number): number {
  return Math.floor(timeMs / 1000 / period);
}

/** Whole seconds until the code for `timeMs` changes (1 to period). */
export function secondsRemaining(timeMs: number, period: number): number {
  return period - (Math.floor(timeMs / 1000) % period);
}

/** The code valid at `timeMs`. */
export function totp(
  key: Uint8Array,
  timeMs: number,
  settings: TotpSettings,
): string {
  return hotp(
    key,
    totpCounter(timeMs, settings.period),
    settings.digits,
    settings.algorithm,
  );
}

/** "123 456" / "1234 5678", grouped as authenticator apps show it. */
export function groupCode(code: string): string {
  const half = code.length / 2;
  return `${code.slice(0, half)} ${code.slice(half)}`;
}
