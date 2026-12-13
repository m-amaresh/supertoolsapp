const LOCALHOST_URL = "http://localhost:3100";

/**
 * Canonical source for the repository link. Used by the header, the footer, and
 * the Organization `sameAs` entry, which has to agree with the visible links for
 * a search engine to tie the site to the GitHub profile as one entity.
 */
function repositoryUrl(): string {
  const url = new URL(
    process.env.NEXT_PUBLIC_GITHUB_REPO_URL?.trim() ||
      "https://github.com/m-amaresh/supertoolsapp",
  );
  if (
    url.protocol !== "https:" ||
    url.username ||
    url.password ||
    url.search ||
    url.hash
  ) {
    throw new Error("NEXT_PUBLIC_GITHUB_REPO_URL must be a public HTTPS URL");
  }
  return url.href;
}
export const GITHUB_REPO_URL = repositoryUrl();
const PRODUCTION_SITE_URL = "https://www.supertoolsapp.com";

/**
 * Bump when the Open Graph card's *design* changes. Why the URL needs a manual
 * version at all is explained on `socialImages` in `src/lib/metadata.ts`.
 */
export const OG_IMAGE_VERSION = "2";

/**
 * The person behind the site. `AUTHOR_ID` is the exact `@id` amaresh.me gives
 * its Person entity, so structured data on both sites resolves to one person
 * (the name is shared with other people, so the id carries the disambiguation).
 * Keep `sameAs` in line with that site's Person `sameAs`.
 */
export const AUTHOR_NAME = "Amaresh Mohapatra";
export const AUTHOR_URL = "https://www.amaresh.me";
const AUTHOR_ID = `${AUTHOR_URL}/#person`;

export const authorSchema = {
  "@type": "Person",
  "@id": AUTHOR_ID,
  name: AUTHOR_NAME,
  url: AUTHOR_URL,
  sameAs: [
    "https://www.linkedin.com/in/amaresh23",
    "https://github.com/m-amaresh",
  ],
} as const;

function normalizeUrl(url: string): string {
  const parsed = new URL(url);
  if (
    !["https:", "http:"].includes(parsed.protocol) ||
    parsed.username ||
    parsed.password ||
    parsed.pathname !== "/" ||
    parsed.search ||
    parsed.hash
  ) {
    throw new Error("NEXT_PUBLIC_SITE_URL must be an HTTP(S) origin");
  }
  return parsed.origin;
}

// Resolve the canonical site URL and keep CI/Vercel builds strict about config.
export function getSiteUrl(): string {
  const explicit = process.env.NEXT_PUBLIC_SITE_URL?.trim();
  if (explicit) return normalizeUrl(explicit);

  if (typeof window === "undefined" && (process.env.VERCEL || process.env.CI)) {
    throw new Error(
      "Missing env var: NEXT_PUBLIC_SITE_URL must be set in production builds",
    );
  }

  return process.env.VERCEL ? PRODUCTION_SITE_URL : LOCALHOST_URL;
}

/**
 * Preview and development deployments answer on `*.vercel.app` hosts that must
 * never enter the index — they are byte-identical duplicates of production.
 */
export function shouldIndexSite(): boolean {
  const env = process.env.VERCEL_ENV?.trim();
  return env ? env === "production" : process.env.NODE_ENV === "production";
}
