// Runs only the browser tests a change can affect: `pnpm test:e2e:changed`.
//
// Changed files are followed through the import graph to the tool pages they
// reach, and the tests that cover those pages run. Anything this cannot place
// (dependencies, config, the root layout, an unknown file) runs the whole
// suite, so a wrong guess costs time rather than coverage.
//
//   --list         print the plan without running it
//   --base <ref>   compare with <ref>; the default is what is not pushed yet
//
// CI sets E2E_BASE to the last commit that passed. Set but unusable (empty, or
// not an ancestor of HEAD), it also means the whole suite.

import { execFileSync, spawnSync } from "node:child_process";
import { globSync, readFileSync } from "node:fs";
import { dirname, join, posix } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");

/** Suites that visit every tool, one test per route: run filtered by route. */
export const PER_ROUTE_SUITES = [
  "tests/e2e/filled-state-desktop-results.test.ts",
  "tests/e2e/filled-state-desktop.test.ts",
  "tests/e2e/filled-state-fit.test.ts",
  "tests/e2e/filled-state-targets.test.ts",
  "tests/e2e/paste-sweep.test.ts",
  "tests/e2e/toolbar-overflow.test.ts",
];

/** Suites about the site around the tools: navigation, home, hubs, theme. */
export const SITE_SUITES = [
  "tests/e2e/contrast.test.ts",
  "tests/e2e/privacy.test.ts",
  "tests/e2e/reduced-motion.test.ts",
  "tests/e2e/sidebar-focus.test.ts",
  "tests/e2e/sidebar-scroll.test.ts",
  "tests/e2e/tool-directory.test.ts",
];

const BRAND_SUITE = "tests/e2e/brand-images.test.ts";
/** Reads the built pages without a browser, so it joins every run. */
const BUDGET_SUITE = "tests/e2e/js-budget.test.ts";

/**
 * Data files with one entry per tool. Nearly every change edits them, and
 * nearly every page imports them, so an edit counts for the tools whose
 * entries it touches. An edit outside any entry counts for every importer.
 */
export const PER_TOOL_DATA = [
  "src/lib/tools.ts",
  "src/lib/tool-seo.ts",
  "src/lib/tool-search.ts",
  "tests/e2e/fixtures.ts",
];
/** Of those, the ones the sidebar, home page and hubs draw from. */
const DIRECTORY_DATA = ["src/lib/tools.ts", "src/lib/tool-search.ts"];

/** Files no browser test can notice. */
const IRRELEVANT = [
  /\.md$/,
  /^(docs|\.vscode|\.devcontainer)\//,
  /^\.github\/(?!workflows\/ci\.yml$|actions\/)/,
  /^src\/.*\.test\.tsx?$/,
  /^scripts\/e2e-changed\./,
  /^(biome|components)\.json$/,
  /^vitest\.config\.mts$/,
  /^(\.gitignore|\.gitattributes|\.editorconfig|LICENSE)$/,
];

const ROUTE = /\/tools\/[a-z]+\/[a-z0-9-]+/;
const isTest = (file) => /^tests\/e2e\/.*\.test\.ts$/.test(file);
const isApp = (file) => file.startsWith("src/app/");

/**
 * The files `file` refers to, as repo paths. Any quoted path counts, however it
 * is used: an import, a worker, a font, a file read at build time. One that is
 * built from parts, or names a folder, counts for everything it could mean.
 */
