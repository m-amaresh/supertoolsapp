import type { Metadata } from "next";
import localFont from "next/font/local";
import { Measurement } from "@/components/Measurement";
import "./globals.css";
import { AppShell } from "@/components/AppShell";
import { ConsentManager } from "@/components/ConsentManager";
import { Footer } from "@/components/Footer";
import { GoogleAnalytics } from "@/components/GoogleAnalytics";
import { ThemeProvider } from "@/components/ThemeProvider";
import { GA_MEASUREMENT_ID, isAnalyticsConfigured } from "@/lib/analytics";
import {
  homeSocialMetadata,
  pageRobots,
  SITE_DESCRIPTION,
  SITE_NAME,
  siteIcons,
} from "@/lib/metadata";
import { GLOBAL_KEYWORDS } from "@/lib/seo";
import { AUTHOR_NAME, AUTHOR_URL, getSiteUrl } from "@/lib/site";

const inter = localFont({
  src: "../assets/brand/inter.woff2",
  weight: "100 900",
  variable: "--font-inter",
  display: "swap",
});

const ibmPlexMono = localFont({
  preload: false,
  src: [
    { path: "../assets/brand/plex-mono-400.woff2", weight: "400" },
    { path: "../assets/brand/plex-mono-500.woff2", weight: "500" },
    { path: "../assets/brand/plex-mono-600.woff2", weight: "600" },
    { path: "../assets/brand/plex-mono-700.woff2", weight: "700" },
  ],
  variable: "--font-ibm-plex-mono",
  display: "swap",
});

export const metadata: Metadata = {
  metadataBase: new URL(getSiteUrl()),
  title: SITE_NAME,
  description: SITE_DESCRIPTION,
  applicationName: SITE_NAME,
  category: "Developer Tools",
  authors: [{ name: AUTHOR_NAME, url: AUTHOR_URL }],
  creator: AUTHOR_NAME,
  keywords: GLOBAL_KEYWORDS,
  alternates: {
    canonical: "/",
  },
  icons: siteIcons,
  ...homeSocialMetadata,
  robots: pageRobots(),
};

// suppressHydrationWarning on <html> is required by next-themes —
// it injects a script that sets the theme attribute before React hydrates.
export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning data-scroll-behavior="smooth">
      <body className={`${inter.variable} ${ibmPlexMono.variable}`}>
        {isAnalyticsConfigured() && (
          <GoogleAnalytics measurementId={GA_MEASUREMENT_ID} />
        )}
        <ThemeProvider>
          <AppShell footer={<Footer />}>{children}</AppShell>
        </ThemeProvider>
        {/* Vercel measurement runs independently of Google cookie consent. */}
        <Measurement />
        {isAnalyticsConfigured() && <ConsentManager />}
      </body>
    </html>
  );
}
