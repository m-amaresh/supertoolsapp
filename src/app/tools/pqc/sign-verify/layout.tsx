import type { ReactNode } from "react";
import { ToolSeoFaqServer } from "@/components/ToolSeoFaqServer";
import { ToolBreadcrumbs } from "@/components/tool/ToolBreadcrumbs";
import { buildToolMetadata } from "@/lib/seo";

export const metadata = buildToolMetadata({
  title: "PQC Sign & Verify Online: ML-DSA and SLH-DSA Signatures | SuperTools",
  description:
    "Sign text or files with ML-DSA (Dilithium) or SLH-DSA (SPHINCS+) and verify post-quantum signatures. Free, tested against NIST vectors, and client-side.",
  path: "/tools/pqc/sign-verify",
});

export default function ToolLayout({
  children,
}: Readonly<{
  children: ReactNode;
}>) {
  return (
    <>
      <ToolBreadcrumbs path="/tools/pqc/sign-verify" />
      {children}
      <ToolSeoFaqServer path="/tools/pqc/sign-verify" />
    </>
  );
}
