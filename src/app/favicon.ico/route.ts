import { renderFavicon } from "@/lib/brand-image";

/* A plain route: Next generates every icon file but this one. */
export const dynamic = "force-static";

export async function GET() {
  return new Response(await renderFavicon(), {
    headers: { "Content-Type": "image/x-icon" },
  });
}
