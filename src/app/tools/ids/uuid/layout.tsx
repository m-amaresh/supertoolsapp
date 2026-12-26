import type { ReactNode } from "react";
import { ToolSeoFaqServer } from "@/components/ToolSeoFaqServer";
import { ToolBreadcrumbs } from "@/components/tool/ToolBreadcrumbs";
import { buildToolMetadata } from "@/lib/seo";

export const metadata = buildToolMetadata({
  title: "UUID Generator — UUID v4, v7 & Nano ID | SuperTools",
  description:
    "Generate UUID v4, time-ordered UUID v7 or Nano IDs in bulk with the Web Crypto API. Free, RFC 9562 compliant and client-side: IDs never leave your browser.",
  path: "/tools/ids/uuid",
});

export default function ToolLayout({
  children,
}: Readonly<{
  children: ReactNode;
}>) {
  return (
    <>
      <ToolBreadcrumbs path="/tools/ids/uuid" />
      {children}
      <ToolSeoFaqServer path="/tools/ids/uuid" />
    </>
  );
}
