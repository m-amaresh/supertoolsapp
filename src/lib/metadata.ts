import type { Metadata } from "next";
import { OG_IMAGE_VERSION, shouldIndexSite } from "@/lib/site";

export const SITE_NAME = "SuperTools";
export const SITE_DESCRIPTION =
  "Fast, privacy-first developer utilities that run 100% in your browser";
export const SITE_TAGLINE = "Privacy-first browser developer tools";
export const OG_IMAGE_ALT = `${SITE_NAME} - ${SITE_TAGLINE}`;
/** Twice the usual 1200x630, for high-resolution screens. */
export const OG_IMAGE_SIZE = { width: 2400, height: 1260 };

/** Keep general and Google-specific directives aligned on every route. */
export function pageRobots(noindex = false): Metadata["robots"] {
  const index = shouldIndexSite() && !noindex;
  return {
    index,
    follow: shouldIndexSite(),
    googleBot: {
      index,
      follow: shouldIndexSite(),
      ...(index && {
        "max-image-preview": "large" as const,
        "max-snippet": -1,
        "max-video-preview": -1,
      }),
    },
  };
}

/**
 * The site's one Open Graph card, drawn by `app/opengraph-image.tsx` (see
 * `src/lib/brand-image.tsx`) and named on every route.
 *
 * Named explicitly rather than left to Next: a child's `openGraph` replaces
 * the parent's wholesale, so pages would otherwise ship no image, and the
 * content hash Next appends tracks the route file, not the renderer it calls.
 * `OG_IMAGE_VERSION` is the cache-buster instead: LinkedIn, Slack and X cache
 * by URL indefinitely.
 */
const socialImages = [
  {
    url: `/opengraph-image?v=${OG_IMAGE_VERSION}`,
    ...OG_IMAGE_SIZE,
    type: "image/png",
    alt: OG_IMAGE_ALT,
  },
];

/**
 * Named explicitly because Next's own tags would leave out the two favicon
 * routes. The ICO lists its sizes, so browsers that read SVG prefer the SVG.
 */
export const siteIcons: Metadata["icons"] = {
  icon: [
    { url: "/favicon.ico", type: "image/x-icon", sizes: "16x16 32x32 48x48" },
    { url: "/favicon.svg", type: "image/svg+xml", sizes: "any" },
    { url: "/icon", type: "image/png", sizes: "192x192" },
  ],
  apple: { url: "/apple-icon", type: "image/png", sizes: "180x180" },
};

type PageMetadataOptions = {
  /** The document title. Pages here carry the brand in it themselves. */
  title: string;
  description: string;
  path: `/${string}`;
  /** The cards' title and description, where they differ from the page's. */
  socialTitle?: string;
  socialDescription?: string;
  /**
   * Keep the page out of the index while still following its links, so it
   * passes equity onward. Anything marked here must also stay out of
   * `sitemapPaths()` — a noindex URL in the sitemap is a contradiction.
   */
  noindex?: boolean;
};

/**
 * The Open Graph and Twitter cards for one URL. Shared by the root layout and
 * `createPageMetadata`, so every card carries the same site name and image.
 */
function socialMetadata({
  title,
  description,
  path,
}: {
  title: string;
  description: string;
  path: `/${string}`;
}): Pick<Metadata, "openGraph" | "twitter"> {
  return {
    openGraph: {
      title,
      description,
      url: path,
      siteName: SITE_NAME,
      locale: "en_US",
      type: "website",
      images: socialImages,
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      images: socialImages,
    },
  };
}

/** Route metadata that stays aligned across search, Open Graph, and Twitter. */
export function createPageMetadata({
  title,
  description,
  path,
  socialTitle = title,
  socialDescription = description,
  noindex = false,
}: PageMetadataOptions): Metadata {
  return {
    title,
    description,
    alternates: { canonical: path },
    robots: pageRobots(noindex),
    ...socialMetadata({
      title: socialTitle,
      description: socialDescription,
      path,
    }),
  };
}

/**
 * The home page's cards. Set by the root layout as every route's default, and
 * again by the home page itself: there, a page-level value is what outranks
 * the hash-versioned URL Next would otherwise give the root card.
 */
export const homeSocialMetadata = socialMetadata({
  title: SITE_NAME,
  description: SITE_DESCRIPTION,
  path: "/",
});
