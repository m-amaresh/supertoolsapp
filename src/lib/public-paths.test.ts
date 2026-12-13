import { globSync } from "node:fs";
import { sep } from "node:path";
import { expect, it } from "vitest";
import { publicPaths } from "./public-paths";
import { toolCategories } from "./tools";

it("covers every App Router page exactly once, including noindex pages", () => {
  const pages = globSync("**/page.tsx", { cwd: "src/app" });
  const routes = pages.flatMap((file) => {
    const path = `/${file.split(sep).slice(0, -1).join("/")}`;
    if (path === "/tools/category/[slug]") {
      return toolCategories.map(({ slug }) => `/tools/category/${slug}`);
    }
    return [path];
  });
  expect(publicPaths().sort()).toEqual(routes.sort());
});
