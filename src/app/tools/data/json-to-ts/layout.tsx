import type { ReactNode } from "react";
import { ToolSeoFaqServer } from "@/components/ToolSeoFaqServer";
import { ToolBreadcrumbs } from "@/components/tool/ToolBreadcrumbs";
import { buildToolMetadata } from "@/lib/seo";

export const metadata = buildToolMetadata({
  title: "JSON to TypeScript — Generate Interfaces | SuperTools",
  description:
    "Generate TypeScript interfaces or types from JSON, with nested types, optional fields and unions inferred from your sample. Free and fully client-side.",
  path: "/tools/data/json-to-ts",
});

export default function ToolLayout({
  children,
}: Readonly<{
  children: ReactNode;
}>) {
  return (
    <>
      <ToolBreadcrumbs path="/tools/data/json-to-ts" />
      {children}
      <ToolSeoFaqServer path="/tools/data/json-to-ts" />
    </>
  );
}
