import type { ReactNode } from "react";
import { ToolSeoFaqServer } from "@/components/ToolSeoFaqServer";
import { ToolBreadcrumbs } from "@/components/tool/ToolBreadcrumbs";
import { buildToolMetadata } from "@/lib/seo";

export const metadata = buildToolMetadata({
  title: "XML Formatter & Validator Online — Beautify & Minify | SuperTools",
  description:
    "Format, minify and check XML for well-formedness with line and column errors. Keeps entities, CDATA and mixed content intact. Runs locally — your XML never leaves the browser.",
  path: "/tools/data/xml",
});

export default function ToolLayout({
  children,
}: Readonly<{
  children: ReactNode;
}>) {
  return (
    <>
      <ToolBreadcrumbs path="/tools/data/xml" />
      {children}
      <ToolSeoFaqServer path="/tools/data/xml" />
    </>
  );
}
