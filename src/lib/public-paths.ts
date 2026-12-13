import { toolCategories, toolDefinitions } from "./tools";

/** Every page the sitemap lists, each of which must resolve a date above. */
export function sitemapPaths(): string[] {
  return [
    "/",
    "/about",
    "/privacy",
    ...toolCategories.map((category) => `/tools/category/${category.slug}`),
    ...toolDefinitions
      .filter((tool) => tool.available)
      .map((tool) => tool.href),
  ];
}

/** Include public noindex pages in the measurement allowlist. */
export function publicPaths(): string[] {
  return [...sitemapPaths(), "/cookies"];
}
