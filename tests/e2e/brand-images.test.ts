import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { type RunningServer, startProductionServer } from "./server";

/**
 * The icons and the social card, as served. They are drawn at build time and
 * named by hand in the metadata, so nothing else notices a tag that points at
 * nothing, or at an image of another size.
 */
const pngSize = (png: DataView) => `${png.getUint32(16)}x${png.getUint32(20)}`;

describe("brand images", () => {
  let server: RunningServer;
  let html: string;

  beforeAll(async () => {
    server = await startProductionServer();
    html = await (await fetch(`${server.baseUrl}/tools/data/json`)).text();
  }, 120_000);

  afterAll(async () => {
    await server?.stop();
  });

  async function get(path: string) {
    const response = await fetch(`${server.baseUrl}${path}`);
    expect(response.status, path).toBe(200);
    // Google may use them in search results.
    expect(response.headers.get("x-robots-tag"), path).toBeNull();
    return {
      type: response.headers.get("content-type"),
      bytes: await response.arrayBuffer(),
    };
  }

  it("links every icon, each at the size it declares", async () => {
    const links = [...html.matchAll(/<link rel="[^"]*icon"[^>]*>/g)].map(
      ([tag]) => ({
        path: tag.match(/href="([^"]+)"/)?.[1] ?? "",
        type: tag.match(/type="([^"]+)"/)?.[1],
        sizes: tag.match(/sizes="([^"]+)"/)?.[1],
      }),
    );
    expect(links.map(({ path }) => path)).toEqual([
      "/favicon.ico",
      "/favicon.svg",
      "/icon",
      "/apple-icon",
    ]);
    for (const { path, type, sizes } of links) {
      const icon = await get(path);
      expect(icon.type, path).toContain(type);
      if (type === "image/png") {
        expect(pngSize(new DataView(icon.bytes)), path).toBe(sizes);
      }
    }
  });

  it("packs a separate image for each tab size into favicon.ico", async () => {
    const { bytes } = await get("/favicon.ico");
    const ico = new DataView(bytes);
    const sizes = Array.from({ length: ico.getUint16(4, true) }, (_, index) =>
      pngSize(new DataView(bytes, ico.getUint32(6 + index * 16 + 12, true))),
    );
    expect(sizes).toEqual(["16x16", "32x32", "48x48"]);
  });

  it("serves the social card at the size the page declares", async () => {
    const meta = (property: string) =>
      html.match(new RegExp(`property="${property}" content="([^"]+)"`))?.[1];
    const url = new URL(meta("og:image") ?? "");
    const card = await get(`${url.pathname}${url.search}`);
    expect(pngSize(new DataView(card.bytes))).toBe(
      `${meta("og:image:width")}x${meta("og:image:height")}`,
    );
    // WhatsApp drops previews much larger than this.
    expect(card.bytes.byteLength).toBeLessThan(300_000);
  });
});
