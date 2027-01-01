import { globSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { DNS_RESOLVERS } from "./dns-resolvers";

/**
 * The design-system and security rules in docs/agent-guide.md §5 and §8,
 * checked on every source file so a new tool cannot quietly break them.
 * Fix the code rather than widening a pattern or an allowlist; an allowlist
 * entry needs the reason it cannot be done another way.
 */

const sources = globSync("src/**/*.{ts,tsx}").filter(
  (file) => !file.endsWith(".test.ts"),
);
const tsx = sources.filter((file) => file.endsWith(".tsx"));
const text = new Map(sources.map((file) => [file, readFileSync(file, "utf8")]));

function offenders(files: string[], pattern: RegExp, allowed: string[] = []) {
  return files.filter(
    (file) =>
      !allowed.includes(file.replaceAll("\\", "/")) &&
      pattern.test(text.get(file) ?? ""),
  );
}

describe("security", () => {
  it("never injects raw HTML", () => {
    expect(
      offenders(sources, /dangerouslySetInnerHTML|\.innerHTML\s*=/),
    ).toEqual([]);
  });

  it("draws random values only from crypto.getRandomValues", () => {
    expect(offenders(sources, /Math\.random\(/)).toEqual([]);
  });

  it("does not log payloads, secrets or file contents", () => {
    expect(offenders(sources, /\bconsole\.\w+\(/)).toEqual([]);
  });

  it("clears secrets when the page is left", () => {
    // Unmount never runs for a page kept in the back/forward cache (guide
    // §4.3). A password field, or state named for a secret, marks a page
    // that holds one; these hold theirs under a general name.
    const unnamed = [
      "src/app/tools/encode/asn1/page.tsx",
      "src/app/tools/encode/jwt/page.tsx",
      "src/app/tools/encode/tls-cert/page.tsx",
      "src/app/tools/encode/totp/page.tsx",
      "src/app/tools/ids/qrcode/page.tsx",
      "src/app/tools/pqc/ml-dsa-keygen/page.tsx",
      "src/app/tools/pqc/ml-kem-keygen/page.tsx",
    ];
    const named =
      /type="password"|\[(?:key|\w*(?:hmacKey|keyPem|privateKey|apiKey|seed|secret|password|passphrase|credential|token)\w*), *set/i;
    const pages = tsx.filter((file) => file.endsWith("page.tsx"));
    const holders = pages.filter(
      (file) =>
        unnamed.includes(file.replaceAll("\\", "/")) ||
        named.test(text.get(file) ?? ""),
    );
    expect(holders.length).toBeGreaterThanOrEqual(19);
    expect(
      holders.filter(
        (file) => !/^ {2}useWipeOnPageHide\(/m.test(text.get(file) ?? ""),
      ),
    ).toEqual([]);
  });

  it("makes no network request with user content", () => {
    // Vercel's measurement loads through its own components.
    expect(
      offenders(
        sources,
        /\bfetch\(|XMLHttpRequest|sendBeacon|new WebSocket|new EventSource/,
      ),
    ).toEqual([]);
  });
});

describe("hand-written PDF workers", () => {
  // Plain JS served from public/pdf/, outside the src/ glob above. They
  // override console.log to capture qpdf's output, so only the network and
  // HTML rules apply.
  const workers = globSync("public/pdf/*-worker.js");
  const source = (file: string) => readFileSync(file, "utf8");

  it("finds the workers", () => {
    expect(workers.length).toBeGreaterThanOrEqual(5);
  });

  it("make no network request", () => {
    expect(
      workers.filter((file) =>
        /\bfetch\(|XMLHttpRequest|sendBeacon|new WebSocket|new EventSource/.test(
          source(file),
        ),
      ),
    ).toEqual([]);
  });

  it("load only the bundled qpdf engine and its fonts", () => {
    const loads = workers.flatMap((file) =>
      [...source(file).matchAll(/importScripts\(([^)]*)\)/g)].map((m) => ({
        file,
        what: m[1].trim(),
      })),
    );
    expect(loads.length).toBeGreaterThan(0);
    expect(
      loads.filter(
        ({ what }) =>
          what !== '"/pdf/qpdf.js"' && what !== '"/pdf/qpdf-fonts.js"',
      ),
    ).toEqual([]);
  });

  it("never inject raw HTML", () => {
    expect(
      workers.filter((file) =>
        /\.innerHTML\s*=|\beval\(|new Function\(/.test(source(file)),
      ),
    ).toEqual([]);
  });
});

describe("hand-written DNS worker", () => {
  // The one owner-approved network exception (docs/agent-guide.md §8): the
  // DNS Lookup worker sends a DNS question to one of the public resolvers dns-resolvers.ts names.
  // Its CSP allows only those (next.config.ts); this keeps the code in step.
  const file = "public/dns/doh-worker.js";
  const source = readFileSync(file, "utf8");

  it("is the only DNS worker", () => {
    expect(globSync("public/dns/*.js")).toEqual([file]);
  });

  it("maps exactly the resolvers dns-resolvers.ts names, by name", () => {
    const entries = [
      ...source.matchAll(/^\s+(\w+): "(https:\/\/[^"]+)",$/gm),
    ].map((m) => [m[1], m[2]]);
    expect(entries).toEqual(DNS_RESOLVERS.map((r) => [r.id, r.url]));
    // The URL is looked up from that list; the message only names it.
    expect(source).toMatch(/Object\.hasOwn\(RESOLVERS, request\.resolver\)/);
    expect(source).toMatch(/ask\(RESOLVERS\[request\.resolver\], query\)/);
  });

  it("makes one kind of request, a fetch, and loads nothing", () => {
    expect(source.match(/\bfetch\(/g)).toHaveLength(1);
    expect(source).not.toMatch(
      /XMLHttpRequest|sendBeacon|new WebSocket|new EventSource|importScripts/,
    );
  });

  it("never injects raw HTML", () => {
    expect(source).not.toMatch(/\.innerHTML\s*=|\beval\(|new Function\(/);
  });
});

describe("design system", () => {
  it("uses Font Awesome icons, never inline SVG markup", () => {
    // ImageResponse needs a real element; it renders the Font Awesome asset.
    expect(offenders(tsx, /<svg[\s>]|<path\s/)).toEqual([]);
  });

  it("imports each icon from its own module", () => {
    // Type-only imports from the package root add nothing to the bundle.
    expect(
      offenders(
        sources,
        /^import\s+(?!type\b)[^;]*from\s+"@fortawesome\/free-[a-z]+-svg-icons"/m,
      ),
    ).toEqual([]);
  });

  it("keeps to the four text sizes", () => {
    expect(offenders(tsx, /\btext-\[\d/)).toEqual([]);
  });

  it("uses the display sizes only for the documented page headings", () => {
    // Guide §5: page h1s (text-2xl/sm:text-3xl), the home and hub h1s
    // (text-3xl/sm:text-4xl) and the home section headings (text-xl).
    const display = /\btext-(?:xl|[2-9]xl)\b/;
    expect(
      offenders(tsx, display, [
        "src/components/tool/ToolScaffold.tsx",
        "src/components/tool/ToolDirectory.tsx",
        "src/app/tools/category/[slug]/page.tsx",
        "src/app/about/page.tsx",
        "src/app/privacy/page.tsx",
        "src/app/thanks/page.tsx",
        "src/app/not-found.tsx",
      ]),
    ).toEqual([]);
    // Nothing larger than the largest documented heading, anywhere.
    expect(offenders(tsx, /\btext-[5-9]xl\b/)).toEqual([]);
  });

  it("uses theme colour tokens, not palette or arbitrary colours", () => {
    const palette =
      /\b(?:text|bg|border|ring|fill|stroke|outline|decoration|from|to|via|divide|placeholder|accent|caret|shadow)-(?:slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose|white)\b/;
    const arbitrary = /\b[a-z-]+-\[(?:#|rgb|hsl|oklch)/;
    // A translucent black scrim behind a dialog or the mobile drawer.
    const scrim = /\bbg-black(?!\/\d)/;
    expect(offenders(tsx, palette)).toEqual([]);
    expect(offenders(tsx, arbitrary)).toEqual([]);
    expect(offenders(tsx, scrim)).toEqual([]);
  });

  it("sets inline styles only for values known at runtime", () => {
    expect(
      offenders(tsx, /style=\{\{/, [
        // Outside the theme provider; colours follow matchMedia.
        "src/app/global-error.tsx",
        // ImageResponse accepts inline styles only.
        "src/lib/brand-image.tsx",
        // The colour the user picked, and contrast preview swatches.
        "src/app/tools/data/color/page.tsx",
        // Countdown bar width.
        "src/app/tools/encode/totp/page.tsx",
        // Thumbnail sizes from the shared constant.
        "src/components/tool/PdfPagePreview.tsx",
        "src/app/tools/pdf/organize/page.tsx",
      ]),
    ).toEqual([]);
  });

  it("adds no stylesheet beyond the theme", () => {
    expect(
      globSync("src/**/*.css")
        .map((f) => f.replaceAll("\\", "/"))
        .sort(),
    ).toEqual(["src/app/globals.css"]);
  });

  it("defines no handwritten classes or utilities in the theme stylesheet", () => {
    const css = readFileSync("src/app/globals.css", "utf8");
    expect(css).not.toMatch(/^\s*\.[a-z][\w-]*\s*[{,]/m);
    expect(css).not.toMatch(/@utility\b/);
  });
});
