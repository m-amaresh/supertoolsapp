import { describe, expect, it } from "vitest";
import { toolCategories } from "./tools";

describe("category hubs", () => {
  // The description is the hub's meta description too; search results cut
  // anything past about 160 characters.
  it.each(
    toolCategories.map((category) => [category.slug, category.description]),
  )("%s has a description of at most 160 characters", (_, description) => {
    expect(description.length).toBeLessThanOrEqual(160);
  });
});
