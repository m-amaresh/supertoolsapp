/**
 * The open source projects SuperTools is built on, for the Thanks page. No
 * version numbers: they would go stale with every update. A unit test checks
 * that every runtime dependency in package.json is credited here.
 */

export interface Credit {
  name: string;
  /** Who to thank, when the name alone does not say. */
  by?: string;
  url: string;
  license: string;
  /** What it does here, as a sentence. */
  use: string;
  /** The npm packages it covers. */
  packages?: string[];
}

interface CreditGroup {
  id: string;
  title: string;
  credits: Credit[];
}

/** Paul Miller's libraries, which lead the page. */
export const PAUL_MILLER_CREDITS: Credit[] = [
  {
    name: "noble-hashes",
    url: "https://github.com/paulmillr/noble-hashes",
    license: "MIT",
    use: "Every hash and HMAC, TOTP codes, Base58Check checksums and certificate fingerprints.",
    packages: ["@noble/hashes"],
  },
  {
    name: "noble-curves",
    url: "https://github.com/paulmillr/noble-curves",
    license: "MIT",
    use: "ECDSA and Ed25519 signatures on JSON Web Tokens.",
    packages: ["@noble/curves"],
  },
  {
    name: "noble-post-quantum",
    url: "https://github.com/paulmillr/noble-post-quantum",
    license: "MIT",
    use: "ML-KEM, ML-DSA, SLH-DSA and X-Wing in all the post-quantum tools.",
    packages: ["@noble/post-quantum"],
  },
  {
    name: "scure-base",
    url: "https://github.com/paulmillr/scure-base",
    license: "MIT",
    use: "Base32, Base58, Base64 and hex, in their own tools and everywhere else bytes become text.",
    packages: ["@scure/base"],
  },
  {
    name: "qr",
    url: "https://github.com/paulmillr/qr",
    license: "MIT or Apache-2.0",
    use: "Draws the QR codes, and reads them back in our tests to check that they scan.",
    packages: ["qr"],
  },
];

