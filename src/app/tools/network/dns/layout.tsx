import type { ReactNode } from "react";
import { ToolSeoFaqServer } from "@/components/ToolSeoFaqServer";
import { ToolBreadcrumbs } from "@/components/tool/ToolBreadcrumbs";
import { buildToolMetadata } from "@/lib/seo";

export const metadata = buildToolMetadata({
  title: "DNS Lookup — Check A, MX, TXT & NS Records | SuperTools",
  description:
    "Look up A, AAAA, CNAME, MX, TXT, NS, SOA and CAA records over DNS-over-HTTPS, straight from your browser to Cloudflare or Google. Free.",
  path: "/tools/network/dns",
  keywords: [
    "nslookup online",
    "dig online",
    "dns checker",
    "dns record lookup",
    "spf record check",
    "dmarc lookup",
    "dkim record lookup",
    "caa record lookup",
    "dns over https",
  ],
});

export default function ToolLayout({
  children,
}: Readonly<{ children: ReactNode }>) {
  return (
    <>
      <ToolBreadcrumbs path="/tools/network/dns" />
      {children}
      <ToolSeoFaqServer path="/tools/network/dns" />
    </>
  );
}
