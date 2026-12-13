import type { ReactNode } from "react";
import { ToolSeoFaqServer } from "@/components/ToolSeoFaqServer";
import { ToolBreadcrumbs } from "@/components/tool/ToolBreadcrumbs";
import { buildToolMetadata } from "@/lib/seo";

export const metadata = buildToolMetadata({
  title: "Color Converter & WCAG Contrast Checker — HEX, RGB, HSL | SuperTools",
  description:
    "Convert colors between HEX, RGB, HSL, and OKLCH, check WCAG AA/AAA contrast, and generate palettes. Free, instant and fully client-side.",
  path: "/tools/data/color",
});

export default function ToolLayout({
  children,
}: Readonly<{
  children: ReactNode;
}>) {
  return (
    <>
      <ToolBreadcrumbs path="/tools/data/color" />
      {children}
      <ToolSeoFaqServer path="/tools/data/color" />
    </>
  );
}
