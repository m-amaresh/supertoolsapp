import type { ReactNode } from "react";
import { ToolSeoFaqServer } from "@/components/ToolSeoFaqServer";
import { ToolBreadcrumbs } from "@/components/tool/ToolBreadcrumbs";
import { buildToolMetadata } from "@/lib/seo";

export const metadata = buildToolMetadata({
  title: "ML-DSA & SLH-DSA Key Generator — Post-Quantum | SuperTools",
  description:
    "Generate ML-DSA (Dilithium) or SLH-DSA (SPHINCS+) post-quantum signature key pairs in hex or Base64. Free, tested against NIST vectors, and client-side.",
  path: "/tools/pqc/ml-dsa-keygen",
});

export default function ToolLayout({
  children,
}: Readonly<{
  children: ReactNode;
}>) {
  return (
    <>
      <ToolBreadcrumbs path="/tools/pqc/ml-dsa-keygen" />
      {children}
      <ToolSeoFaqServer path="/tools/pqc/ml-dsa-keygen" />
    </>
  );
}
