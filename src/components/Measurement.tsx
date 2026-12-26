"use client";

import { Analytics } from "@vercel/analytics/next";
import { SpeedInsights } from "@vercel/speed-insights/next";
import { sitemapPaths } from "@/lib/public-paths";

const paths = new Set(sitemapPaths());

/** Report known paths only: no query, hash or mistyped address. */
function sanitize<T extends { url: string }>(event: T): T {
  const { pathname } = new URL(event.url, location.origin);
  return {
    ...event,
    url: location.origin + (paths.has(pathname) ? pathname : "/404"),
  };
}

/** Vercel's cookieless page-view and speed measurement. */
export function Measurement() {
  return (
    <>
      <Analytics beforeSend={sanitize} />
      <SpeedInsights beforeSend={sanitize} />
    </>
  );
}
