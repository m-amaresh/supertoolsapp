import { Analytics } from "@vercel/analytics/next";
import { SpeedInsights } from "@vercel/speed-insights/next";
import type { Metadata } from "next";
import { IBM_Plex_Mono, Inter } from "next/font/google";
import "./globals.css";
import { AppShell } from "@/components/AppShell";
import { ConsentManager } from "@/components/ConsentManager";
import { Footer } from "@/components/Footer";
import { GoogleAnalytics } from "@/components/GoogleAnalytics";
import { ThemeProvider } from "@/components/ThemeProvider";
import { GA_MEASUREMENT_ID, isAnalyticsConfigured } from "@/lib/analytics";
import {
  homeSocialMetadata,
  SITE_DESCRIPTION,
  SITE_NAME,
} from "@/lib/metadata";
import { GLOBAL_KEYWORDS } from "@/lib/seo";
import {
  AUTHOR_NAME,
  AUTHOR_URL,
  getSiteUrl,
  shouldIndexSite,
} from "@/lib/site";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  display: "swap",
});

const ibmPlexMono = IBM_Plex_Mono({
  subsets: ["latin"],
  variable: "--font-ibm-plex-mono",
  display: "swap",
  weight: ["400", "500", "600", "700"],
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
  ...homeSocialMetadata,
  robots: shouldIndexSite()
    ? { index: true, follow: true }
    : { index: false, follow: false },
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
        <Analytics />
        <SpeedInsights />
        {isAnalyticsConfigured() && <ConsentManager />}
      </body>
    </html>
  );
}
