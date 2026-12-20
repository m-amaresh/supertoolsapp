/*
 * DNS-over-HTTPS for the DNS Lookup tool (/tools/network/dns).
 *
 * The page builds each DNS question and parses each answer (src/lib/dns.ts);
 * this classic worker only carries them to the resolver the user picked.
 * It is served from /dns/ with its own Content-Security-Policy, whose
 * connect-src names these resolvers and nothing else (next.config.ts):
 * pages keep connect-src 'self', so no page can reach the network this way.
 *
 * The page names a resolver ("cloudflare", "google"); the URL comes from
 * the list below, never from the message. The only data sent is the DNS
 * question (the domain and record type). src/lib/dns-resolvers.ts is the
 * same list, and a source test checks they match.
 */

// The page names a resolver; the URL always comes from this list, never
// from the message.
const RESOLVERS = {
  cloudflare: "https://cloudflare-dns.com/dns-query",
  google: "https://dns.google/dns-query",
};

// A DNS question is a few dozen bytes; an answer over HTTPS is at most 64 KiB.
const MAX_QUERY_BYTES = 512;
const MAX_ANSWER_BYTES = 65535;
const MAX_QUERIES = 16;
const TIMEOUT_MS = 10000;

function base64Url(bytes) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary)
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

async function ask(url, query) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const response = await fetch(
      `${url}?dns=${encodeURIComponent(base64Url(new Uint8Array(query)))}`,
      {
        headers: { accept: "application/dns-message" },
        signal: controller.signal,
        credentials: "omit",
        referrerPolicy: "no-referrer",
        cache: "no-store",
      },
    );
    if (!response.ok)
      return { ok: false, code: "http", status: response.status };
    const type = response.headers.get("content-type") || "";
    if (!type.startsWith("application/dns-message")) {
      return { ok: false, code: "not-dns" };
    }
    const message = await response.arrayBuffer();
    if (message.byteLength > MAX_ANSWER_BYTES) {
      return { ok: false, code: "too-large" };
    }
    return { ok: true, message };
  } catch {
    return {
      ok: false,
      code: controller.signal.aborted ? "timeout" : "network",
    };
  } finally {
    clearTimeout(timer);
  }
}

self.onmessage = async (event) => {
  const request = event.data;
  const queries = request?.queries;
  const valid =
    request &&
    Object.hasOwn(RESOLVERS, request.resolver) &&
    Array.isArray(queries) &&
    queries.length > 0 &&
    queries.length <= MAX_QUERIES &&
    queries.every(
      (query) =>
        query instanceof ArrayBuffer &&
        query.byteLength > 12 &&
        query.byteLength <= MAX_QUERY_BYTES,
    );
  if (!valid) {
    self.postMessage({ ok: false, code: "invalid-request" });
    return;
  }
  const answers = await Promise.all(
    queries.map((query) => ask(RESOLVERS[request.resolver], query)),
  );
  self.postMessage(
    { ok: true, answers },
    answers.filter((answer) => answer.ok).map((answer) => answer.message),
  );
};
