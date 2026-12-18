import type { ReactNode } from "react";
import { ToolSeoFaqServer } from "@/components/ToolSeoFaqServer";
import { ToolBreadcrumbs } from "@/components/tool/ToolBreadcrumbs";
import { buildToolMetadata } from "@/lib/seo";

export const metadata = buildToolMetadata({
  title: "ML-KEM Key Exchange Simulator (Kyber, Alice and Bob) | SuperTools",
  description:
    "Run an ML-KEM key exchange between Alice and Bob step by step, tamper with the ciphertext and watch the secrets differ. Free and client-side.",
  path: "/tools/pqc/ml-kem-key-exchange",
});

export default function ToolLayout({
  children,
}: Readonly<{
  children: ReactNode;
}>) {
  return (
    <>
      <ToolBreadcrumbs path="/tools/pqc/ml-kem-key-exchange" />
      {children}
      <ToolSeoFaqServer path="/tools/pqc/ml-kem-key-exchange" />
    </>
  );
}
