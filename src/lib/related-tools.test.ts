import { describe, expect, it } from "vitest";
import { relatedTools } from "./related-tools";
import { type ToolDefinition, toolDefinitions } from "./tools";

function tool(
  href: string,
  category: ToolDefinition["sidebarCategory"],
  order: number,
  extra: Partial<ToolDefinition> = {},
): ToolDefinition {
  return {
    name: href,
    description: href,
    href,
    available: true,
    featured: false,
    sidebarCategory: category,
    sidebarLabel: href,
    sidebarOrder: order,
    icon: "hash",
    ...extra,
  };
}

const fixture = [
  tool("/a1", "PDF", 1),
  tool("/a2", "PDF", 2),
  tool("/a3", "PDF", 3),
  tool("/a4", "PDF", 4, { available: false }),
  tool("/a5", "PDF", 5),
  tool("/b1", "Text", 1, { featured: true }),
  tool("/b2", "Text", 2),
  tool("/c1", "Data", 1, { featured: true }),
];

const hrefs = (tools: ToolDefinition[]) => tools.map((t) => t.href);

describe("relatedTools", () => {
  it("starts after the current tool and wraps round its category", () => {
    expect(hrefs(relatedTools("/a3", 3, fixture))).toEqual([
      "/a5",
      "/a1",
      "/a2",
    ]);
    expect(hrefs(relatedTools("/a1", 3, fixture))).toEqual([
      "/a2",
      "/a3",
      "/a5",
    ]);
  });

  it("skips unavailable tools and fills with other categories' featured tools", () => {
    expect(hrefs(relatedTools("/b2", 6, fixture))).toEqual(["/b1", "/c1"]);
    expect(hrefs(relatedTools("/a2", 6, fixture))).toEqual([
      "/a3",
      "/a5",
      "/a1",
      "/b1",
      "/c1",
    ]);
  });

  it("returns nothing for an unknown path", () => {
    expect(relatedTools("/nope", 6, fixture)).toEqual([]);
  });

  it("links every tool that has a sibling from at least one other page", () => {
    const available = toolDefinitions.filter((t) => t.available);
    const linked = new Set(
      available.flatMap((t) => hrefs(relatedTools(t.href))),
    );
    // A tool alone in its category is only recommended if it is featured;
    // that is a product choice, not something this ordering can fix.
    const hasSibling = (t: ToolDefinition) =>
      available.some(
        (other) =>
          other.href !== t.href && other.sidebarCategory === t.sidebarCategory,
      );
    const orphans = available
      .filter((t) => hasSibling(t) && !linked.has(t.href))
      .map((t) => t.href);
    expect(orphans).toEqual([]);
  });
});
