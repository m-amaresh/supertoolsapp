import { describe, expect, it } from "vitest";

import {
  changedLines,
  PER_ROUTE_SUITES,
  PER_TOOL_DATA,
  readFiles,
  routePattern,
  routesAtLines,
  SITE_SUITES,
  selectTests,
} from "./e2e-changed.mjs";

// The real tree, so a renamed file or a new kind of import shows up here.
const files = readFiles();
const select = (...changed: string[]) => selectTests(changed, files);
const AES = "/tools/encode/aes";

describe("selectTests", () => {
  it("runs a tool's own tests, and the every-tool suites for its route", () => {
    const plan = select("src/app/tools/time/cron/page.tsx");
    expect(plan.everything).toBe(false);
    expect(plan.routes).toEqual(["/tools/time/cron"]);
    expect(plan.whole).toEqual([
      "tests/e2e/cron.test.ts",
      "tests/e2e/js-budget.test.ts",
    ]);
    expect(plan.filtered).toEqual(PER_ROUTE_SUITES);
  });

  it("follows a module to the pages and tests that load it", () => {
    const plan = select("src/lib/aes.ts");
    expect(plan.routes).toEqual([AES]);
    expect(plan.whole).toContain("tests/e2e/secret-wipe.test.ts");
    expect(plan.whole).toContain("tests/e2e/paste-guard.test.ts");
    expect(plan.whole).not.toContain("tests/e2e/pdf-merge.test.ts");
  });

  it("follows bundled workers, lazy imports and workers in public/", () => {
    expect(select("src/app/tools/text/regex/regex.worker.ts").routes).toEqual([
      "/tools/text/regex",
    ]);
    // The Generators hub compares password strengths, so it loads this too.
    expect(select("src/lib/wordlists/eff-large.ts").routes).toEqual([
      "/tools/category",
      "/tools/ids/password",
    ]);
    expect(select("public/pdf/qpdf-merge-worker.js").routes).toEqual([
      "/tools/pdf/merge",
    ]);
    const shared = select("public/pdf/qpdf-transform-worker.js");
    expect(shared.everything).toBe(false);
    expect(shared.routes).toContain("/tools/pdf/rotate");
    expect(shared.whole).toContain("tests/e2e/pdf-rotate.test.ts");
  });

  it("finds tests that build their routes from parts", () => {
    expect(select("src/app/tools/pdf/to-text/page.tsx").whole).toContain(
      "tests/e2e/pdf-file-field.test.ts",
    );
    expect(select("src/app/tools/data/baseconv/page.tsx").whole).toContain(
      "tests/e2e/field-labels.test.ts",
    );
    expect(select("src/app/tools/encode/tls-cert/page.tsx").whole).toContain(
      "tests/e2e/paste-guard.test.ts",
    );
  });

  it("does not take one route for another that starts the same", () => {
    const { whole } = select("src/app/tools/encode/url/page.tsx");
    expect(whole).not.toContain("tests/e2e/secret-wipe.test.ts");
    const pattern = new RegExp(routePattern(["/tools/encode/url"]));
    expect(pattern.test("/tools/encode/url keeps every control")).toBe(true);
    expect(pattern.test("/tools/encode/url (Decode) fits")).toBe(true);
    expect(pattern.test("/tools/encode/url-parser keeps")).toBe(false);
  });

  it("runs an edited test file, and the tests an edited helper serves", () => {
    expect(select("tests/e2e/cron.test.ts").whole).toContain(
      "tests/e2e/cron.test.ts",
    );
    expect(select("tests/e2e/read-pdf.ts").whole).toContain(
      "tests/e2e/pdf-split.test.ts",
    );
  });

  it("follows files named by path rather than imported", () => {
    for (const font of ["inter.woff2", "plex-mono-400.woff2"])
      expect(select(`src/assets/brand/${font}`).everything, font).toBe(true);
    // Named only as a folder, joined to file names when the icons are drawn.
    expect(select("src/assets/brand/inter-700.ttf").whole).toContain(
      "tests/e2e/brand-images.test.ts",
    );
  });

  it.each([
    "import(`./words`)",
    'import(/* webpackChunkName: "w" */ "./words")',
    // biome-ignore lint/suspicious/noTemplateCurlyInString: source code, as text
    "import(`./${name}`)",
    'new Worker(new URL(\n  "./words.ts",\n  import.meta.url))',
    'readFile("src/lib/words.ts")',
    'join("src/lib", name)',
  ])("sees the file behind %s", (reference) => {
    const tree = new Map([
      ...files,
      ["src/lib/words.ts", ""],
      ["src/app/tools/time/cron/page.tsx", 'import "@/lib/loader"'],
      ["src/lib/loader.ts", reference],
    ]);
    expect(selectTests(["src/lib/words.ts"], tree).routes).toContain(
      "/tools/time/cron",
    );
  });

  it("runs everything for a file nothing is known to load", () => {
    const tree = new Map([...files, ["src/lib/stray.ts", ""]]);
    const plan = selectTests(
      ["src/app/tools/time/cron/page.tsx", "src/lib/stray.ts"],
      tree,
    );
    expect(plan.everything).toBe(true);
    const stray = [...files.keys()].filter(
      (file) =>
        !file.startsWith("src/lib/__fixtures__/") &&
        select(file).reason.startsWith("nothing known"),
    );
    expect(stray).toEqual([]);
  });

  it("runs everything when a file Next.js finds by name is gone or new", () => {
    const without = (gone: string) =>
      selectTests([gone], new Map([...files].filter(([f]) => f !== gone)));
    expect(without("src/app/opengraph-image.tsx").everything).toBe(true);
    expect(without("src/app/thanks/page.tsx").everything).toBe(true);
    expect(without("src/app/tools/time/cron/page.tsx").everything).toBe(true);
    for (const file of ["src/app/template.tsx", "src/app/tools/pdf/layout.tsx"])
      expect(
        selectTests([file], new Map([...files, [file, ""]])).everything,
        file,
      ).toBe(true);
  });

  it("runs the tests that visit a page that is not a tool", () => {
    const about = select("src/app/about/page.tsx");
    for (const test of ["ml-kem", "ml-dsa-keygen", "sign-verify", "x-wing"])
      expect(about.whole).toContain(`tests/e2e/${test}.test.ts`);
    expect(about.filtered).toEqual([]);
    const thanks = select("src/app/thanks/page.tsx");
    expect(thanks.filtered).toEqual(["tests/e2e/filled-state-targets.test.ts"]);
    expect(new RegExp(routePattern(thanks.routes)).test("/thanks has no")).toBe(
      true,
    );
  });

  it("runs the site suites for pages that are not tools", () => {
    for (const page of ["page.tsx", "tools/category/[slug]/page.tsx"]) {
      const plan = select(`src/app/${page}`);
      expect(plan.everything, page).toBe(false);
      expect(plan.whole, page).toEqual(expect.arrayContaining(SITE_SUITES));
    }
  });

  it("runs nothing for docs, unit tests and sitemap dates", () => {
    const plan = select(
      "docs/agent-guide.md",
      "README.md",
      "src/lib/aes.test.ts",
      "src/lib/last-modified.ts",
      "src/lib/__fixtures__/certs/p256.crt",
    );
    expect(plan.everything).toBe(false);
    expect(plan.whole).toEqual([]);
    expect(plan.filtered).toEqual([]);
  });

  it.each([
    "package.json",
    "pnpm-lock.yaml",
    "next.config.ts",
    "vitest.config.e2e.mts",
    ".github/workflows/ci.yml",
    "scripts/copy-qpdf-wasm.mjs",
    "public/something-new.js",
    "src/app/layout.tsx",
    "src/app/globals.css",
    "src/components/Sidebar.tsx",
    "src/components/tool/ToolFields.tsx",
    "a-file-nobody-has-thought-of",
  ])("runs everything for %s", (file) => {
    expect(select("src/app/tools/time/cron/page.tsx", file).everything).toBe(
      true,
    );
  });

  it("limits per-tool data to the entries edited, when only those were", () => {
    const edited = (file: string) =>
      selectTests([file], files, () => new Set([AES, "/tools/encode/gone"]));
    expect(edited("tests/e2e/fixtures.ts").routes).toEqual([AES]);
    expect(edited("tests/e2e/fixtures.ts").whole).not.toContain(
      "tests/e2e/tool-directory.test.ts",
    );
    expect(edited("src/lib/tools.ts").everything).toBe(false);
    expect(edited("src/lib/tools.ts").whole).toContain(
      "tests/e2e/tool-directory.test.ts",
    );
    expect(select("src/lib/tools.ts").everything).toBe(true);
  });

  it("can reach every browser test without running the whole suite", () => {
    const reached = new Set<string>([...PER_ROUTE_SUITES]);
    for (const file of files.keys()) {
      if (file.endsWith(".test.ts")) continue;
      const plan = select(file);
      if (!plan.everything) for (const test of plan.whole) reached.add(test);
    }
    const tests = [...files.keys()].filter((f) => f.endsWith(".test.ts"));
    expect(tests.filter((test) => !reached.has(test))).toEqual([]);
    for (const suite of [...PER_ROUTE_SUITES, ...SITE_SUITES, ...PER_TOOL_DATA])
      expect(files.has(suite), suite).toBe(true);
  });
});

