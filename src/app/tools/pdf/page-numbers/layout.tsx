import type { ReactNode } from "react";
import { ToolSeoFaqServer } from "@/components/ToolSeoFaqServer";
import { ToolBreadcrumbs } from "@/components/tool/ToolBreadcrumbs";
import { buildToolMetadata } from "@/lib/seo";

export const metadata = buildToolMetadata({
  title: "Add Page Numbers to PDF — Headers & Footers | SuperTools",
  description:
    "Add page numbers, headers or footers to a PDF in any corner, with Page 1 of 9 formats and a skippable cover. Free, processed in your browser.",
  path: "/tools/pdf/page-numbers",
});

export default function ToolLayout({
  children,
}: Readonly<{
  children: ReactNode;
}>) {
  return (
    <>
      <ToolBreadcrumbs path="/tools/pdf/page-numbers" />
      {children}
      <ToolSeoFaqServer path="/tools/pdf/page-numbers" />
    </>
  );
}
