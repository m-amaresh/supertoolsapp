import type { NextConfig } from "next";
import { DNS_RESOLVER_ORIGINS } from "./src/lib/dns-resolvers";

const isDev = process.env.NODE_ENV !== "production";

// Vercel Analytics + Speed Insights load debug scripts from these hosts only
// in dev. Production uses same-origin `/_vercel/insights/*` paths rewritten
// by Vercel's edge, so CSP stays strict in prod.
const vercelInsightsScript = "https://va.vercel-scripts.com";
const vercelInsightsEvents = "https://vitals.vercel-insights.com";

// Workers use the CSP of their own script response. Scope qpdf's required
// 'wasm-unsafe-eval' to /pdf/, and the DNS resolvers to /dns/, so pages and
// other workers keep the strict policy, connect-src 'self' included.
function buildCsp({
  allowWasm = false,
  connect = [],
}: {
  allowWasm?: boolean;
  connect?: readonly string[];
}): string {
  const extraConnect = connect.map((origin) => ` ${origin}`).join("");
  const scriptSrc = [
    "script-src 'self' 'unsafe-inline'",
    isDev ? " 'unsafe-eval'" : "",
    allowWasm ? " 'wasm-unsafe-eval'" : "",
  ].join("");

  return [
    "default-src 'self'",
    scriptSrc,
    `script-src-elem 'self' 'unsafe-inline'${isDev ? ` ${vercelInsightsScript}` : ""}`,
    "script-src-attr 'none'",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self' data:",
    `connect-src 'self'${extraConnect}${isDev ? ` ${vercelInsightsScript} ${vercelInsightsEvents}` : ""}`,
    "worker-src 'self' blob:",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    ...(isDev ? [] : ["upgrade-insecure-requests"]),
  ].join("; ");
}

const contentSecurityPolicy = buildCsp({});
const wasmWorkerContentSecurityPolicy = buildCsp({ allowWasm: true });
// The DNS Lookup worker alone may reach the DNS-over-HTTPS resolvers
// (owner-approved, docs/agent-guide.md §8). Its CSP differs only there.
const dnsWorkerContentSecurityPolicy = buildCsp({
  connect: DNS_RESOLVER_ORIGINS,
});

const baseSecurityHeaders = [
  {
    key: "X-Frame-Options",
    value: "DENY",
  },
  {
    key: "X-Content-Type-Options",
    value: "nosniff",
  },
  {
    key: "Referrer-Policy",
    value: "strict-origin-when-cross-origin",
  },
  {
    key: "Permissions-Policy",
    value: "camera=(), microphone=(), geolocation=(), browsing-topics=()",
  },
  {
    key: "Strict-Transport-Security",
    value: "max-age=63072000; includeSubDomains; preload",
  },
];

const securityHeaders = [
  ...baseSecurityHeaders,
  {
    key: "Content-Security-Policy",
    value: contentSecurityPolicy,
  },
];

const wasmWorkerSecurityHeaders = [
  ...baseSecurityHeaders,
  {
    key: "Content-Security-Policy",
    value: wasmWorkerContentSecurityPolicy,
  },
];

const dnsWorkerSecurityHeaders = [
  ...baseSecurityHeaders,
  {
    key: "Content-Security-Policy",
    value: dnsWorkerContentSecurityPolicy,
  },
];

const nextConfig: NextConfig = {
  // Lets the dev server answer through a Cloudflare quick tunnel, whose
  // hostname is random on every run. Dev only: production ignores it.
  allowedDevOrigins: ["*.trycloudflare.com"],
  compress: true,
  poweredByHeader: false,
  async redirects() {
    return [
      // Icons were static files until they were generated in code.
      { source: "/icon.svg", destination: "/favicon.svg", permanent: true },
      {
        source: "/apple-icon.png",
        destination: "/apple-icon",
        permanent: true,
      },
      // iOS and link previewers ask for this name without reading the page.
      {
        source: "/apple-touch-icon.png",
        destination: "/apple-icon",
        permanent: true,
      },
      // The Twitter card was a copy of the Open Graph card; old shares may
      // still point at it.
      {
        source: "/twitter-image",
        destination: "/opengraph-image",
        permanent: true,
      },
    ];
  },
  async headers() {
    return [
      // Avoid overlapping CSP headers: browsers enforce their intersection,
      // which would remove the /pdf/ worker's 'wasm-unsafe-eval' permission
      // and the /dns/ worker's resolvers.
      {
        source: "/pdf/:path*",
        headers: wasmWorkerSecurityHeaders,
      },
      {
        source: "/dns/:path*",
        headers: dnsWorkerSecurityHeaders,
      },
      {
        source: "/:path((?!pdf/|dns/).*)",
        headers: securityHeaders,
      },
    ];
  },
};

export default nextConfig;
