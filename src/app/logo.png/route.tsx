import { renderIcon } from "@/lib/brand-image";

/*
 * The Organization `logo` in the site's structured data. A plain route rather
 * than an icon file, because Google wants that logo crawlable and indexable,
 * and `/icon` and `/apple-icon` are noindex (see next.config.ts). 512px clears
 * Google's 112px minimum with room to spare.
 */
export const dynamic = "force-static";

export function GET() {
  return renderIcon(512);
}
