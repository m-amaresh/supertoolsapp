import { describe, expect, it } from "vitest";
import {
  groupToolsForSidebar,
  sidebarToolGroups,
  type ToolDefinition,
  toolCategories,
  toolDefinitions,
} from "./tools";

describe("category hubs", () => {
  // The description is the hub's meta description too; search results cut
  // anything past about 160 characters.
  it.each(
    toolCategories.map((category) => [category.slug, category.description]),
  )("%s has a description of at most 160 characters", (_, description) => {
    expect(description.length).toBeLessThanOrEqual(160);
  });
});

describe("sidebar groups", () => {
  it("leave out tools that are not available, as the guide promises", () => {
    const tool = (href: string, available: boolean, order: number) =>
      ({
        ...toolDefinitions[0],
        href,
        available,
        sidebarOrder: order,
      }) as ToolDefinition;
    const groups = groupToolsForSidebar([
      tool("/tools/x/b", true, 2),
      tool("/tools/x/hidden", false, 1),
      tool("/tools/x/a", true, 0),
    ]);
    const category = toolDefinitions[0].sidebarCategory;
    expect(
      groups.find((g) => g.name === category)?.tools.map((t) => t.href),
    ).toEqual(["/tools/x/a", "/tools/x/b"]);
  });

  it("are built from every available registered tool", () => {
    const listed = sidebarToolGroups.flatMap((g) => g.tools.map((t) => t.href));
    expect(listed.sort()).toEqual(
      toolDefinitions
        .filter((t) => t.available)
        .map((t) => t.href)
        .sort(),
    );
  });
});

describe("category hub copy names the tools it lists", () => {
  const description = (slug: string) =>
    toolCategories.find((c) => c.slug === slug)?.description ?? "";

  it("Post-Quantum covers keys, signing, X-Wing and ACVP, not only ML-KEM", () => {
    for (const term of [
      "ML-KEM",
      "ML-DSA",
      "SLH-DSA",
      "sign",
      "X-Wing",
      "ACVP",
    ]) {
      expect(description("post-quantum")).toContain(term);
    }
  });

  it("Network mentions DNS", () => {
    expect(description("network")).toContain("DNS");
  });

  it("Encode / Decode mentions ASN.1", () => {
    expect(description("encode-decode")).toContain("ASN.1");
  });
});
