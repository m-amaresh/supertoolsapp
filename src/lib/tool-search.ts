import type { ToolDefinition } from "./tools";

/**
 * The words developers type for a task, keyed by tool route. A tool's name and
 * description say what it is; these say what people search for: an algorithm
 * (`sha256`), an action (`unlock`), or another tool's name for the same job.
 */
const ALIASES: Record<string, string[]> = {
  "/tools/ids/uuid": [
    "guid",
    "uuid v4",
    "uuid v7",
    "uuidv7",
    "sortable id",
    "unique id",
    "random id",
    "nanoid",
    "nano id",
    "short id",
  ],
  "/tools/ids/password": [
    "random password",
    "passphrase",
    "secure password",
    "diceware",
    "eff wordlist",
  ],
  "/tools/text/lorem": ["placeholder text", "dummy text", "filler"],
  "/tools/ids/qrcode": ["qr", "barcode", "wifi qr"],
  "/tools/encode/base64": ["b64", "atob", "btoa", "base64 decode"],
  "/tools/encode/base32": ["rfc 4648", "totp secret"],
  "/tools/encode/base58": ["bitcoin", "base58check"],
  "/tools/encode/hex": ["hexadecimal", "hex dump", "bytes to hex"],
  "/tools/encode/url": [
    "url decode",
    "url encode",
    "urlencode",
    "urldecode",
    "percent encoding",
    "encodeuricomponent",
  ],
  "/tools/encode/url-parser": ["query string", "query params", "parse url"],
  "/tools/encode/escape": ["html entities", "unescape", "json string"],
  "/tools/encode/jwt": ["jwt decode", "bearer token", "id token"],
  "/tools/encode/hash": [
    "md5",
    "sha1",
    "sha256",
    "sha384",
    "sha512",
    "sha3",
    "hmac",
    "digest",
    "checksum",
  ],
  "/tools/encode/crc32": ["crc", "checksum"],
  "/tools/encode/aes": ["aes gcm", "encrypt text", "decrypt text"],
  "/tools/encode/rsa": ["rsa signature", "pem key", "sign message"],
  "/tools/encode/jwt-verify": [
    "jwt verify",
    "jwt sign",
    "jwks",
    "hs256",
    "rs256",
    "es256",
  ],
  "/tools/encode/tls-cert": ["x509", "pem", "ssl certificate", "certificate"],
  "/tools/encode/totp": [
    "2fa",
    "otp",
    "authenticator",
    "google authenticator",
    "one time password",
    "otpauth",
  ],
  "/tools/pqc/ml-kem-keygen": [
    "kyber",
    "crystals kyber",
    "mlkem",
    "fips 203",
    "pqc",
    "post quantum",
    "quantum safe",
    "kem",
  ],
  "/tools/pqc/ml-kem-encapsulation": [
    "encapsulate",
    "decapsulate",
    "encaps",
    "decaps",
    "kyber encapsulation",
    "shared secret",
    "key encapsulation",
  ],
  "/tools/pqc/ml-kem-key-exchange": [
    "key exchange",
    "alice and bob",
    "kem simulator",
    "key agreement",
    "tamper ciphertext",
    "implicit rejection",
  ],
  "/tools/pqc/ml-dsa-keygen": [
    "dilithium",
    "crystals dilithium",
    "sphincs",
    "sphincs+",
    "slh-dsa",
    "mldsa",
    "fips 204",
    "fips 205",
    "pqc signature",
  ],
  "/tools/pqc/sign-verify": [
    "pqc sign",
    "ml-dsa sign",
    "ml-dsa verify",
    "dilithium signature",
    "slh-dsa signature",
    "sphincs signature",
    "verify signature",
    "sign file",
  ],
  "/tools/pqc/x-wing": [
    "xwing",
    "hybrid kem",
    "x25519 ml-kem",
    "x25519mlkem768",
    "hybrid post-quantum",
    "x25519 kyber",
  ],
  "/tools/encode/asn1": [
    "asn1",
    "asn.1",
    "der",
    "der decoder",
    "pem decoder",
    "asn1parse",
    "x509 parse",
    "pkcs8",
    "spki",
    "oid",
  ],
  "/tools/pqc/acvp-validator": [
    "acvp",
    "cavp",
    "nist test vectors",
    "known answer test",
    "kat",
    "test vector validator",
    "fips 203 test",
    "fips 204 test",
  ],
  "/tools/pdf/unlock": [
    "pdf unlock",
    "unlock",
    "decrypt pdf",
    "remove pdf password",
  ],
  "/tools/pdf/encrypt": ["protect pdf", "lock pdf", "pdf password"],
  "/tools/pdf/merge": ["combine pdf", "join pdf", "merge"],
  "/tools/pdf/split": ["extract pages", "split"],
  "/tools/pdf/compress": ["shrink pdf", "reduce pdf size", "optimize pdf"],
  "/tools/pdf/rotate": ["rotate", "turn pages"],
  "/tools/pdf/to-image": ["pdf to png", "pdf to jpg"],
  "/tools/pdf/from-images": ["jpg to pdf", "png to pdf", "images to pdf"],
  "/tools/pdf/metadata": ["strip metadata", "pdf metadata"],
  "/tools/pdf/organize": [
    "reorder pdf",
    "rearrange pages",
    "delete pdf pages",
    "remove pages",
    "duplicate page",
  ],
  "/tools/pdf/to-text": ["pdf to txt", "extract text", "copy text from pdf"],
  "/tools/pdf/flatten": ["flatten form", "flatten annotations", "lock form"],
  "/tools/pdf/compare": ["diff pdf", "pdf diff", "pdf changes"],
  "/tools/pdf/page-numbers": [
    "number pages",
    "pdf page numbers",
    "pdf header",
    "pdf footer",
    "bates",
  ],
  "/tools/pdf/watermark": ["stamp pdf", "confidential", "draft stamp"],
  "/tools/data/json": ["prettify", "beautify", "json lint", "minify json"],
  "/tools/data/yaml": ["yml", "json to yaml"],
  "/tools/data/xml": ["xml lint", "prettify xml"],
  "/tools/data/csv": ["tsv", "json to csv"],
  "/tools/data/baseconv": ["binary", "octal", "decimal", "radix"],
  "/tools/data/json-to-ts": [
    "json to ts",
    "typescript interface",
    "json to interface",
    "quicktype",
  ],
  "/tools/data/sql": [
    "sql beautifier",
    "pretty print sql",
    "postgres",
    "mysql",
    "t-sql",
  ],
  "/tools/data/color": [
    "colour",
    "rgb",
    "hsl",
    "oklch",
    "hex color",
    "contrast checker",
    "wcag contrast",
    "accessibility contrast",
  ],
  "/tools/text/diff": ["compare text", "text compare"],
  "/tools/text/case": ["camelcase", "snake case", "kebab case", "uppercase"],
  "/tools/text/regex": ["regexp", "regular expression"],
  "/tools/text/lines": [
    "dedupe",
    "remove duplicate lines",
    "sort lines",
    "unique lines",
    "alphabetize",
  ],
  "/tools/text/count": [
    "word count",
    "character count",
    "letter count",
    "reading time",
  ],
  "/tools/network/cidr": ["subnet", "netmask", "ip range", "ipv4", "ipv6"],
  "/tools/network/dns": [
    "nslookup",
    "dig",
    "mx record",
    "txt record",
    "dns records",
    "name server",
    "doh",
    "dns over https",
    "spf",
    "dmarc",
    "dkim",
    "caa",
    "dns propagation",
    "dns checker",
  ],
  "/tools/time/timestamp": ["epoch", "unix time", "date"],
  "/tools/time/cron": ["crontab", "schedule"],
  "/tools/time/timezone": [
    "timezone",
    "time zones",
    "world clock",
    "utc converter",
    "meeting planner",
  ],
  "/tools/time/date-diff": [
    "days between dates",
    "date calculator",
    "business days",
    "add days",
    "age calculator",
  ],
};