describe("routesAtLines", () => {
  const source = [
    "export const tools = [", // 1
    "  // Alpha first.", // 2
    "  {", // 3
    '    name: "Alpha",', // 4
    '    href: "/tools/text/alpha",', // 5
    "  },", // 6
    '  { name: "Beta", href: "/tools/text/beta" },', // 7
    "];", // 8
    "", // 9
    "export const count = tools.length;", // 10
  ].join("\n");

  it("names the entries the lines are in", () => {
    expect(routesAtLines(source, [4])).toEqual(new Set(["/tools/text/alpha"]));
    expect(routesAtLines(source, [3, 6, 7])).toEqual(
      new Set(["/tools/text/alpha", "/tools/text/beta"]),
    );
    expect(routesAtLines(source, [2])).toEqual(new Set());
  });

  it("goes by the entry's own route, not one it mentions", () => {
    const entry = (...extra: string[]) =>
      ["  {", ...extra, '    route: "/tools/data/xml",', "  },"].join("\n");
    const xml = new Set(["/tools/data/xml"]);
    expect(
      routesAtLines(
        entry("    // As on /tools/data/json.", '    selector: "#xml",'),
        [2, 3],
      ),
    ).toEqual(xml);
    expect(
      routesAtLines(entry('    fill: "see /tools/data/json",'), [2]),
    ).toEqual(xml);
    expect(
      routesAtLines(entry('    // route: "/tools/data/json",'), [2]),
    ).toEqual(xml);
    // Two owners, or none, is for the whole suite to settle.
    expect(
      routesAtLines(entry('    route: "/tools/data/json",'), [2]),
    ).toBeNull();
    expect(routesAtLines('  {\n    fill: "x",\n  },', [2])).toBeNull();
  });

  it("finds every tool's own entry in the real files", () => {
    const named = /^ {2}"(\/tools\/[a-z]+\/[\w-]+)":|(?:route|href): "(.+?)"/;
    for (const file of PER_TOOL_DATA) {
      const source = files.get(file) ?? "";
      const lines = source.split("\n");
      let seen = 0;
      lines.forEach((text: string, i: number) => {
        const match = text.match(named);
        const route = match?.[1] ?? match?.[2];
        if (!route) return;
        seen += 1;
        expect(routesAtLines(source, [i + 1]), `${file}:${i + 1}`).toEqual(
          new Set([route]),
        );
      });
      expect(seen, file).toBeGreaterThan(50);
    }
  });

  it("gives up on a line outside every entry", () => {
    for (const line of [1, 8, 9, 10])
      expect(routesAtLines(source, [4, line]), `line ${line}`).toBeNull();
  });
});

it("changedLines reads both sides of a diff", () => {
  const diff = "@@ -3 +3,2 @@ a\n-x\n+y\n+z\n@@ -9,2 +10,0 @@\n-p\n-q\n";
  expect(changedLines(diff)).toEqual({ before: [3, 9, 10], after: [3, 4] });
});
