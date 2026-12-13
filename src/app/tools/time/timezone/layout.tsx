import type { ReactNode } from "react";
import { ToolSeoFaqServer } from "@/components/ToolSeoFaqServer";
import { ToolBreadcrumbs } from "@/components/tool/ToolBreadcrumbs";
import { buildToolMetadata } from "@/lib/seo";

export const metadata = buildToolMetadata({
  title: "Time Zone Converter — Convert Time Across Zones | SuperTools",
  description:
    "Convert a date and time between time zones — UTC, US, Europe, India, Asia, Australia — with daylight saving handled. Free and in your browser.",
  path: "/tools/time/timezone",
});

export default function ToolLayout({
  children,
}: Readonly<{
  children: ReactNode;
}>) {
  return (
    <>
      <ToolBreadcrumbs path="/tools/time/timezone" />
      {children}
      <ToolSeoFaqServer path="/tools/time/timezone" />
    </>
  );
}
