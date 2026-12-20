/**
 * The public DNS-over-HTTPS resolvers the DNS Lookup tool may ask. This is
 * the one place that names them: next.config.ts allows exactly these hosts
 * in the DNS worker's connect-src, and a source test checks that
 * public/dns/doh-worker.js accepts exactly these URLs.
 *
 * Each answers RFC 8484 GET requests (application/dns-message) with
 * Access-Control-Allow-Origin: *, which a browser needs to read the answer,
 * over HTTP/2 and HTTP/3 alike. Quad9 is left out until its HTTP/3 servers
 * send that header: Firefox switches to HTTP/3 and then cannot read Quad9's
 * answers (checked 2026-12-20).
 */
export const DNS_RESOLVERS = [
  {
    id: "cloudflare",
    label: "Cloudflare (1.1.1.1)",
    url: "https://cloudflare-dns.com/dns-query",
  },
  {
    id: "google",
    label: "Google (8.8.8.8)",
    url: "https://dns.google/dns-query",
  },
] as const;

export type DnsResolverId = (typeof DNS_RESOLVERS)[number]["id"];

/** The origins the DNS worker may connect to, for its CSP. */
export const DNS_RESOLVER_ORIGINS = DNS_RESOLVERS.map(
  (resolver) => new URL(resolver.url).origin,
);
