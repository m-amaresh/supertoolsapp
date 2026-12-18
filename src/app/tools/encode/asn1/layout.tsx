import type { ReactNode } from "react";
import { ToolSeoFaqServer } from "@/components/ToolSeoFaqServer";
import { ToolBreadcrumbs } from "@/components/tool/ToolBreadcrumbs";
import { buildToolMetadata } from "@/lib/seo";

export const metadata = buildToolMetadata({
  title: "ASN.1 DER Decoder Online: Certificates, Keys, PEM | SuperTools",
  description:
    "Decode ASN.1 DER, PEM, Base64 or hex into a readable tree of certificates, keys and signatures, with post-quantum OIDs named. Free and client-side.",
  path: "/tools/encode/asn1",
});

export default function ToolLayout({
  children,
}: Readonly<{
  children: ReactNode;
}>) {
  return (
    <>
      <ToolBreadcrumbs path="/tools/encode/asn1" />
      {children}
      <ToolSeoFaqServer path="/tools/encode/asn1" />
    </>
  );
}
