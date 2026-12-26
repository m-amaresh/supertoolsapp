import { describe, expect, it } from "vitest";
import { encodeIco, markSvg } from "./brand-mark";

describe("markSvg", () => {
  const colours = { background: "#000001", foreground: "#fffffe" };

  it("centres the wrench on whole pixels at every tab size", () => {
    const svg = markSvg(colours);
    const tile = Number(svg.match(/viewBox="0 0 (\S+) /)?.[1]);
    const [, x, y] = svg.match(/translate\((\S+) (\S+)\)/) ?? [];
    // The path spans x 24-544 and y 0-520.
    for (const size of [16, 32, 48]) {
      const px = size / tile;
      const edges = [
        (Number(x) + 24) * px,
        (Number(x) + 544) * px,
        Number(y) * px,
        (Number(y) + 520) * px,
      ];
      for (const edge of edges) {
        expect(edge).toBeCloseTo(Math.round(edge), 6);
      }
      expect(edges[0] + edges[1]).toBeCloseTo(size, 6);
      expect(edges[2] + edges[3]).toBeCloseTo(size, 6);
    }
  });

  it("rounds the tile's corners unless told not to", () => {
    expect(markSvg(colours)).toMatch(/rx="[1-9]/);
    expect(markSvg({ ...colours, rounded: false })).toContain('rx="0"');
  });
});

describe("encodeIco", () => {
  it("indexes each image by size, length and offset", () => {
    const small = Uint8Array.of(1, 2, 3);
    const large = Uint8Array.of(4, 5);
    const file = encodeIco([
      { size: 16, png: small },
      { size: 256, png: large },
    ]);
    const view = new DataView(file.buffer);
    expect([...file.subarray(0, 6)]).toEqual([0, 0, 1, 0, 2, 0]);
    expect(file[6]).toBe(16);
    expect(file[22]).toBe(0); // 256 does not fit in a byte
    [small, large].forEach((png, index) => {
      const length = view.getUint32(6 + index * 16 + 8, true);
      const offset = view.getUint32(6 + index * 16 + 12, true);
      expect(file.subarray(offset, offset + length)).toEqual(png);
    });
    expect(file.length).toBe(6 + 32 + 5);
  });
});
