import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { faClock } from "@fortawesome/free-solid-svg-icons/faClock";
import { faCode } from "@fortawesome/free-solid-svg-icons/faCode";
import { faFilePdf } from "@fortawesome/free-solid-svg-icons/faFilePdf";
import { faFingerprint } from "@fortawesome/free-solid-svg-icons/faFingerprint";
import { faGlobe } from "@fortawesome/free-solid-svg-icons/faGlobe";
import { faHashtag } from "@fortawesome/free-solid-svg-icons/faHashtag";
import { faKey } from "@fortawesome/free-solid-svg-icons/faKey";
import { faLock } from "@fortawesome/free-solid-svg-icons/faLock";
import { faNetworkWired } from "@fortawesome/free-solid-svg-icons/faNetworkWired";
import { faPalette } from "@fortawesome/free-solid-svg-icons/faPalette";
import { faQrcode } from "@fortawesome/free-solid-svg-icons/faQrcode";
import { faShieldHalved } from "@fortawesome/free-solid-svg-icons/faShieldHalved";
import { ImageResponse } from "next/og";
import { encodeIco, glyphSvg, markSvg } from "@/lib/brand-mark";
import { OG_IMAGE_SIZE, SITE_NAME, SITE_TAGLINE } from "@/lib/metadata";

/*
 * Every brand image the site serves, drawn at build time so a redesign is a
 * code change rather than a round of re-exported files. The shapes are in
 * `brand-mark.ts`, the colours come from globals.css and the words from
 * `metadata.ts`:
 * - `renderCard`: the Open Graph card every page shares
 *   (`app/opengraph-image.tsx`).
 * - `renderFavicon`, `renderFaviconSvg`, `renderIcon`: the tab, search and
 *   home-screen icons (`app/favicon.ico`, `app/favicon.svg`, `app/icon.tsx`,
 *   `app/apple-icon.tsx`) and the structured-data logo
 *   (`app/logo.png/route.tsx`), the same mark the card and the header show.
 *
 * Assets live in `src/assets/brand/`, because ImageResponse reads no WOFF2:
 * Inter, the site's UI face, as TrueType cut from Google Fonts down to Latin
 * text (licence alongside). The same files as amaresh.me's.
 */

/** The light theme's hex tokens, the first block in globals.css. */
async function themeColours() {
  const css = await readFile(
    join(process.cwd(), "src/app/globals.css"),
    "utf8",
  );
  const token = (name: string) => {
    const value = css.match(new RegExp(`--${name}: (#[0-9a-f]{6});`))?.[1];
    if (!value) throw new Error(`globals.css has no hex value for --${name}`);
    return value;
  };
  return {
    background: token("background"),
    foreground: token("foreground"),
    primary: token("primary"),
    primaryForeground: token("primary-foreground"),
    muted: token("muted-foreground"),
    shell: token("shell-bg"),
    border: token("border"),
  };
}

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

function Svg({ svg, size }: { svg: string; size: number }) {
  return (
    // biome-ignore lint/performance/noImgElement: ImageResponse rasterizes this at build time.
    <img
      alt=""
      src={`data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`}
      width={size}
      height={size}
    />
  );
}

/** The card's art: a wall of tool tiles, running off the right-hand edge. */
const TILES = [
  [faCode, faKey, faPalette],
  [faFilePdf, faLock, faNetworkWired],
  [faHashtag, faQrcode, faShieldHalved],
  [faFingerprint, faClock, faGlobe],
];
/** The tiles filled with the brand colour. */
const FILLED = new Set([faLock, faHashtag, faGlobe]);

export async function renderCard(): Promise<ImageResponse> {
  const colours = await themeColours();
  // Laid out on a 1200x630 grid, drawn at the image's real size.
  const u = (value: number) => (value * OG_IMAGE_SIZE.width) / 1200;
  return new ImageResponse(
    <div
      style={{
        display: "flex",
        position: "relative",
        width: "100%",
        height: "100%",
        backgroundColor: colours.shell,
        color: colours.foreground,
        fontFamily: "Inter",
      }}
    >
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          justifyContent: "center",
          width: u(740),
          paddingLeft: u(72),
        }}
      >
        <Svg
          svg={markSvg({
            background: colours.primary,
            foreground: colours.primaryForeground,
          })}
          size={u(120)}
        />
        <div
          style={{
            marginTop: u(36),
            fontSize: u(108),
            fontWeight: 700,
            letterSpacing: u(-4),
            lineHeight: 1.1,
          }}
        >
          {SITE_NAME}
        </div>
        <div
          style={{
            marginTop: u(14),
            fontSize: u(34),
            fontWeight: 500,
          }}
        >
          {SITE_TAGLINE}
        </div>
        <div
          style={{
            marginTop: u(36),
            fontSize: u(26),
            fontWeight: 500,
            color: colours.muted,
          }}
        >
          supertoolsapp.com
        </div>
      </div>
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          position: "absolute",
          top: u(-27),
          left: u(796),
          gap: u(20),
        }}
      >
        {TILES.map((row, index) => (
          <div
            key={row[0].iconName}
            style={{
              display: "flex",
              gap: u(20),
              marginLeft: index % 2 ? u(-40) : u(40),
            }}
          >
            {row.map((icon) => (
              <div
                key={icon.iconName}
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  width: u(156),
                  height: u(156),
                  borderRadius: u(28),
                  border: `${u(2)}px solid ${FILLED.has(icon) ? colours.primary : colours.border}`,
                  backgroundColor: FILLED.has(icon)
                    ? colours.primary
                    : colours.background,
                }}
              >
                <Svg
                  svg={glyphSvg(
                    icon,
                    FILLED.has(icon)
                      ? colours.primaryForeground
                      : colours.foreground,
                  )}
                  size={u(76)}
                />
              </div>
            ))}
          </div>
        ))}
      </div>
    </div>,
    { ...OG_IMAGE_SIZE, fonts: await fonts() },
  );
}

/**
 * A square PNG of the mark alone, at any size. Pass `rounded: false` for the
 * Apple touch icon: iOS masks its own corners and paints transparent pixels
 * black.
 */
export async function renderIcon(
  size: number,
  { rounded = true }: { rounded?: boolean } = {},
): Promise<ImageResponse> {
  const { primary, primaryForeground } = await themeColours();
  return new ImageResponse(
    <Svg
      svg={markSvg({
        background: primary,
        foreground: primaryForeground,
        rounded,
      })}
      size={size}
    />,
    { width: size, height: size },
  );
}

export async function renderFaviconSvg(): Promise<string> {
  const { primary, primaryForeground } = await themeColours();
  return markSvg({ background: primary, foreground: primaryForeground });
}

/** Each size drawn on its own, so no browser has to shrink a larger one. */
export async function renderFavicon(): Promise<Uint8Array<ArrayBuffer>> {
  return encodeIco(
    await Promise.all(
      [16, 32, 48].map(async (size) => ({
        size,
        png: new Uint8Array(await (await renderIcon(size)).arrayBuffer()),
      })),
    ),
  );
}
