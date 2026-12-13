import type { ReactNode } from "react";
import { ToolSeoFaqServer } from "@/components/ToolSeoFaqServer";
import { ToolBreadcrumbs } from "@/components/tool/ToolBreadcrumbs";
import { buildToolMetadata } from "@/lib/seo";

export const metadata = buildToolMetadata({
  title: "Date Difference Calculator — Days Between Dates | SuperTools",
  description:
    "Count days, weeks, months and business days between two dates, or add and subtract days, weeks, months or years. Free and in your browser.",
  path: "/tools/time/date-diff",
});

export default function ToolLayout({
  children,
}: Readonly<{
  children: ReactNode;
}>) {
  return (
    <>
      <ToolBreadcrumbs path="/tools/time/date-diff" />
      {children}
      <ToolSeoFaqServer path="/tools/time/date-diff" />
    </>
  );
}
