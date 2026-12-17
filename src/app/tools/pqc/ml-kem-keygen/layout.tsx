import type { ReactNode } from "react";
import { ToolSeoFaqServer } from "@/components/ToolSeoFaqServer";
import { ToolBreadcrumbs } from "@/components/tool/ToolBreadcrumbs";
import { buildToolMetadata } from "@/lib/seo";

export const metadata = buildToolMetadata({
  title: "ML-KEM-768 Key Generator — Post-Quantum Kyber Keys | SuperTools",
  description:
    "Generate ML-KEM-768 (FIPS 203, Kyber) public and private keys in hex or Base64. Free, checked against NIST vectors, and fully client-side — keys never leave your browser.",
  path: "/tools/pqc/ml-kem-keygen",
});

export default function ToolLayout({
  children,
}: Readonly<{
  children: ReactNode;
}>) {
  return (
    <>
      <ToolBreadcrumbs path="/tools/pqc/ml-kem-keygen" />
      {children}
      <ToolSeoFaqServer path="/tools/pqc/ml-kem-keygen" />
    </>
  );
}
