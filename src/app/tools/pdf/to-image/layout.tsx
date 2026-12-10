import type { ReactNode } from "react";
import { ToolSeoFaqServer } from "@/components/ToolSeoFaqServer";
import { ToolBreadcrumbs } from "@/components/tool/ToolBreadcrumbs";
import { buildToolMetadata } from "@/lib/seo";

export const metadata = buildToolMetadata({
  title: "PDF to JPG & PNG Converter Online — Free | SuperTools",
  description:
    "Convert PDF pages to PNG or JPG at 72, 150 or 300 DPI, one image per page, with a ZIP of them all. Runs entirely in your browser — nothing is ever uploaded.",
  path: "/tools/pdf/to-image",
  keywords: [
    "pdf to jpg",
    "pdf to png",
    "pdf to image",
    "convert pdf to image",
    "pdf page to image",
    "pdf to jpg high quality",
    "pdf to image no upload",
  ],
});

export default function ToolLayout({
  children,
}: Readonly<{
  children: ReactNode;
}>) {
  return (
    <>
      <ToolBreadcrumbs path="/tools/pdf/to-image" />
      {children}
      <ToolSeoFaqServer path="/tools/pdf/to-image" />
    </>
  );
}
