import {
  AUTHENTIC_DATA,
  decode,
  encode,
  RECURSION_DESIRED,
} from "@dnsquery/dns-packet";
import { DNS_RESOLVERS, type DnsResolverId } from "./dns-resolvers";

/**
 * DNS Lookup: builds DNS questions for DNS-over-HTTPS (RFC 8484) and reads
 * the answers. The wire format (RFC 1035) is encoded and decoded by
 * @dnsquery/dns-packet, a browser build of the widely used dns-packet;
 * this module checks what it hands back and words it. The page sends the
 * questions through public/dns/doh-worker.js; nothing here touches the
 * network.
 */

export class DnsError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "DnsError";
  }
}

export const DNS_RECORD_TYPES = [
  { type: "A", code: 1 },
  { type: "AAAA", code: 28 },
  { type: "CNAME", code: 5 },
  { type: "MX", code: 15 },
  { type: "TXT", code: 16 },
  { type: "NS", code: 2 },
  { type: "SOA", code: 6 },
  { type: "CAA", code: 257 },
] as const;

export type DnsRecordType = (typeof DNS_RECORD_TYPES)[number]["type"];

export function resolverUrl(id: DnsResolverId): string {
  const resolver = DNS_RESOLVERS.find((r) => r.id === id);
  if (!resolver) throw new DnsError(`Unknown resolver ${id}.`);
  return resolver.url;
}

// ─── Domain names ────────────────────────────────────────────────────────────

const MAX_DOMAIN_INPUT = 2048;

/**
 * The domain to ask about, in the ASCII form DNS uses. Accepts a pasted URL
 * or email address (its host is used), a trailing dot and international
 * names (converted to punycode, as a browser would). Throws DnsError with
 * what is wrong otherwise.
 */
export function normalizeDomain(input: string): string {
  let text = input.trim();
  if (!text) throw new DnsError("Enter a domain name, such as example.com.");
  if (text.length > MAX_DOMAIN_INPUT) {
    throw new DnsError("That is too long to be a domain name.");
  }
  if (/^[a-z][a-z\d+.-]*:\/\//i.test(text)) {
    try {
      text = new URL(text).hostname;
    } catch {
      throw new DnsError("That address could not be read as a URL.");
    }
  } else if (/^[^@\s]+@[^@\s]+$/.test(text)) {
    text = text.slice(text.indexOf("@") + 1);
  }
  text = text.replace(/\.$/, "");
  if (/^\[?[\d.:a-f]+\]?$/i.test(text) && /[:]|^\d+(\.\d+){3}$/.test(text)) {
    throw new DnsError(
      "That is an IP address. Enter a domain name; reverse (PTR) lookups are not offered.",
    );
  }
  let ascii: string;
  try {
    // The URL parser applies IDNA (UTS #46): lower-cases and punycodes.
    ascii = new URL(`http://${text}/`).hostname;
  } catch {
    throw new DnsError(
      "That is not a valid domain name. Use letters, digits, hyphens and dots, such as example.com.",
    );
  }
  if (ascii.length > 253) {
    throw new DnsError("A domain name is at most 253 characters.");
  }
  const labels = ascii.split(".");
  for (const label of labels) {
    if (label.length === 0) {
      throw new DnsError(
        "A domain name cannot have empty parts (two dots in a row).",
      );
    }
    if (label.length > 63) {
      throw new DnsError(
        `“${label.slice(0, 20)}…” is longer than the 63 characters a domain label may have.`,
      );
    }
    // Underscores appear in service names such as _dmarc and _acme-challenge.
    if (!/^[a-z\d_](?:[a-z\d_-]*[a-z\d_])?$/.test(label)) {
      throw new DnsError(
        `“${label}” is not a valid part of a domain name. Use letters, digits and hyphens, not starting or ending with a hyphen.`,
      );
    }
  }
  return ascii;
}

// ─── Questions ───────────────────────────────────────────────────────────────

/**
 * One DNS question for `type` records of `domain`: ID 0 (RFC 8484 §4.1, so
 * answers can be cached), recursion desired, and the AD bit set to ask the
 * resolver whether it validated the answer with DNSSEC (RFC 6840 §5.7).
 */
export function buildQuery(domain: string, type: DnsRecordType): Uint8Array {
  if (!DNS_RECORD_TYPES.some((t) => t.type === type)) {
    throw new DnsError(`Unsupported record type ${type}.`);
  }
  return encode({
    type: "query",
    id: 0,
    flags: RECURSION_DESIRED | AUTHENTIC_DATA,
    questions: [{ type, name: domain, class: "IN" }],
  });
}

// ─── Answers ─────────────────────────────────────────────────────────────────

export interface DnsRecord {
  name: string;
  type: string;
  ttl: number;
  /** The record's data as dig prints it; what Copy gives. */
  data: string;
  /** The same data in parts, for reading on the page. */
  view: RecordView;
}

/** A record's data split into what each part means. */
export type RecordView =
  | { kind: "text"; value: string }
  | { kind: "mx"; priority: number; host: string }
  | { kind: "caa"; tag: string; value: string; critical: boolean }
  | { kind: "txt"; label: string | null; value: string }
  | { kind: "soa"; fields: { label: string; value: string }[] };

