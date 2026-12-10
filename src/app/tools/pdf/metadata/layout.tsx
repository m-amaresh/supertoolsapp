import type { ReactNode } from "react";
import { ToolSeoFaqServer } from "@/components/ToolSeoFaqServer";
import { ToolBreadcrumbs } from "@/components/tool/ToolBreadcrumbs";
import { buildToolMetadata } from "@/lib/seo";

export const metadata = buildToolMetadata({
  title: "Remove PDF Metadata Online — View & Strip Author Info | SuperTools",
  description:
    "See the author, title, software and dates stored in a PDF, then remove them, XMP included. Runs entirely in your browser — nothing is ever uploaded.",
  path: "/tools/pdf/metadata",
  keywords: [
    "remove pdf metadata",
    "pdf metadata remover",
    "view pdf metadata",
    "remove author from pdf",
    "strip pdf metadata",
    "pdf metadata viewer",
    "clean pdf metadata",
  ],
});

export default function ToolLayout({
  children,
}: Readonly<{
  children: ReactNode;
}>) {
  return (
    <>
      <ToolBreadcrumbs path="/tools/pdf/metadata" />
      {children}
      <ToolSeoFaqServer path="/tools/pdf/metadata" />
    </>
  );
}
