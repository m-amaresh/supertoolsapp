import type { ReactNode } from "react";
import { ToolSeoFaqServer } from "@/components/ToolSeoFaqServer";
import { ToolBreadcrumbs } from "@/components/tool/ToolBreadcrumbs";
import { buildToolMetadata } from "@/lib/seo";

export const metadata = buildToolMetadata({
  title: "Word Counter & Character Counter | SuperTools",
  description:
    "Count words, characters, sentences and paragraphs, with reading and speaking time and UTF-8 size. Free, instant and fully client-side.",
  path: "/tools/text/count",
});

export default function ToolLayout({
  children,
}: Readonly<{
  children: ReactNode;
}>) {
  return (
    <>
      <ToolBreadcrumbs path="/tools/text/count" />
      {children}
      <ToolSeoFaqServer path="/tools/text/count" />
    </>
  );
}
