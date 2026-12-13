import type { ReactNode } from "react";
import { ToolSeoFaqServer } from "@/components/ToolSeoFaqServer";
import { ToolBreadcrumbs } from "@/components/tool/ToolBreadcrumbs";
import { buildToolMetadata } from "@/lib/seo";

export const metadata = buildToolMetadata({
  title: "Add Watermark to PDF — Text Watermark Online | SuperTools",
  description:
    "Stamp a text watermark like CONFIDENTIAL or DRAFT on every PDF page, diagonal or level, with your colour and opacity. Free, in your browser.",
  path: "/tools/pdf/watermark",
});

export default function ToolLayout({
  children,
}: Readonly<{
  children: ReactNode;
}>) {
  return (
    <>
      <ToolBreadcrumbs path="/tools/pdf/watermark" />
      {children}
      <ToolSeoFaqServer path="/tools/pdf/watermark" />
    </>
  );
}