function dependencies(file, files) {
  const found = new Set();
  const add = (base) => {
    for (const end of ["", ".ts", ".tsx", "/index.ts", "/index.tsx"])
      if (files.has(base + end)) return found.add(base + end);
    return null;
  };
  const addAll = (prefix) => {
    for (const other of files.keys())
      if (other !== file && other.startsWith(prefix)) found.add(other);
  };
  for (const [, quote, path] of files
    .get(file)
    .matchAll(/(["'`])((?:@\/|\.{1,2}\/|\/|src\/|public\/)[^"'`\s]*)\1/g)) {
    const fromRoot = /^(src|public)\//.test(path);
    // Comments name files in backticks, and load nothing.
    if (fromRoot && quote === "`") continue;
    const [fixed, ...built] = path.split("${");
    const base = fixed.startsWith("@/")
      ? `src/${fixed.slice(2)}`
      : fixed.startsWith("/")
        ? // A URL: only public/ serves files by path.
          `public${fixed}`
        : fromRoot
          ? fixed
          : posix.join(posix.dirname(file), fixed);
    if (built.length > 0) {
      if (!fixed.startsWith("/")) addAll(base);
    } else if (!add(base) && fromRoot) addAll(`${base.replace(/\/$/, "")}/`);
  }
  return found;
}

const graphs = new WeakMap();

/** For each file, the files that load it directly. */
function importersOf(files) {
  const known = graphs.get(files);
  if (known) return known;
  const importers = new Map();
  for (const file of files.keys())
    for (const dependency of dependencies(file, files)) {
      if (!importers.has(dependency)) importers.set(dependency, new Set());
      importers.get(dependency).add(file);
    }
  graphs.set(files, importers);
  return importers;
}

/** Everything that loads one of `start`, directly or not, and `start`. */
function dependents(start, importers) {
  const seen = new Set(start);
  for (const file of seen)
    for (const importer of importers.get(file) ?? []) seen.add(importer);
  return seen;
}

const namesRoute = (source, route) =>
  new RegExp(`${route}(?![\\w-])`).test(source);

/** Whether a test drives a tool, its route spelled whole or built from parts. */
function coversTool(source, route) {
  const [, , folder, slug] = route.split("/");
  return (
    namesRoute(source, route) ||
    (source.includes(`/tools/${folder}/\${`) && source.includes(`"${slug}"`)) ||
    (source.includes("/tools/${") && source.includes(`"${folder}/${slug}"`))
  );
}

/**
 * What a file under src/app/ is part of: one tool, a page of the site, the
 * icons, nothing a browser test sees, or (null) possibly every page.
 */
function destination(file, allRoutes) {
  const route = file.match(ROUTE)?.[0];
  if (route && allRoutes.has(route)) return { tool: route };
  const path = file.replace(/^src\/app\//, "");
  const page = path.match(/^(?:(.+)\/)?page\.tsx$/);
  // "[slug]" stands for any page under its folder.
  if (page) return { page: `/${page[1] ?? ""}`.replace(/\/\[.*$/, "") };
  if (/^(error|global-error|not-found)\.tsx$/.test(path)) return { page: "/" };
  if (/^(robots|sitemap)\.ts$/.test(path)) return {};
  if (
    /^((apple-)?icon|opengraph-image)\.tsx$/.test(path) ||
    /^(favicon\.(ico|svg)|logo\.png)\//.test(path)
  )
    return { brand: true };
  return null;
}

/** How an entry says whose it is: its route or href, or its key. */
const ENTRY_ROUTE =
  /(?:^ {2}|\b(?:route|href):\s*)"(\/tools\/[a-z]+\/[a-z0-9-]+)"(?=\s*[:,}])/gm;

/**
 * The routes whose entries cover the given 1-based lines, or null when a line
 * is in no entry, or in one that does not name exactly one tool. An entry is a
 * block indented by two spaces; comments between entries count for nothing.
 */
export function routesAtLines(source, lines) {
  const all = source.split("\n");
  const opens = (text) => /^ {2}[^\s})\]]/.test(text);
  const routes = new Set();
  for (const line of lines) {
    if (/^ {2}\/\//.test(all[line - 1])) continue;
    let start = line - 1;
    while (start > 0 && !opens(all[start]) && /^(\s|$)/.test(all[start]))
      start -= 1;
    if (!opens(all[start] ?? "")) return null;
    let end = start + 1;
    while (end < all.length && /^ {3}/.test(all[end])) end += 1;
    if (line - 1 > end) return null;
    const entry = all
      .slice(start, end)
      .filter((text) => !/^\s*\/\//.test(text))
      .join("\n");
    const named = new Set(
      [...entry.matchAll(ENTRY_ROUTE)].map(([, route]) => route),
    );
    if (named.size !== 1) return null;
    for (const route of named) routes.add(route);
  }
  return routes;
}

/** The old and new line numbers a `git diff -U0` touches. */
export function changedLines(diff) {
  const before = [];
  const after = [];
  for (const [, from, fromCount, to, toCount] of diff.matchAll(
    /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/gm,
  )) {
    for (let i = 0; i < Number(fromCount ?? 1); i++) before.push(+from + i);
    for (let i = 0; i < Number(toCount ?? 1); i++) after.push(+to + i);
  }
  return { before, after };
}

/** Matches the tests named by one of `routes`, and by no longer route. */
export const routePattern = (routes) =>
  `(${routes.map((route) => RegExp.escape(route)).join("|")})(?![\\w-])`;

/**
 * What to run for `changed`.
 *
 * @param {string[]} changed repo paths
 * @param {Map<string, string>} files every source, worker and test, by path
 * @param {(file: string) => Set<string> | null} entryRoutes the tools whose
 *   entries changed in one of PER_TOOL_DATA, or null if more than entries did
 */
export function selectTests(changed, files, entryRoutes = () => null) {
  const tests = [...files.keys()].filter(isTest).sort();
  const everything = (reason) => ({
    everything: true,
    reason,
    whole: tests,
    filtered: [],
    routes: [],
  });

  const allRoutes = new Set();
  for (const file of files.keys()) {
    const route = file.match(
      /^src\/app(\/tools\/(?!category\/).+)\/page\.tsx$/,
    );
    if (route) allRoutes.add(route[1]);
  }

  const routes = new Set();
  const pages = new Set();
  const whole = new Set();
  const followed = [];
  for (const file of changed) {
    if (IRRELEVANT.some((pattern) => pattern.test(file))) continue;
    if (PER_TOOL_DATA.includes(file)) {
      const entries = entryRoutes(file);
      if (entries) {
        for (const route of entries)
          if (allRoutes.has(route)) routes.add(route);
        if (DIRECTORY_DATA.includes(file))
          for (const suite of SITE_SUITES) whole.add(suite);
        continue;
      }
    }
    if (files.has(file)) followed.push(file);
    // What imported a deleted module changed with it, or the build fails. But
    // Next.js finds the files in src/app/ by name: nothing else need change.
    else if (/^(src\/(?!app\/)|tests\/e2e\/).*\.tsx?$/.test(file)) continue;
    else if (file.startsWith("src/lib/__fixtures__/")) continue;
    else return everything(`${file} can affect any page`);
  }

  const importers = importersOf(files);
  for (const start of followed) {
    const reached = dependents([start], importers);
    for (const file of reached) {
      if (isTest(file)) whole.add(file);
      if (!isApp(file)) continue;
      const part = destination(file, allRoutes);
      if (!part) return everything(`${start} is part of every page`);
      if (part.tool) routes.add(part.tool);
      if (part.page) pages.add(part.page);
      if (part.brand) whole.add(BRAND_SUITE);
    }
    // Reaching nothing known means a link this does not see, not no effect.
    const needs = start.startsWith("tests/") ? isTest : isApp;
    if (![...reached].some(needs) && !start.startsWith("src/lib/__fixtures__/"))
      return everything(`nothing known loads ${start}`);
  }
  if (allRoutes.size > 0 && [...allRoutes].every((route) => routes.has(route)))
    return everything("the change reaches every tool");

  if (pages.size > 0) for (const suite of SITE_SUITES) whole.add(suite);
  // The home page is the site suites' own; "/" would match any path.
  pages.delete("/");
  const covers = (test) => {
    const source = files.get(test);
    return (
      [...routes].some((route) => coversTool(source, route)) ||
      [...pages].some((page) => namesRoute(source, RegExp.escape(page)))
    );
  };
  for (const test of tests)
    if (!PER_ROUTE_SUITES.includes(test) && covers(test)) whole.add(test);
  if (routes.size > 0 || whole.size > 0) whole.add(BUDGET_SUITE);

  return {
    everything: false,
    reason: "",
    whole: [...whole].sort(),
    filtered: PER_ROUTE_SUITES.filter(
      (suite) =>
        files.has(suite) &&
        !whole.has(suite) &&
        (routes.size > 0 || covers(suite)),
    ),
    routes: [...routes, ...pages].sort(),
  };
}

/** Every file the import graph is made of. */
export function readFiles(root = ROOT) {
  const files = new Map();
  for (const file of globSync(
    [
      "src/**/*.{ts,tsx,css,json,woff2,ttf}",
      "public/{pdf,dns}/*-worker.js",
      "tests/e2e/**/*.ts",
    ],
    { cwd: root },
  )) {
    if (/^src\/.*\.test\.tsx?$/.test(file)) continue;
    files.set(
      file,
      /\.(woff2|ttf|json)$/.test(file)
        ? ""
        : readFileSync(join(root, file), "utf8"),
    );
  }
  return files;
}

function git(...args) {
  return execFileSync("git", args, {
    cwd: ROOT,
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
    stdio: ["ignore", "pipe", "pipe"],
  });
}

/** The commit to compare with, or null when there is none to trust. */
function resolveBase(ref) {
  try {
    const base = git("rev-parse", "--verify", `${ref}^{commit}`).trim();
    git("merge-base", "--is-ancestor", base, "HEAD");
    return base;
  } catch {
    return null;
  }
}

function plan(base) {
  const lines = (output) => output.split("\n").filter(Boolean);
  const changed = [
    ...lines(git("diff", "--name-only", "--no-renames", base)),
    ...lines(git("ls-files", "--others", "--exclude-standard")),
  ];
  const files = readFiles();
  return selectTests(changed, files, (file) => {
    try {
      const { before, after } = changedLines(
        git("diff", "-U0", base, "--", file),
      );
      const was = routesAtLines(git("show", `${base}:${file}`), before);
      const now = routesAtLines(files.get(file), after);
      return was && now && new Set([...was, ...now]);
    } catch {
      return null;
    }
  });
}

function vitest(args, report = "vitest-e2e") {
  return (
    spawnSync(
      process.execPath,
      [
        join(ROOT, "node_modules/vitest/vitest.mjs"),
        "run",
        "--config",
        "vitest.config.e2e.mts",
        ...args,
      ],
      {
        cwd: ROOT,
        stdio: "inherit",
        env: { ...process.env, E2E_REPORT: report },
      },
    ).status === 0
  );
}

function main(args) {
  const at = args.indexOf("--base");
  let ref = at === -1 ? process.env.E2E_BASE : (args[at + 1] ?? "");
  if (ref === undefined) {
    try {
      ref = git("merge-base", "HEAD", "origin/preview").trim();
    } catch {
      ref = "";
    }
  }
  const base = ref && resolveBase(ref);
  const selected = base
    ? plan(base)
    : { everything: true, reason: "there is no base commit to compare with" };

  if (selected.everything) {
    console.log(`Browser tests: the whole suite, because ${selected.reason}.`);
    if (args.includes("--list")) return true;
    return vitest([]);
  }
  const { whole, filtered, routes } = selected;
  if (whole.length === 0) {
    console.log(`Browser tests: none affected since ${base.slice(0, 7)}.`);
    return true;
  }
  console.log(`Browser tests affected since ${base.slice(0, 7)}:`);
  for (const file of whole) console.log(`  ${file}`);
  if (filtered.length > 0) {
    console.log(`The suites that visit every tool, for ${routes.join(", ")}:`);
    for (const file of filtered) console.log(`  ${file}`);
  }
  if (args.includes("--list")) return true;

  // Both always run, so one failure does not hide another.
  const files = vitest(whole);
  const perRoute =
    filtered.length === 0 ||
    vitest([...filtered, "-t", routePattern(routes)], "vitest-e2e-routes");
  return files && perRoute;
}

if (import.meta.main && !main(process.argv.slice(2))) process.exitCode = 1;
