import type { ReactNode } from "react";
import { ToolSeoFaqServer } from "@/components/ToolSeoFaqServer";
import { ToolBreadcrumbs } from "@/components/tool/ToolBreadcrumbs";
import { buildToolMetadata } from "@/lib/seo";

export const metadata = buildToolMetadata({
  title: "JPG & PNG to PDF Converter Online — Free | SuperTools",
  description:
    "Combine photos, scans and screenshots into one PDF, a page per image, in the order you choose. JPGs go in without re-compression. Nothing is ever uploaded.",
  path: "/tools/pdf/from-images",
  keywords: [
    "jpg to pdf",
    "png to pdf",
    "image to pdf",
    "images to pdf",
    "convert photos to pdf",
    "combine images into pdf",
    "jpg to pdf no upload",
  ],
});

export default function ToolLayout({
  children,
}: Readonly<{
  children: ReactNode;
}>) {
  return (
    <>
      <ToolBreadcrumbs path="/tools/pdf/from-images" />
      {children}
      <ToolSeoFaqServer path="/tools/pdf/from-images" />
    </>
  );
}
