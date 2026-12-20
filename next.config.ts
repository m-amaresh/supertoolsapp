import type { NextConfig } from "next";
import {
  GA_CONNECT_HOSTS,
  GA_IMG_HOSTS,
  GA_SCRIPT_HOSTS,
  isAnalyticsConfigured,
} from "./src/lib/analytics";
import { DNS_RESOLVER_ORIGINS } from "./src/lib/dns-resolvers";

const isDev = process.env.NODE_ENV !== "production";

// Only configured GA builds allow third-party hosts; the consent banner is self-hosted.
const withAnalytics = isAnalyticsConfigured();
const gaScript = withAnalytics ? ` ${GA_SCRIPT_HOSTS.join(" ")}` : "";
const gaConnect = withAnalytics ? ` ${GA_CONNECT_HOSTS.join(" ")}` : "";
const gaImg = withAnalytics ? ` ${GA_IMG_HOSTS.join(" ")}` : "";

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
    `script-src-elem 'self' 'unsafe-inline'${isDev ? ` ${vercelInsightsScript}` : ""}${gaScript}`,
    "script-src-attr 'none'",
    "style-src 'self' 'unsafe-inline'",
    `img-src 'self' data: blob:${gaImg}`,
    "font-src 'self' data:",
    `connect-src 'self'${extraConnect}${isDev ? ` ${vercelInsightsScript} ${vercelInsightsEvents}` : ""}${gaConnect}`,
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
      { source: "/icon.svg", destination: "/icon", permanent: true },
      {
        source: "/apple-icon.png",
        destination: "/apple-icon",
        permanent: true,
      },
      // No favicon.ico: Next can't generate one, and `/icon` is the same mark.
      { source: "/favicon.ico", destination: "/icon", permanent: false },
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
      {
        /*
         * Generated images answer 200 for any query string, so every content
         * hash Next has ever emitted is a separate crawlable URL serving the
         * same bytes. Social scrapers ignore X-Robots-Tag, so sharing is
         * unaffected — this only keeps them out of Google Images and out of
         * the Search Console report.
         */
        source: "/opengraph-image",
        headers: [{ key: "X-Robots-Tag", value: "noindex" }],
      },
      {
        source: "/:path(icon|apple-icon)",
        headers: [{ key: "X-Robots-Tag", value: "noindex" }],
      },
    ];
  },
};

export default nextConfig;
