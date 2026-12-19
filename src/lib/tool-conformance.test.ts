import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { TOOL_FIXTURES } from "../../tests/e2e/fixtures";
import { aliasRoutes } from "./tool-search";
import { TOOL_FAQ_BY_PATH, TOOL_INTENT_KEYWORDS } from "./tool-seo";
import { toolDefinitions } from "./tools";

/**
 * Every tool in the registry is wired the same way (docs/agent-guide.md §3).
 * A new tool that skips a step fails here, before review, instead of
 * shipping with a missing FAQ, breadcrumb, live region or browser fixture.
 */

const routeFile = (href: string, file: string) => join("src/app", href, file);
const read = (href: string, file: string) =>
  readFileSync(routeFile(href, file), "utf8");

const hrefs = toolDefinitions.map((tool) => tool.href);
const available = toolDefinitions.filter((tool) => tool.available);

describe.each(available.map((tool) => [tool.href, tool] as const))(
  "%s",
  (href, tool) => {
    it("has a client page and a layout", () => {
      expect(existsSync(routeFile(href, "page.tsx"))).toBe(true);
      expect(existsSync(routeFile(href, "layout.tsx"))).toBe(true);
    });

    it("builds metadata, breadcrumbs and FAQ for its own path", () => {
      const layout = read(href, "layout.tsx");
      expect(layout).toContain("buildToolMetadata(");
      expect(layout).toContain(`path: "${href}"`);
      expect(layout).toContain(`<ToolBreadcrumbs path="${href}" />`);
      expect(layout).toContain(`<ToolSeoFaqServer path="${href}" />`);
    });

    it("keeps its search title and description short", () => {
      // Results trim long ones by width; these limits keep the brand and
      // the key terms visible on most screens.
      const layout = read(href, "layout.tsx");
      const literal = (key: string) => {
        const match = layout.match(
          new RegExp(`\\b${key}:\\s*("(?:[^"\\\\]|\\\\.)*")`),
        );
        expect(match, `${key} is not a string literal`).toBeTruthy();
        return JSON.parse(match?.[1] ?? '""') as string;
      };
      expect(literal("title").length).toBeLessThanOrEqual(60);
      expect(literal("description").length).toBeLessThanOrEqual(160);
    });

    it("renders the shared scaffold with its registry name and a live region", () => {
      const page = read(href, "page.tsx");
      expect(page.startsWith('"use client";')).toBe(true);
      // The heading comes from the registry, by literal path or a constant.
      expect(page).toContain("title={toolName(");
      expect(page).toContain(`"${href}"`);
      expect(page).toContain("<ToolPage");
      expect(page).toContain("<ToolLiveRegion");
    });

    it("has a one-line description without a full stop", () => {
      expect(tool.description.trim()).toBe(tool.description);
      expect(tool.description.endsWith(".")).toBe(false);
    });

    it("has search-intent keywords, aliases and FAQ copy", () => {
      expect(TOOL_INTENT_KEYWORDS[href]?.length).toBeGreaterThan(0);
      expect(aliasRoutes).toContain(href);
      const faq = TOOL_FAQ_BY_PATH[href];
      expect(faq?.about).toBeTruthy();
      expect(faq?.howToUse.length).toBeGreaterThanOrEqual(3);
      expect(faq?.howToUse.length).toBeLessThanOrEqual(5);
      expect(faq?.items.length).toBeGreaterThan(0);
    });

    it("has a browser fixture that drives it, or says why it cannot", () => {
      expect(TOOL_FIXTURES.map((fixture) => fixture.route)).toContain(href);
    });
  },
);

it("keys SEO copy, aliases and fixtures only to registered tools", () => {
  for (const key of [
    ...Object.keys(TOOL_INTENT_KEYWORDS),
    ...Object.keys(TOOL_FAQ_BY_PATH),
    ...aliasRoutes,
    ...TOOL_FIXTURES.map((fixture) => fixture.route),
  ]) {
    expect(hrefs, `${key} is not in the registry`).toContain(key);
  }
});