export interface DnsAnswer {
  /** "NOERROR" is success; "NXDOMAIN" means the name does not exist. */
  rcodeName: string;
  /** The resolver says it validated the answer with DNSSEC (AD bit). */
  authenticated: boolean;
  records: DnsRecord[];
}

const MAX_RECORDS = 500;

/** A name as dig prints it: fully qualified, with the root's dot. */
const fqdn = (name: string) => (name === "." ? "." : `${name}.`);

/** A character-string quoted as dig prints it (RFC 1035 §5.1). */
function quoted(bytes: Uint8Array): string {
  let text = "";
  for (const b of bytes) {
    if (b === 0x22 || b === 0x5c) text += `\\${String.fromCharCode(b)}`;
    else if (b >= 0x20 && b < 0x7f) text += String.fromCharCode(b);
    else text += `\\${b.toString().padStart(3, "0")}`;
  }
  return `"${text}"`;
}

/** A character-string as readable text: control bytes escaped, nothing else. */
function readable(bytes: Uint8Array): string {
  let text = "";
  for (const b of bytes) {
    text +=
      b >= 0x20 && b < 0x7f
        ? String.fromCharCode(b)
        : `\\${b.toString().padStart(3, "0")}`;
  }
  return text;
}

/**
 * What a TXT record is for, from the tag it starts with: mail policy
 * (SPF, DMARC, DKIM, MTA-STS, TLS-RPT, BIMI) or a site-ownership token.
 */
export function txtKind(value: string): string | null {
  const text = value.trimStart();
  const tags: [RegExp, string][] = [
    [/^v=spf1(\s|$)/i, "SPF"],
    [/^v=DMARC1\s*;/i, "DMARC"],
    [/^v=DKIM1\s*;/i, "DKIM"],
    [/^v=STSv1\s*;/i, "MTA-STS"],
    [/^v=TLSRPTv1\s*;/i, "TLS-RPT"],
    [/^v=BIMI1\s*;/i, "BIMI"],
    // Ownership tokens: *-verification=, Microsoft's MS=, DocuSign's and
    // GlobalSign's.
    [
      /^[\w.-]*verification=|^MS=\w+$|^docusign=|^globalsign-[\w-]+=/i,
      "Verification",
    ],
  ];
  return tags.find(([pattern]) => pattern.test(text))?.[1] ?? null;
}

/** A TTL in words: 300 → "5 min", 86400 → "1 day", 5400 → "1 h 30 min". */
export function formatTtl(seconds: number): string {
  if (seconds < 60) return `${seconds} s`;
  const units: [number, string, string][] = [
    [86400, "day", "days"],
    [3600, "h", "h"],
    [60, "min", "min"],
    [1, "s", "s"],
  ];
  const parts: string[] = [];
  let rest = seconds;
  for (const [size, one, many] of units) {
    if (parts.length === 2) break;
    const count = Math.floor(rest / size);
    if (count > 0) {
      parts.push(`${count} ${count === 1 ? one : many}`);
      rest -= count * size;
    } else if (parts.length > 0) {
      break;
    }
  }
  return parts.join(" ");
}

/** A TTL in words with its exact seconds, unless those are the same thing. */
export function formatTtlExact(seconds: number): string {
  const words = formatTtl(seconds);
  return seconds < 60
    ? words
    : `${words} (${seconds.toLocaleString("en-US")} s)`;
}

/** An SOA mailbox name as an address: dns.cloudflare.com. → dns@cloudflare.com */
function mailbox(rname: string): string {
  const at = rname.search(/(?<!\\)\./);
  return at < 0 ? rname : `${rname.slice(0, at)}@${rname.slice(at + 1)}`;
}

function viewOf(answer: DecodedAnswer, data: string): RecordView {
  const record = answer.data as Record<string, unknown>;
  switch (answer.type) {
    case "MX":
      return {
        kind: "mx",
        priority: Number(record.preference ?? 0),
        host: fqdn(String(record.exchange)),
      };
    case "CAA":
      return {
        kind: "caa",
        tag: String(record.tag),
        value: String(record.value),
        critical: record.issuerCritical === true,
      };
    case "TXT": {
      // Long TXT records are split into strings of up to 255 bytes; SPF
      // and DKIM read them joined (RFC 7208 §3.3), so show them joined.
      const parts = Array.isArray(answer.data) ? answer.data : [answer.data];
      const value = parts
        .map((part) =>
          readable(
            part instanceof Uint8Array
              ? part
              : new TextEncoder().encode(String(part)),
          ),
        )
        .join("");
      return { kind: "txt", label: txtKind(value), value };
    }
    case "SOA": {
      const time = (n: unknown) => formatTtlExact(Number(n));
      return {
        kind: "soa",
        fields: [
          { label: "Primary name server", value: fqdn(String(record.mname)) },
          { label: "Admin contact", value: mailbox(String(record.rname)) },
          { label: "Serial", value: String(record.serial) },
          { label: "Refresh", value: time(record.refresh) },
          { label: "Retry", value: time(record.retry) },
          { label: "Expire", value: time(record.expire) },
          { label: "Negative-answer TTL", value: time(record.minimum) },
        ],
      };
    }
  }
  return { kind: "text", value: data };
}

