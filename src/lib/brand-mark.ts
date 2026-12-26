import type { IconDefinition } from "@fortawesome/fontawesome-svg-core";
import { faWrench } from "@fortawesome/free-solid-svg-icons/faWrench";

/*
 * The shapes behind the brand images, as SVG text, and the ICO container.
 * `brand-image.tsx` turns them into PNGs.
 */

/**
 * The wrench's own bounds. Font Awesome's 576x512 box cuts off the end of the
 * handle, which reaches y = 520: browsers let it overflow, image renderers
 * don't.
 */
const WRENCH = { x: 24, y: 0, size: 520 };

/**
 * The glyph's share of the tile. At 16, 32 and 48px it comes to 10, 20 and
 * 30px with whole-pixel margins, so its edges stay sharp in a browser tab.
 */
const GLYPH_SCALE = 0.625;

function pathData({ icon: [, , , , path] }: IconDefinition): string {
  return Array.isArray(path) ? path.join("") : path;
}

/**
 * The site's mark: the wrench reversed out of a solid tile, as in the header.
 * `rounded: false` fills the square to its edges, for platforms that cut their
 * own corners.
 */
export function markSvg({
  background,
  foreground,
  rounded = true,
}: {
  background: string;
  foreground: string;
  rounded?: boolean;
}): string {
  const tile = WRENCH.size / GLYPH_SCALE;
  const inset = (tile - WRENCH.size) / 2;
  const radius = rounded ? Math.round(tile * 0.22) : 0;
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${tile} ${tile}">` +
    `<rect width="${tile}" height="${tile}" rx="${radius}" fill="${background}"/>` +
    `<path transform="translate(${inset - WRENCH.x} ${inset - WRENCH.y})" fill="${foreground}" d="${pathData(faWrench)}"/>` +
    "</svg>"
  );
}

/** A tool icon on its own, padded so that nothing outside its box is cut. */
export function glyphSvg(icon: IconDefinition, color: string): string {
  const [width, height] = icon.icon;
  const side = Math.max(width, height) + 64;
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${(width - side) / 2} ${(height - side) / 2} ${side} ${side}">` +
    `<path fill="${color}" d="${pathData(icon)}"/>` +
    "</svg>"
  );
}

/** Pack square PNGs, one per size, into a single ICO file. */
export function encodeIco(
  images: readonly { size: number; png: Uint8Array }[],
): Uint8Array<ArrayBuffer> {
  const HEADER = 6;
  const ENTRY = 16;
  let offset = HEADER + ENTRY * images.length;
  const file = new Uint8Array(
    images.reduce((total, { png }) => total + png.length, offset),
  );
  const view = new DataView(file.buffer);
  view.setUint16(2, 1, true); // type: icon
  view.setUint16(4, images.length, true);
  images.forEach(({ size, png }, index) => {
    const entry = HEADER + ENTRY * index;
    view.setUint8(entry, size % 256); // 0 stands for 256
    view.setUint8(entry + 1, size % 256);
    view.setUint16(entry + 4, 1, true); // colour planes
    view.setUint16(entry + 6, 32, true); // bits per pixel
    view.setUint32(entry + 8, png.length, true);
    view.setUint32(entry + 12, offset, true);
    file.set(png, offset);
    offset += png.length;
  });
  return file;
}
