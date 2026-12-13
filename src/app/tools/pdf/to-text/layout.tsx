import type { ReactNode } from "react";
import { ToolSeoFaqServer } from "@/components/ToolSeoFaqServer";
import { ToolBreadcrumbs } from "@/components/tool/ToolBreadcrumbs";
import { buildToolMetadata } from "@/lib/seo";

export const metadata = buildToolMetadata({
  title: "PDF to Text — Extract Text from a PDF | SuperTools",
  description:
    "Extract the text from a PDF to copy or save as .txt. Works on PDFs with selectable text (no OCR). Free, and read in your browser — never uploaded.",
  path: "/tools/pdf/to-text",
});

export default function ToolLayout({
  children,
}: Readonly<{
  children: ReactNode;
}>) {
  return (
    <>
      <ToolBreadcrumbs path="/tools/pdf/to-text" />
      {children}
      <ToolSeoFaqServer path="/tools/pdf/to-text" />
    </>
  );
}
