import { globSync } from "node:fs";
import { sep } from "node:path";
import { expect, it } from "vitest";
import { sitemapPaths } from "./public-paths";
import { toolCategories } from "./tools";

it("covers every App Router page exactly once", () => {
  const pages = globSync("**/page.tsx", { cwd: "src/app" });
  const routes = pages.flatMap((file) => {
    const path = `/${file.split(sep).slice(0, -1).join("/")}`;
    if (path === "/tools/category/[slug]") {
      return toolCategories.map(({ slug }) => `/tools/category/${slug}`);
    }
    return [path];
  });
  expect(sitemapPaths().sort()).toEqual(routes.sort());
});
