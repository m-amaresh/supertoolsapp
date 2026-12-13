import type { ReactNode } from "react";
import { ToolSeoFaqServer } from "@/components/ToolSeoFaqServer";
import { ToolBreadcrumbs } from "@/components/tool/ToolBreadcrumbs";
import { buildToolMetadata } from "@/lib/seo";

export const metadata = buildToolMetadata({
  title: "Organize PDF Pages — Reorder, Rotate & Delete | SuperTools",
  description:
    "Reorder, rotate, duplicate and delete PDF pages with thumbnails, then save a new PDF. Free, and processed in your browser — files are never uploaded.",
  path: "/tools/pdf/organize",
});

export default function ToolLayout({
  children,
}: Readonly<{
  children: ReactNode;
}>) {
  return (
    <>
      <ToolBreadcrumbs path="/tools/pdf/organize" />
      {children}
      <ToolSeoFaqServer path="/tools/pdf/organize" />
    </>
  );
}
