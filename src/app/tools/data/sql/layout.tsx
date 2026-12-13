import type { ReactNode } from "react";
import { ToolSeoFaqServer } from "@/components/ToolSeoFaqServer";
import { ToolBreadcrumbs } from "@/components/tool/ToolBreadcrumbs";
import { buildToolMetadata } from "@/lib/seo";

export const metadata = buildToolMetadata({
  title: "SQL Formatter — Beautify SQL Online | SuperTools",
  description:
    "Format SQL for PostgreSQL, MySQL, SQL Server, SQLite, BigQuery and more, with keyword case and indent options. Free and fully client-side.",
  path: "/tools/data/sql",
});

export default function ToolLayout({
  children,
}: Readonly<{
  children: ReactNode;
}>) {
  return (
    <>
      <ToolBreadcrumbs path="/tools/data/sql" />
      {children}
      <ToolSeoFaqServer path="/tools/data/sql" />
    </>
  );
}
