import type { ReactNode } from "react";
import { ToolSeoFaqServer } from "@/components/ToolSeoFaqServer";
import { ToolBreadcrumbs } from "@/components/tool/ToolBreadcrumbs";
import { buildToolMetadata } from "@/lib/seo";

export const metadata = buildToolMetadata({
  title: "Compress PDF Online — Reduce PDF File Size Free | SuperTools",
  description:
    "Reduce PDF file size losslessly or by re-encoding images as JPEG. Shows the size before and after. Runs entirely in your browser — nothing is ever uploaded.",
  path: "/tools/pdf/compress",
  keywords: [
    "compress pdf",
    "reduce pdf size",
    "pdf compressor",
    "shrink pdf",
    "make pdf smaller",
    "optimize pdf",
    "compress pdf without losing quality",
    "compress pdf no upload",
  ],
});

export default function ToolLayout({
  children,
}: Readonly<{
  children: ReactNode;
}>) {
  return (
    <>
      <ToolBreadcrumbs path="/tools/pdf/compress" />
      {children}
      <ToolSeoFaqServer path="/tools/pdf/compress" />
    </>
  );
}
