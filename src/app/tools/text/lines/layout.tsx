import type { ReactNode } from "react";
import { ToolSeoFaqServer } from "@/components/ToolSeoFaqServer";
import { ToolBreadcrumbs } from "@/components/tool/ToolBreadcrumbs";
import { buildToolMetadata } from "@/lib/seo";

export const metadata = buildToolMetadata({
  title: "Sort Lines & Remove Duplicate Lines Online | SuperTools",
  description:
    "Sort lines A–Z, naturally or by length, remove duplicate and empty lines, trim and reverse — as you type. Free and fully client-side.",
  path: "/tools/text/lines",
});

export default function ToolLayout({
  children,
}: Readonly<{
  children: ReactNode;
}>) {
  return (
    <>
      <ToolBreadcrumbs path="/tools/text/lines" />
      {children}
      <ToolSeoFaqServer path="/tools/text/lines" />
    </>
  );
}
