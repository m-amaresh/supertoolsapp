import type { ReactNode } from "react";
import { ToolSeoFaqServer } from "@/components/ToolSeoFaqServer";
import { ToolBreadcrumbs } from "@/components/tool/ToolBreadcrumbs";
import { buildToolMetadata } from "@/lib/seo";

export const metadata = buildToolMetadata({
  title: "Strong Password & Passphrase Generator — Secure | SuperTools",
  description:
    "Generate strong random passwords or EFF-wordlist passphrases with an honest strength estimate. Built on Web Crypto and fully client-side — nothing is transmitted.",
  path: "/tools/ids/password",
});

export default function ToolLayout({
  children,
}: Readonly<{
  children: ReactNode;
}>) {
  return (
    <>
      <ToolBreadcrumbs path="/tools/ids/password" />
      {children}
      <ToolSeoFaqServer path="/tools/ids/password" />
    </>
  );
}
