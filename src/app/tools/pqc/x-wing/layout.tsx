import type { ReactNode } from "react";
import { ToolSeoFaqServer } from "@/components/ToolSeoFaqServer";
import { ToolBreadcrumbs } from "@/components/tool/ToolBreadcrumbs";
import { buildToolMetadata } from "@/lib/seo";

export const metadata = buildToolMetadata({
  title: "X-Wing Hybrid KEM Online: ML-KEM-768 + X25519 | SuperTools",
  description:
    "Encapsulate and decapsulate with X-Wing, the hybrid of ML-KEM-768 and X25519. Free, tested against the IETF draft's vectors, and client-side.",
  path: "/tools/pqc/x-wing",
});

export default function ToolLayout({
  children,
}: Readonly<{
  children: ReactNode;
}>) {
  return (
    <>
      <ToolBreadcrumbs path="/tools/pqc/x-wing" />
      {children}
      <ToolSeoFaqServer path="/tools/pqc/x-wing" />
    </>
  );
}
