import { base64ToBytes, base64UrlToBase64 } from "./bytes";
import { checkJsonTree, parseJsonPreservingNumbers } from "./json";

interface JwtDecoded {
  header: Record<string, unknown>;
  payload: Record<string, unknown>;
  signature: string;
  headerRaw: string;
  payloadRaw: string;
}

export interface JwtResult {
  decoded: JwtDecoded | null;
  error: string | null;
  isExpired: boolean | null;
  expiresAt: Date | null;
  issuedAt: Date | null;
  notBefore: Date | null;
}

// Decode a base64url segment to a UTF-8 string. JWT segments are JSON, which
// RFC 8259 mandates be UTF-8 — invalid UTF-8 is a decode failure, not a
// silent fallback to Latin-1 (which produces mojibake that looks successful).
function base64UrlDecode(str: string): string {
  const bytes = base64ToBytes(base64UrlToBase64(str));
  return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
}

// RFC 7519 §7.2: the JOSE header and the claims set must both be JSON
// objects; `null`, arrays and primitives are malformed tokens.
function parseJsonObject(text: string): Record<string, unknown> {
  const value: unknown = JSON.parse(text);
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new Error("Not a JSON object");
  }
  return value as Record<string, unknown>;
}

/** An error from checkJsonTree, which the decoder reports by name. */
class TreeError extends Error {}

/**
 * The segment pretty-printed for display and Copy, with every number as the
 * token wrote it (9007199254740993 and 1e400 stay exact). Bounded first: a
 * small token can nest deeply enough to overflow JSON.stringify.
 */
function displayJson(text: string): string {
  let preserved: unknown;
  try {
    preserved = parseJsonPreservingNumbers(text);
  } catch {
    // The text already parsed as JSON, so a failure here is either the
    // reviver walk overflowing the stack on very deep nesting (RangeError in
    // Chromium and WebKit, InternalError in Firefox) or a browser without
    // source-text JSON, which cannot keep numbers exact.
    if (typeof (JSON as { rawJSON?: unknown }).rawJSON !== "function") {
      return text;
    }
    throw new TreeError("Nesting exceeds 256 levels.");
  }
  try {
    checkJsonTree(preserved, 2);
  } catch (e) {
    throw new TreeError(e instanceof Error ? e.message : "Invalid JSON");
  }
  return JSON.stringify(preserved, null, 2);
}

function segmentError(segment: "header" | "payload", e: unknown): string {
  const base = `Failed to decode JWT ${segment}`;
  if (!(e instanceof TreeError)) return base;
  return `${base}: ${e.message.charAt(0).toLowerCase()}${e.message.slice(1)}`;
}

/** The longest wait setTimeout honours (2^31 - 1 ms). */
const MAX_TIMER_MS = 2_147_483_647;

/**
 * Milliseconds until a token that is not yet expired becomes expired, so a
 * page can update its verdict then; null when there is nothing to wait for.
 */
export function msUntilExpiryChange(
  expiresAt: Date | null,
  now: number,
): number | null {
  if (!expiresAt) return null;
  const wait = expiresAt.getTime() - now;
  return wait > 0 ? Math.min(wait, MAX_TIMER_MS) : null;
}

// A NumericDate (seconds since the epoch) as a Date, or null when the claim is
// absent, not a number, or outside the range a Date can represent.
function numericDate(value: unknown): Date | null {
  if (typeof value !== "number") return null;
  const date = new Date(value * 1000);
  return Number.isNaN(date.getTime()) ? null : date;
}

// Decode a JWT without signature verification (inspection only).
// Strips a "Bearer " prefix if present. Extracts exp/iat/nbf timestamps.
export function decodeJwt(token: string, now = Date.now()): JwtResult {
  const empty: JwtResult = {
    decoded: null,
    error: null,
    isExpired: null,
    expiresAt: null,
    issuedAt: null,
    notBefore: null,
  };

  const trimmed = token.trim();
  if (!trimmed) return empty;

  const cleaned = trimmed.replace(/^Bearer\s+/i, "");

  const parts = cleaned.split(".");
  if (parts.length !== 3) {
    return {
      ...empty,
      error: `Invalid JWT format: expected 3 parts separated by dots, got ${parts.length}`,
    };
  }

  const [headerB64, payloadB64, signatureB64] = parts;

  let header: Record<string, unknown>;
  let payload: Record<string, unknown>;
  let headerRaw: string;
  let payloadRaw: string;

  try {
    const text = base64UrlDecode(headerB64);
    header = parseJsonObject(text);
    headerRaw = displayJson(text);
  } catch (e) {
    return { ...empty, error: segmentError("header", e) };
  }

  try {
    const text = base64UrlDecode(payloadB64);
    payload = parseJsonObject(text);
    payloadRaw = displayJson(text);
  } catch (e) {
    return { ...empty, error: segmentError("payload", e) };
  }

  let isExpired: boolean | null = null;
  let expiresAt: Date | null = null;
  let issuedAt: Date | null = null;
  let notBefore: Date | null = null;

  expiresAt = numericDate(payload.exp);
  // RFC 7519 §4.1.4: the token must not be accepted on or after exp.
  if (expiresAt) isExpired = now >= expiresAt.getTime();
  issuedAt = numericDate(payload.iat);
  notBefore = numericDate(payload.nbf);

  return {
    decoded: {
      header,
      payload,
      signature: signatureB64,
      headerRaw,
      payloadRaw,
    },
    error: null,
    isExpired,
    expiresAt,
    issuedAt,
    notBefore,
  };
}
