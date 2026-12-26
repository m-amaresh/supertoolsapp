import { renderFaviconSvg } from "@/lib/brand-image";

export const dynamic = "force-static";

export async function GET() {
  return new Response(await renderFaviconSvg(), {
    headers: { "Content-Type": "image/svg+xml" },
  });
}
