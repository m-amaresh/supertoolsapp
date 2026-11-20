import type { ReactNode } from "react";
import { ToolSeoFaqServer } from "@/components/ToolSeoFaqServer";
import { ToolBreadcrumbs } from "@/components/tool/ToolBreadcrumbs";
import { buildToolMetadata } from "@/lib/seo";

export const metadata = buildToolMetadata({
  title: "JWT Verifier & Signer Online — HS256, RS256, ES256 | SuperTools",
  description:
    "Verify JWT signatures and sign new tokens with HMAC, RSA, RSA-PSS, ECDSA or EdDSA using a secret, PEM or JWK. Runs locally via Web Crypto — keys never leave your browser.",
  path: "/tools/encode/jwt-verify",
});

export default function ToolLayout({
  children,
}: Readonly<{
  children: ReactNode;
}>) {
  return (
    <>
      <ToolBreadcrumbs path="/tools/encode/jwt-verify" />
      {children}
      <ToolSeoFaqServer path="/tools/encode/jwt-verify" />
    </>
  );
}