/**
 * Lowercases and strips punctuation and accents, then joins a word to a number
 * that follows it, so `SHA-256`, `sha 256` and `sha256` all read `sha256`, and
 * `base 64` reads `base64`.
 */
export function normalizeSearchText(text: string): string {
  return text
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/([a-z])\s+(?=\d)/g, "$1")
    .trim();
}

interface Indexed {
  tool: ToolDefinition;
  name: string;
  aliases: string[];
  rest: string;
}

function index(tool: ToolDefinition): Indexed {
  return {
    tool,
    name: normalizeSearchText(`${tool.name} ${tool.sidebarLabel}`),
    aliases: (ALIASES[tool.href] ?? []).map(normalizeSearchText),
    rest: normalizeSearchText(`${tool.sidebarCategory} ${tool.description}`),
  };
}

function wordScore(entry: Indexed, word: string): number {
  const nameWords = entry.name.split(" ");
  if (nameWords.includes(word)) return 10;
  if (nameWords.some((w) => w.startsWith(word))) return 8;
  if (entry.aliases.some((a) => a.split(" ").includes(word))) return 7;
  if (entry.aliases.some((a) => a.includes(word))) return 5;
  if (entry.name.includes(word)) return 4;
  if (entry.rest.includes(word)) return 1;
  return 0;
}

/**
 * Tools matching every word of the query, best first. A match in the name
 * outranks one in an alias, which outranks one in the description; a query
 * that is itself an alias or begins the name ranks highest.
 */
export function searchTools(
  tools: readonly ToolDefinition[],
  query: string,
): ToolDefinition[] {
  const q = normalizeSearchText(query);
  if (!q) return [...tools];
  const words = q.split(" ");

  const scored: { tool: ToolDefinition; score: number }[] = [];
  for (const entry of tools.map(index)) {
    let score = 0;
    let missed = false;
    for (const word of words) {
      const s = wordScore(entry, word);
      if (s === 0) {
        missed = true;
        break;
      }
      score += s;
    }
    if (missed) continue;
    if (entry.aliases.includes(q)) score += 20;
    if (entry.name.startsWith(q)) score += 15;
    else if (entry.name.includes(q)) score += 10;
    scored.push({ tool: entry.tool, score });
  }

  // Stable: equal scores keep the order the caller passed in.
  return scored.sort((a, b) => b.score - a.score).map((s) => s.tool);
}

/** Exposed for tests: every alias must key a real route. */
export const aliasRoutes = Object.keys(ALIASES);
