import type { ReactNode } from "react";
import { ToolSeoFaqServer } from "@/components/ToolSeoFaqServer";
import { ToolBreadcrumbs } from "@/components/tool/ToolBreadcrumbs";
import { buildToolMetadata } from "@/lib/seo";

export const metadata = buildToolMetadata({
  title: "ML-KEM Encapsulate & Decapsulate Online (Kyber KEM) | SuperTools",
  description:
    "Encapsulate a shared secret to an ML-KEM-512, 768 or 1024 public key and decapsulate it with the private key. Free, tested against NIST vectors, and client-side.",
  path: "/tools/pqc/ml-kem-encapsulation",
});

export default function ToolLayout({
  children,
}: Readonly<{
  children: ReactNode;
}>) {
  return (
    <>
      <ToolBreadcrumbs path="/tools/pqc/ml-kem-encapsulation" />
      {children}
      <ToolSeoFaqServer path="/tools/pqc/ml-kem-encapsulation" />
    </>
  );
}
