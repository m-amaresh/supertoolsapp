"use client";

import { Analytics } from "@vercel/analytics/next";
import { SpeedInsights } from "@vercel/speed-insights/next";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import { publicPaths } from "@/lib/public-paths";

const paths = new Set(publicPaths());

function publicUrl(path: string) {
  return location.origin + (paths.has(path) ? path : "/404");
}

function sanitize<T extends { url: string }>(event: T): T {
  return {
    ...event,
    url: publicUrl(new URL(event.url, location.origin).pathname),
  };
}

export function Measurement() {
  const path = usePathname();
  const lastPath = useRef<string | null>(null);
  useEffect(() => {
    if (!window.gtag || lastPath.current === path) return;
    lastPath.current = path;
    // The history event precedes this effect. Send the destination explicitly
    // and keep automatic history views disabled in GA4 Admin.
    const page = { page_location: publicUrl(path), page_referrer: "" };
    window.gtag("set", page);
    window.gtag("event", "page_view", page);
  }, [path]);
  return (
    <>
      <Analytics beforeSend={sanitize} />
      <SpeedInsights beforeSend={sanitize} />
    </>
  );
}
