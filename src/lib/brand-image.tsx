import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { icon } from "@fortawesome/fontawesome-svg-core";
import { faWrench } from "@fortawesome/free-solid-svg-icons/faWrench";
import { ImageResponse } from "next/og";

/*
 * Every brand image the site serves, drawn at build time so a redesign is a
 * code change rather than a round of re-exported files:
 * - `renderCard`: the Open Graph card every page shares
 *   (`app/opengraph-image.tsx`).
 * - `renderIcon`: the tab and home-screen icons (`app/icon.tsx`,
 *   `app/apple-icon.tsx`) and the structured-data logo
 *   (`app/logo.png/route.tsx`), the same mark the cards and the header show.
 *
 * Assets live in `src/assets/brand/`, because ImageResponse reads no WOFF2:
 * Inter, the site's UI face, as TrueType cut from Google Fonts down to Latin
 * text (licence alongside). The same files as amaresh.me's.
 */

export const OG_SIZE = { width: 1200, height: 630 };

// ImageResponse can't read CSS custom properties: these mirror the light
// theme's tokens in globals.css (`--background`, `--foreground`, `--primary`,
// `--primary-foreground`, `--muted-foreground`), so change both together.
const BACKGROUND = "#ffffff";
const FOREGROUND = "#202633";
const PRIMARY = "#2547f4";
const PRIMARY_FOREGROUND = "#ffffff";
const MUTED = "#505b6d";

const assets = join(process.cwd(), "src/assets/brand");

async function fonts() {
  const [inter500, inter700] = await Promise.all(
    ["inter-500.ttf", "inter-700.ttf"].map((file) =>
      readFile(join(assets, file)),
    ),
  );
  return [
    { name: "Inter", data: inter500, weight: 500 as const },
    { name: "Inter", data: inter700, weight: 700 as const },
  ];
}

/**
 * The site's mark: Font Awesome's wrench reversed out of a rounded square, as
 * in the header. `rounded: false` fills the square to its edges, for
 * platforms that cut their own corners.
 */
function BrandMark({
  size,
  rounded = true,
}: {
  size: number;
  rounded?: boolean;
}) {
  // ImageResponse consumes the Font Awesome asset directly at build time.
  const wrench = icon(faWrench, {
    attributes: { xmlns: "http://www.w3.org/2000/svg" },
    styles: { color: PRIMARY_FOREGROUND },
  }).html[0];
  const glyph = Math.round(size * 0.56);
  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        width: size,
        height: size,
        borderRadius: rounded ? Math.round(size * 0.22) : 0,
        backgroundColor: PRIMARY,
      }}
    >
      {/* biome-ignore lint/performance/noImgElement: ImageResponse rasterizes this asset at build time. */}
      <img
        alt=""
        src={`data:image/svg+xml;base64,${Buffer.from(wrench).toString("base64")}`}
        width={glyph}
        height={glyph}
      />
    </div>
  );
}

export async function renderCard(): Promise<ImageResponse> {
  return new ImageResponse(
    <div
      style={{
        display: "flex",
        alignItems: "center",
        width: "100%",
        height: "100%",
        padding: "0 72px",
        backgroundColor: BACKGROUND,
        color: FOREGROUND,
        fontFamily: "Inter",
      }}
    >
      <BrandMark size={328} />
      <div style={{ display: "flex", flexDirection: "column", marginLeft: 56 }}>
        <div
          style={{
            fontSize: 100,
            fontWeight: 700,
            letterSpacing: -3,
            lineHeight: 1.1,
          }}
        >
          SuperTools
        </div>
        <div style={{ marginTop: 18, fontSize: 34, fontWeight: 500 }}>
          Privacy-first browser developer tools
        </div>
        <div
          style={{ marginTop: 40, fontSize: 24, fontWeight: 500, color: MUTED }}
        >
          supertoolsapp.com
        </div>
      </div>
    </div>,
    { ...OG_SIZE, fonts: await fonts() },
  );
}

/**
 * A square icon of the mark alone, at any size. Pass `rounded: false` for the
 * Apple touch icon: iOS masks its own corners and paints transparent pixels
 * black.
 */
export async function renderIcon(
  size: number,
  { rounded = true }: { rounded?: boolean } = {},
): Promise<ImageResponse> {
  return new ImageResponse(<BrandMark size={size} rounded={rounded} />, {
    width: size,
    height: size,
  });
}
