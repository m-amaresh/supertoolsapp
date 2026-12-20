import { toolDefinitions } from "./tools";

/**
 * When each page's content last changed in a way a reader would notice, for
 * the sitemap's <lastmod>. Google only trusts lastmod while it tracks real
 * changes, so bump a date when you edit what a page says (copy, FAQ, the
 * tool's behaviour) — not on every deploy, and not for refactors.
 *
 * Dates are calendar days (YYYY-MM-DD, a valid W3C datetime), so there is no
 * time zone to get wrong.
 */

/**
 * Tool pages share one date unless listed in PAGE_LAST_MODIFIED. Bump it for
 * changes that touch every tool page (shared FAQ, schema or layout copy).
 */
const TOOL_PAGES_LAST_MODIFIED = "2026-12-13";

/**
 * Every non-tool page in the sitemap needs an entry here; a missing one
 * throws rather than silently borrowing a date. Category pages list their
 * tools' names and descriptions, so bump one when a tool in it is renamed.
 */
export const PAGE_LAST_MODIFIED: Record<string, string> = {
  "/": "2026-12-19",
  "/about": "2026-12-12",
  "/privacy": "2026-12-19",
  "/tools/category/generators": "2026-12-13",
  "/tools/category/encode-decode": "2026-12-19",
  "/tools/category/crypto": "2026-12-13",
  "/tools/category/post-quantum": "2026-12-19",
  "/tools/category/pdf": "2026-12-13",
  "/tools/category/data": "2026-12-13",
  "/tools/category/text": "2026-12-13",
  "/tools/category/network": "2026-09-05",
  "/tools/category/time": "2026-12-13",
  // Tool pages whose content changed after TOOL_PAGES_LAST_MODIFIED go here.
  // An entry wins over the shared date, so remove it once that date passes.
  "/tools/data/baseconv": "2026-12-15",
  "/tools/data/color": "2026-12-19",
  "/tools/data/csv": "2026-12-19",
  "/tools/data/json": "2026-12-19",
  "/tools/data/json-to-ts": "2026-12-14",
  "/tools/data/sql": "2026-12-20",
  "/tools/data/xml": "2026-12-19",
  "/tools/data/yaml": "2026-12-19",
  "/tools/encode/aes": "2026-12-19",
  "/tools/network/cidr": "2026-12-19",
  "/tools/encode/base32": "2026-12-19",
  "/tools/encode/base58": "2026-12-19",
  "/tools/encode/base64": "2026-12-19",
  "/tools/encode/crc32": "2026-12-19",
  "/tools/encode/escape": "2026-12-20",
  "/tools/encode/hash": "2026-12-19",
  "/tools/encode/hex": "2026-12-19",
  "/tools/encode/jwt": "2026-12-20",
  "/tools/encode/jwt-verify": "2026-12-19",
  "/tools/encode/rsa": "2026-12-19",
  "/tools/encode/tls-cert": "2026-12-19",
  "/tools/encode/totp": "2026-12-19",
  "/tools/encode/url": "2026-12-15",
  "/tools/encode/url-parser": "2026-12-15",
  "/tools/ids/password": "2026-12-15",
  "/tools/ids/qrcode": "2026-12-18",
  "/tools/pdf/compare": "2026-12-19",
  "/tools/pdf/encrypt": "2026-12-19",
  "/tools/pdf/flatten": "2026-12-14",
  "/tools/pdf/metadata": "2026-12-20",
  "/tools/pdf/page-numbers": "2026-12-14",
  "/tools/pdf/rotate": "2026-12-20",
  "/tools/pdf/split": "2026-12-19",
  "/tools/pdf/to-image": "2026-12-20",
  "/tools/pdf/watermark": "2026-12-14",
  "/tools/pqc/ml-kem-encapsulation": "2026-12-19",
  "/tools/pqc/ml-kem-key-exchange": "2026-12-19",
  "/tools/pqc/ml-dsa-keygen": "2026-12-19",
  "/tools/pqc/sign-verify": "2026-12-19",
  "/tools/pqc/x-wing": "2026-12-18",
  "/tools/encode/asn1": "2026-12-19",
  "/tools/pqc/acvp-validator": "2026-12-20",
  "/tools/pqc/ml-kem-keygen": "2026-12-19",
  "/tools/text/case": "2026-12-19",
  "/tools/text/diff": "2026-12-15",
  "/tools/text/lines": "2026-12-19",
  "/tools/text/lorem": "2026-12-15",
  "/tools/text/regex": "2026-12-19",
  "/tools/time/cron": "2026-12-20",
  "/tools/time/date-diff": "2026-12-14",
  "/tools/time/timestamp": "2026-12-19",
  "/tools/time/timezone": "2026-12-14",
};

const TOOL_PATHS = new Set(toolDefinitions.map((tool) => tool.href));

function assertCalendarDate(date: string, source: string): string {
  const parsed = new Date(`${date}T00:00:00Z`);
  // The round trip rejects both bad formats and impossible days (2026-02-30).
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
    Number.isNaN(parsed.getTime()) ||
    parsed.toISOString().slice(0, 10) !== date
  ) {
    throw new Error(`Invalid lastmod date "${date}" for ${source}`);
  }
  return date;
}

export function lastModifiedFor(path: string): string {
  const date = PAGE_LAST_MODIFIED[path];
  if (date !== undefined) return assertCalendarDate(date, path);
  if (TOOL_PATHS.has(path)) {
    return assertCalendarDate(TOOL_PAGES_LAST_MODIFIED, path);
  }
  throw new Error(`No lastmod date for ${path}; add it to PAGE_LAST_MODIFIED`);
}