/** Bytes in RFC 3597's generic form, for types this tool does not format. */
const generic = (bytes: Uint8Array) =>
  `\\# ${bytes.length}${bytes.length ? ` ${Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("")}` : ""}`;

interface DecodedAnswer {
  name: string;
  type: string;
  ttl?: number;
  data?: unknown;
}

function formatData({ type, data }: DecodedAnswer): string {
  const record = data as Record<string, unknown>;
  switch (type) {
    case "A":
    case "AAAA":
      return String(data);
    case "CNAME":
    case "NS":
    case "PTR":
      return fqdn(String(data));
    case "MX":
      return `${record.preference ?? 0} ${fqdn(String(record.exchange))}`;
    case "TXT":
      return (Array.isArray(data) ? data : [data])
        .map((part) =>
          quoted(
            part instanceof Uint8Array
              ? part
              : new TextEncoder().encode(String(part)),
          ),
        )
        .join(" ");
    case "SOA":
      return [
        fqdn(String(record.mname)),
        fqdn(String(record.rname)),
        record.serial,
        record.refresh,
        record.retry,
        record.expire,
        record.minimum,
      ].join(" ");
    case "CAA":
      return `${record.flags ?? 0} ${record.tag} ${quoted(new TextEncoder().encode(String(record.value)))}`;
  }
  if (data instanceof Uint8Array) return generic(data);
  return JSON.stringify(data);
}

/** The library names an unassigned type UNKNOWN_n; dig says TYPEn. */
const typeName = (type: string) => type.replace(/^UNKNOWN_(\d+)$/, "TYPE$1");

/**
 * Reads a DNS response. The library decodes it; this refuses what it should
 * not show: anything that is not a response, too many records, and an
 * answer whose records do not account for every byte (a record of the
 * wrong length would otherwise shift every record after it).
 */
export function parseResponse(message: Uint8Array): DnsAnswer {
  if (message.length < 12) {
    throw new DnsError("The resolver's answer is too short to be DNS.");
  }
  let packet: ReturnType<typeof decode>;
  try {
    packet = decode(message);
  } catch {
    throw new DnsError("The resolver's answer is not a valid DNS message.");
  }
  // dns-packet records how many bytes the last decode read; its types omit it.
  if ((decode as typeof decode & { bytes?: number }).bytes !== message.length) {
    throw new DnsError("The resolver's answer is not a valid DNS message.");
  }
  if (packet.type !== "response") {
    throw new DnsError("The resolver sent a question, not an answer.");
  }
  const answers = (packet.answers ?? []) as DecodedAnswer[];
  if (answers.length > MAX_RECORDS) {
    throw new DnsError(`The answer has more than ${MAX_RECORDS} records.`);
  }
  return {
    rcodeName: packet.rcode ?? "NOERROR",
    authenticated: packet.flag_ad === true,
    records: answers.map((answer) => {
      const data = formatData(answer);
      return {
        name: fqdn(answer.name),
        type: typeName(answer.type),
        ttl: answer.ttl ?? 0,
        data,
        view: viewOf(answer, data),
      };
    }),
  };
}

// ─── Worker contract and wording ─────────────────────────────────────────────

/** What public/dns/doh-worker.js answers for one question. */
export type DohResult =
  | { ok: true; message: ArrayBuffer }
  | {
      ok: false;
      code: "http" | "not-dns" | "too-large" | "timeout" | "network";
      status?: number;
    };

/** Why a question got no DNS answer, in words. */
export function dohFailureMessage(
  result: Extract<DohResult, { ok: false }>,
  resolverLabel: string,
): string {
  switch (result.code) {
    case "http":
      return `${resolverLabel} answered HTTP ${result.status ?? "error"}.`;
    case "not-dns":
      return `${resolverLabel} did not answer with a DNS message.`;
    case "too-large":
      return `${resolverLabel}'s answer was larger than a DNS message can be.`;
    case "timeout":
      return `${resolverLabel} did not answer within 10 seconds.`;
    default:
      return `${resolverLabel} could not be reached. Check your connection or try another resolver.`;
  }
}

/** What a response code means, for a lookup that got no records. */
export function rcodeMessage(answer: DnsAnswer, domain: string): string | null {
  switch (answer.rcodeName) {
    case "NOERROR":
      return null;
    case "NXDOMAIN":
      return `${domain} does not exist (NXDOMAIN).`;
    case "SERVFAIL":
      return `The resolver could not answer for ${domain} (SERVFAIL). Its DNS may be misconfigured, or DNSSEC validation failed.`;
    case "REFUSED":
      return "The resolver refused to answer (REFUSED).";
    default:
      return `The resolver answered ${answer.rcodeName}.`;
  }
}

/** All records as dig-style lines, for Copy. */
export function formatRecords(records: DnsRecord[]): string {
  return records
    .map((r) => `${r.name}\t${r.ttl}\tIN\t${r.type}\t${r.data}`)
    .join("\n");
}
