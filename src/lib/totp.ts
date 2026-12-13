/**
 * Time-based one-time passwords (RFC 6238), as authenticator apps make them.
 *
 * HOTP (RFC 4226) over HMAC from Web Crypto, with the counter taken from the
 * current time. The secret never leaves the page.
 */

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

export type SecretResult =
  | { ok: true; key: Uint8Array }
  | { ok: false; message: string };

/**
 * Decode a Base32 secret as authenticator apps accept it: spaces, hyphens,
 * padding and lowercase are all fine.
 */
export function decodeSecret(secret: string): SecretResult {
  const cleaned = secret
    .replace(/[\s-]+/g, "")
    .replace(/=+$/, "")
    .toUpperCase();
  if (cleaned === "") return { ok: false, message: "Enter a secret key." };
  if (!/^[A-Z2-7]+$/.test(cleaned)) {
    return {
      ok: false,
      message:
        "A secret key uses only the letters A–Z and the digits 2–7 (Base32).",
    };
  }
  // Authenticator apps ignore leftover bits at the end of an odd-length
  // secret; drop them the same way rather than refusing the key.
  const usable = cleaned.slice(
    0,
    cleaned.length - ((cleaned.length * 5) % 8 >= 5 ? 1 : 0),
  );
  try {
    const key = decodeBase32Bytes(
      (usable.length * 5) % 8 === 0 ? usable : padToByte(usable),
    );
    if (key.length === 0) {
      return { ok: false, message: "The secret key is too short." };
    }
    return { ok: true, key };
  } catch {
    return { ok: false, message: "That secret key is not valid Base32." };
  }
}

/** Zero the trailing bits so a strict decoder accepts a partial last byte. */
function padToByte(base32: string): string {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  const spare = (base32.length * 5) % 8;
  if (spare === 0) return base32;
  const last = alphabet.indexOf(base32[base32.length - 1]);
  const mask = ~((1 << spare) - 1) & 31;
  return base32.slice(0, -1) + alphabet[last & mask];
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
  let url: URL;
  try {
    url = new URL(uri.trim());
  } catch {
    return { ok: false, message: "That is not a valid otpauth:// link." };
  }
  if (url.protocol !== "otpauth:") {
    return { ok: false, message: "That is not a valid otpauth:// link." };
  }
  if (url.hostname.toLowerCase() !== "totp") {
    return {
      ok: false,
      message:
        "This is a counter-based (HOTP) link. Only time-based (TOTP) codes are supported.",
    };
  }
  const secret = url.searchParams.get("secret");
  if (!secret) return { ok: false, message: "The link has no secret." };

  const algorithmParam = (url.searchParams.get("algorithm") ?? "SHA1")
    .toUpperCase()
    .replace("-", "");
  const algorithm = (
    { SHA1: "SHA-1", SHA256: "SHA-256", SHA512: "SHA-512" } as const
  )[algorithmParam as "SHA1" | "SHA256" | "SHA512"];
  if (!algorithm) {
    return { ok: false, message: `Unsupported algorithm: ${algorithmParam}.` };
  }
  const digits = Number(url.searchParams.get("digits") ?? 6);
  if (digits !== 6 && digits !== 8) {
    return { ok: false, message: "Only 6- and 8-digit codes are supported." };
  }
  const period = Number(url.searchParams.get("period") ?? 30);
  if (period !== 30 && period !== 60) {
    return {
      ok: false,
      message: "Only 30- and 60-second codes are supported.",
    };
  }

  const label = decodeURIComponent(url.pathname.replace(/^\/+/, ""));
  const [labelIssuer, labelAccount] = label.includes(":")
    ? label.split(/:(.*)/s, 2)
    : [null, label];
  return {
    ok: true,
    secret,
    settings: { algorithm, digits, period },
    issuer: url.searchParams.get("issuer") ?? labelIssuer ?? null,
    account: labelAccount?.trim() || null,
  };
}

/** One HOTP value (RFC 4226) for a counter. */
export async function hotp(
  key: Uint8Array,
  counter: number,
  digits: number,
  algorithm: TotpAlgorithm,
): Promise<string> {
  const message = new Uint8Array(8);
  // Counters stay far below 2^53, so split into two 32-bit halves.
  new DataView(message.buffer).setUint32(0, Math.floor(counter / 2 ** 32));
  new DataView(message.buffer).setUint32(4, counter >>> 0);
  const cryptoKey = await crypto.subtle.importKey(
    "raw",
    key as BufferSource,
    { name: "HMAC", hash: algorithm },
    false,
    ["sign"],
  );
  const mac = new Uint8Array(
    await crypto.subtle.sign("HMAC", cryptoKey, message),
  );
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
): Promise<string> {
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
