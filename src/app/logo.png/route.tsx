import { renderIcon } from "@/lib/brand-image";

/*
 * The Organization `logo` in the site's structured data, at a URL of its own.
 * 512px clears Google's 112px minimum with room to spare.
 */
export const dynamic = "force-static";

export function GET() {
  return renderIcon(512);
}
