import type { ReactNode } from "react";
import { ToolSeoFaqServer } from "@/components/ToolSeoFaqServer";
import { ToolBreadcrumbs } from "@/components/tool/ToolBreadcrumbs";
import { buildToolMetadata } from "@/lib/seo";

export const metadata = buildToolMetadata({
  title: "Compare PDFs — Find Text Differences | SuperTools",
  description:
    "Compare the text of two PDF files line by line. Works on PDFs with selectable text (no OCR). Free, and read in your browser — nothing is uploaded.",
  path: "/tools/pdf/compare",
});

export default function ToolLayout({
  children,
}: Readonly<{
  children: ReactNode;
}>) {
  return (
    <>
      <ToolBreadcrumbs path="/tools/pdf/compare" />
      {children}
      <ToolSeoFaqServer path="/tools/pdf/compare" />
    </>
  );
}
