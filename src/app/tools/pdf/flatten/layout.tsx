import type { ReactNode } from "react";
import { ToolSeoFaqServer } from "@/components/ToolSeoFaqServer";
import { ToolBreadcrumbs } from "@/components/tool/ToolBreadcrumbs";
import { buildToolMetadata } from "@/lib/seo";

export const metadata = buildToolMetadata({
  title: "Flatten PDF — Flatten Forms & Annotations | SuperTools",
  description:
    "Flatten filled PDF forms, comments and stamps into the page so they can't be edited. Free, and processed in your browser — files are never uploaded.",
  path: "/tools/pdf/flatten",
});

export default function ToolLayout({
  children,
}: Readonly<{
  children: ReactNode;
}>) {
  return (
    <>
      <ToolBreadcrumbs path="/tools/pdf/flatten" />
      {children}
      <ToolSeoFaqServer path="/tools/pdf/flatten" />
    </>
  );
}
