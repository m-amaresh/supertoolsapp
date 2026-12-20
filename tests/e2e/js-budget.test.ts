import { globSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { gzipSync } from "node:zlib";
import { describe, expect, it } from "vitest";

/**
 * A budget for the JavaScript each prerendered page loads before it can
 * respond: the gzipped size of its module scripts. The `noModule` polyfill
 * chunk is left out, because browsers that run modules never download it.
 * Heavy work (PDF engines, SQL and YAML parsers, archives) loads on use, so
 * a page that crosses the budget has probably imported one eagerly.
 *
 * Reads the output of `pnpm build`, like the rest of this suite.
 */

const ROOT = join(import.meta.dirname, "../..");
const BUDGET_BYTES = 310 * 1024;

const pages = globSync(".next/server/app/**/*.html", { cwd: ROOT });
const sizes = new Map<string, number>();

function gzippedSize(chunk: string): number {
  const cached = sizes.get(chunk);
  if (cached !== undefined) return cached;
  const size = gzipSync(
    readFileSync(join(ROOT, ".next", chunk.replace(/^\/_next/, ""))),
    { level: 9 },
  ).length;
  sizes.set(chunk, size);
  return size;
}

function initialJavaScript(html: string): number {
  const chunks = new Set<string>();
  for (const tag of html.match(/<script[^>]*>/gi) ?? []) {
    if (/\bnoModule\b/i.test(tag)) continue;
    const src = tag.match(/src="(\/_next\/static\/chunks\/[^"]+\.js)"/)?.[1];
    if (src) chunks.add(src);
  }
  let total = 0;
  for (const chunk of chunks) total += gzippedSize(chunk);
  return total;
}

describe("initial JavaScript budget", () => {
  it("finds the prerendered pages", () => {
    expect(pages.length).toBeGreaterThan(60);
  });

  it(`keeps every page under ${BUDGET_BYTES / 1024} KB gzipped`, () => {
    const over = pages
      .map((page) => ({
        page: page.replace(/^\.next\/server\/app\//, ""),
        kb: Math.round(
          initialJavaScript(readFileSync(join(ROOT, page), "utf8")) / 1024,
        ),
      }))
      .filter(({ kb }) => kb * 1024 > BUDGET_BYTES);
    expect(over).toEqual([]);
  });
});
