import type { Metadata } from "next";
import { ToolDirectory } from "@/components/tool/ToolDirectory";
import { homeSocialMetadata } from "@/lib/metadata";
import { GLOBAL_KEYWORDS } from "@/lib/seo";
import { authorSchema, GITHUB_REPO_URL, getSiteUrl } from "@/lib/site";

const siteUrl = getSiteUrl();

export const metadata: Metadata = {
  title: "SuperTools | Privacy-First Browser Developer Tools",
  description:
    "Free developer tools that run in your browser: encoding, data formatting, cryptography, post-quantum crypto, PDFs, text, IDs, networking and time.",
  keywords: GLOBAL_KEYWORDS,
  alternates: {
    canonical: "/",
  },
  ...homeSocialMetadata,
};

export default function Home() {
  const websiteSchema = {
    "@context": "https://schema.org",
    "@type": "WebSite",
    name: "SuperTools",
    url: siteUrl,
    description:
      "Privacy-first browser developer utilities with client-side processing.",
  };

  const appSchema = {
    "@context": "https://schema.org",
    "@type": "SoftwareApplication",
    name: "SuperTools",
    applicationCategory: "DeveloperApplication",
    operatingSystem: "Web",
    offers: {
      "@type": "Offer",
      price: "0",
      priceCurrency: "USD",
    },
    url: siteUrl,
  };

  const organizationSchema = {
    "@context": "https://schema.org",
    "@type": "Organization",
    name: "SuperTools",
    url: siteUrl,
    logo: `${siteUrl}/logo.png`,
    description:
      "Privacy-first browser developer utilities with client-side processing.",
    sameAs: [GITHUB_REPO_URL],
    founder: authorSchema,
  };

  return (
    <>
      <script type="application/ld+json">
        {JSON.stringify(websiteSchema)}
      </script>
      <script type="application/ld+json">{JSON.stringify(appSchema)}</script>
      <script type="application/ld+json">
        {JSON.stringify(organizationSchema)}
      </script>
      <script type="application/ld+json">{JSON.stringify(authorSchema)}</script>
      <ToolDirectory />
    </>
  );
}