export const CREDIT_GROUPS: CreditGroup[] = [
  {
    id: "documents",
    title: "PDFs and files",
    credits: [
      {
        name: "qpdf",
        by: "Jay Berkenbilt",
        url: "https://github.com/qpdf/qpdf",
        license: "Apache-2.0",
        use: "The engine behind the tools that change a PDF: merge, split, protect, unlock and more.",
      },
      {
        name: "qpdf-wasm",
        by: "Tommaso Pifferi",
        url: "https://github.com/neslinesli93/qpdf-wasm",
        license: "ISC",
        use: "Compiles qpdf to WebAssembly, so your PDFs never have to leave your browser.",
        packages: ["@neslinesli93/qpdf-wasm"],
      },
      {
        name: "PDF.js",
        by: "Mozilla",
        url: "https://mozilla.github.io/pdf.js/",
        license: "Apache-2.0",
        use: "Draws PDF pages and reads their text.",
        packages: ["pdfjs-dist"],
      },
      {
        name: "JSZip",
        by: "Stuart Knightley",
        url: "https://github.com/Stuk/jszip",
        license: "MIT or GPL-3.0",
        use: "Packs several result files into one download.",
        packages: ["jszip"],
      },
    ],
  },
  {
    id: "data",
    title: "Data and networking",
    credits: [
      {
        name: "yaml",
        by: "Eemeli Aro",
        url: "https://eemeli.org/yaml/",
        license: "ISC",
        use: "Reads and writes YAML.",
        packages: ["yaml"],
      },
      {
        name: "SQL Formatter",
        url: "https://github.com/sql-formatter-org/sql-formatter",
        license: "MIT",
        use: "Formats SQL in its many dialects.",
        packages: ["sql-formatter"],
      },
      {
        name: "dns-packet",
        by: "Mathias Buus",
        url: "https://github.com/dnsquery/dns-packet",
        license: "MIT",
        use: "Encodes DNS questions and decodes the answers.",
        packages: ["@dnsquery/dns-packet"],
      },
      {
        name: "EFF large wordlist",
        by: "Electronic Frontier Foundation",
        url: "https://www.eff.org/dice",
        license: "CC BY 3.0 US",
        use: "The 7,776 words passphrases are picked from. The dice numbers are removed.",
      },
    ],
  },
  {
    id: "interface",
    title: "The site itself",
    credits: [
      {
        name: "Next.js",
        by: "Vercel",
        url: "https://nextjs.org",
        license: "MIT",
        use: "The framework, and every page prerendered as static HTML.",
        packages: ["next"],
      },
      {
        name: "React",
        by: "Meta and contributors",
        url: "https://react.dev",
        license: "MIT",
        use: "The interface of every tool.",
        packages: ["react", "react-dom"],
      },
      {
        name: "Radix Primitives",
        url: "https://www.radix-ui.com/primitives",
        license: "MIT",
        use: "Accessible dropdowns, dialogs and tooltips.",
        packages: ["radix-ui"],
      },
      {
        name: "shadcn/ui",
        url: "https://ui.shadcn.com",
        license: "MIT",
        use: "The starting point for our buttons, inputs and dialogs.",
      },
      {
        name: "Tailwind CSS",
        by: "Tailwind Labs",
        url: "https://tailwindcss.com",
        license: "MIT",
        use: "All the styling.",
      },
      {
        name: "tailwind-merge",
        by: "Dany Castillo",
        url: "https://github.com/dcastil/tailwind-merge",
        license: "MIT",
        use: "Settles conflicting styles.",
        packages: ["tailwind-merge"],
      },
      {
        name: "clsx",
        by: "Luke Edwards",
        url: "https://github.com/lukeed/clsx",
        license: "MIT",
        use: "Joins class names.",
        packages: ["clsx"],
      },
      {
        name: "Class Variance Authority",
        by: "Joe Bell",
        url: "https://cva.style",
        license: "Apache-2.0",
        use: "Defines the variants of buttons and other controls.",
        packages: ["class-variance-authority"],
      },
      {
        name: "next-themes",
        by: "Paco Coursey",
        url: "https://github.com/pacocoursey/next-themes",
        license: "MIT",
        use: "Light and dark themes without a flash.",
        packages: ["next-themes"],
      },
      {
        name: "Font Awesome Free",
        url: "https://fontawesome.com",
        license: "CC BY 4.0 (icons), MIT (code)",
        use: "The icons.",
        packages: [
          "@fortawesome/fontawesome-svg-core",
          "@fortawesome/free-brands-svg-icons",
          "@fortawesome/free-solid-svg-icons",
          "@fortawesome/react-fontawesome",
        ],
      },
      {
        name: "Inter",
        by: "Rasmus Andersson",
        url: "https://rsms.me/inter/",
        license: "OFL-1.1",
        use: "The typeface you are reading.",
      },
      {
        name: "IBM Plex Mono",
        by: "IBM",
        url: "https://github.com/IBM/plex",
        license: "OFL-1.1",
        use: "The typeface for code, keys and results.",
      },
      {
        name: "Vercel Analytics and Speed Insights",
        by: "Vercel",
        url: "https://github.com/vercel/analytics",
        license: "MIT, Apache-2.0",
        use: "Cookieless page-view and speed counts.",
        packages: ["@vercel/analytics", "@vercel/speed-insights"],
      },
    ],
  },
  {
    id: "workshop",
    title: "Building and testing",
    credits: [
      {
        name: "TypeScript",
        by: "Microsoft",
        url: "https://www.typescriptlang.org",
        license: "Apache-2.0",
        use: "The language everything is written in.",
      },
      {
        name: "Biome",
        url: "https://biomejs.dev",
        license: "MIT or Apache-2.0",
        use: "Formats and lints the code.",
      },
      {
        name: "Vitest",
        url: "https://vitest.dev",
        license: "MIT",
        use: "Runs the tests.",
      },
      {
        name: "Playwright",
        by: "Microsoft",
        url: "https://playwright.dev",
        license: "Apache-2.0",
        use: "Drives Chromium, Firefox and WebKit to check every tool in a real browser.",
      },
    ],
  },
];
