import type { ReactNode } from "react";
import { ToolSeoFaqServer } from "@/components/ToolSeoFaqServer";
import { ToolBreadcrumbs } from "@/components/tool/ToolBreadcrumbs";
import { buildToolMetadata } from "@/lib/seo";

export const metadata = buildToolMetadata({
  title: "Rotate PDF Pages Online — Turn Pages Free | SuperTools",
  description:
    "Rotate every page of a PDF or just the ones you pick, 90° or 180°, and preview the result first. Runs entirely in your browser — nothing is ever uploaded.",
  path: "/tools/pdf/rotate",
  keywords: [
    "rotate pdf",
    "rotate pdf pages",
    "turn pdf page",
    "fix sideways pdf",
    "rotate pdf online",
    "rotate single page pdf",
    "rotate pdf no upload",
  ],
});

export default function ToolLayout({
  children,
}: Readonly<{
  children: ReactNode;
}>) {
  return (
    <>
      <ToolBreadcrumbs path="/tools/pdf/rotate" />
      {children}
      <ToolSeoFaqServer path="/tools/pdf/rotate" />
    </>
  );
}
