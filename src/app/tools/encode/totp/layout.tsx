import type { ReactNode } from "react";
import { ToolSeoFaqServer } from "@/components/ToolSeoFaqServer";
import { ToolBreadcrumbs } from "@/components/tool/ToolBreadcrumbs";
import { buildToolMetadata } from "@/lib/seo";

export const metadata = buildToolMetadata({
  title: "TOTP Generator — 2FA Authenticator Codes | SuperTools",
  description:
    "Get the current 2FA code from a TOTP secret or otpauth:// link, like Google Authenticator. RFC 6238, SHA-1/256/512. Secrets stay in your browser.",
  path: "/tools/encode/totp",
});

export default function ToolLayout({
  children,
}: Readonly<{
  children: ReactNode;
}>) {
  return (
    <>
      <ToolBreadcrumbs path="/tools/encode/totp" />
      {children}
      <ToolSeoFaqServer path="/tools/encode/totp" />
    </>
  );
}
