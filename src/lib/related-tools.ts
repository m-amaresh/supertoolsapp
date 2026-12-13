import { type ToolDefinition, toolDefinitions } from "./tools";

/**
 * The tools a page recommends: same-category siblings first, then featured
 * tools from other categories to fill the list.
 *
 * Siblings are taken in sidebar order starting *after* the current tool and
 * wrapping round, rather than always from the top of the category. With the
 * top-down rule every page in a large category linked to the same first few
 * tools, and the rest were never recommended at all; this way each tool is
 * linked from the pages just before it, so the links spread across the whole
 * category.
 */
export function relatedTools(
  path: string,
  limit = 6,
  tools: ToolDefinition[] = toolDefinitions,
): ToolDefinition[] {
  const current = tools.find((tool) => tool.href === path);
  if (!current) return [];

  const category = tools
    .filter(
      (tool) =>
        tool.available && tool.sidebarCategory === current.sidebarCategory,
    )
    .sort((a, b) => a.sidebarOrder - b.sidebarOrder);
  const at = category.findIndex((tool) => tool.href === path);
  const siblings = [...category.slice(at + 1), ...category.slice(0, at)].filter(
    (tool) => tool.href !== path,
  );

  const featured = tools.filter(
    (tool) =>
      tool.available &&
      tool.featured &&
      tool.sidebarCategory !== current.sidebarCategory,
  );

  return [...siblings, ...featured].slice(0, limit);
}
