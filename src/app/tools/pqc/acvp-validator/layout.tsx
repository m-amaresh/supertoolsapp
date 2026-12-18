import type { ReactNode } from "react";
import { ToolSeoFaqServer } from "@/components/ToolSeoFaqServer";
import { ToolBreadcrumbs } from "@/components/tool/ToolBreadcrumbs";
import { buildToolMetadata } from "@/lib/seo";

export const metadata = buildToolMetadata({
  title:
    "NIST ACVP Test Vector Validator: ML-KEM, ML-DSA, SLH-DSA | SuperTools",
  description:
    "Check your ML-KEM, ML-DSA or SLH-DSA implementation's ACVP answers against NIST's expected results. Free, private, and runs in your browser.",
  path: "/tools/pqc/acvp-validator",
});

export default function ToolLayout({
  children,
}: Readonly<{
  children: ReactNode;
}>) {
  return (
    <>
      <ToolBreadcrumbs path="/tools/pqc/acvp-validator" />
      {children}
      <ToolSeoFaqServer path="/tools/pqc/acvp-validator" />
    </>
  );
}
