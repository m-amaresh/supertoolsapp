export type SidebarToolCategory =
  | "Generators"
  | "Encode / Decode"
  | "Crypto"
  | "PDF"
  | "Data"
  | "Text"
  | "Network"
  | "Time";

export type ToolIconKey =
  | "hash"
  | "key"
  | "fingerprint"
  | "alignLeft"
  | "code2"
  | "calculator"
  | "heading2"
  | "link2"
  | "ticket"
  | "shield"
  | "lock"
  | "penLine"
  | "fileCode"
  | "arrowLeftRight"
  | "palette"
  | "workflow"
  | "gitCompareArrows"
  | "aLargeSmall"
  | "asterisk"
  | "clock"
  | "calendarDays"
  | "networkWired"
  | "qrcode"
  | "filePdf"
  | "layerGroup"
  | "scissors"
  | "compress"
  | "rotate"
  | "fileImage"
  | "images"
  | "eraser"
  | "signature";

export interface ToolDefinition {
  name: string;
  description: string;
  href: string;
  available: boolean;
  featured: boolean;
  homeOrder: number;
  sidebarCategory: SidebarToolCategory;
  sidebarLabel: string;
  sidebarOrder: number;
  icon: ToolIconKey;
}

export interface SidebarToolGroup {
  name: SidebarToolCategory;
  tools: ToolDefinition[];
}

const sidebarCategoryOrder: SidebarToolCategory[] = [
  "Generators",
  "Encode / Decode",
  "Crypto",
  "PDF",
  "Data",
  "Text",
  "Network",
  "Time",
];

export const toolDefinitions: ToolDefinition[] = [
  // ── Generators ──
  {
    name: "UUID Generator",
    description: "Generate UUIDs with formatting options",
    href: "/tools/ids/uuid",
    available: true,
    featured: true,
    homeOrder: 1,
    sidebarCategory: "Generators",
    sidebarLabel: "UUID",
    sidebarOrder: 1,
    icon: "hash",
  },
  {
    name: "Strong Password Generator",
    description: "Cryptographically secure random passwords",
    href: "/tools/ids/password",
    available: true,
    featured: true,
    homeOrder: 2,
    sidebarCategory: "Generators",
    sidebarLabel: "Password",
    sidebarOrder: 2,
    icon: "key",
  },
  {
    name: "Lorem Ipsum Generator",
    description: "Generate lorem ipsum placeholder text",
    href: "/tools/text/lorem",
    available: true,
    featured: false,
    homeOrder: 21,
    sidebarCategory: "Generators",
    sidebarLabel: "Lorem Ipsum",
    sidebarOrder: 3,
    icon: "alignLeft",
  },
  {
    name: "QR Code Generator",
    description: "Generate QR codes for text, URLs, Wi-Fi",
    href: "/tools/ids/qrcode",
    available: true,
    featured: true,
    homeOrder: 27,
    sidebarCategory: "Generators",
    sidebarLabel: "QR Code",
    sidebarOrder: 4,
    icon: "qrcode",
  },

  // ── Encode / Decode ──
  {
    name: "Base64 Encoder & Decoder",
    description: "Encode and decode Base64 for text and files",
    href: "/tools/encode/base64",
    available: true,
    featured: true,
    homeOrder: 3,
    sidebarCategory: "Encode / Decode",
    sidebarLabel: "Base64",
    sidebarOrder: 1,
    icon: "code2",
  },
  {
    name: "Base32 Encoder & Decoder",
    description: "Encode and decode RFC 4648 Base32",
    href: "/tools/encode/base32",
    available: true,
    featured: true,
    homeOrder: 8,
    sidebarCategory: "Encode / Decode",
    sidebarLabel: "Base32",
    sidebarOrder: 2,
    icon: "calculator",
  },
  {
    name: "Base58 Encoder & Decoder",
    description: "Encode/decode Base58 and Base58Check",
    href: "/tools/encode/base58",
    available: true,
    featured: false,
    homeOrder: 22,
    sidebarCategory: "Encode / Decode",
    sidebarLabel: "Base58",
    sidebarOrder: 3,
    icon: "calculator",
  },
  {
    name: "Hex Encoder & Decoder",
    description: "Convert between text and hex",
    href: "/tools/encode/hex",
    available: true,
    featured: true,
    homeOrder: 9,
    sidebarCategory: "Encode / Decode",
    sidebarLabel: "Hex",
    sidebarOrder: 4,
    icon: "heading2",
  },
  {
    name: "URL Encoder & Decoder",
    description: "Encode and decode URL components",
    href: "/tools/encode/url",
    available: true,
    featured: false,
    homeOrder: 7,
    sidebarCategory: "Encode / Decode",
    sidebarLabel: "URL Encode",
    sidebarOrder: 5,
    icon: "link2",
  },
  {
    name: "URL Parser & Query Builder",
    description: "Inspect URL parts and edit query params",
    href: "/tools/encode/url-parser",
    available: true,
    featured: false,
    homeOrder: 15,
    sidebarCategory: "Encode / Decode",
    sidebarLabel: "URL Parser",
    sidebarOrder: 6,
    icon: "link2",
  },
  {
    name: "String Escape & Unescape",
    description: "HTML, JSON, URL, regex escaping",
    href: "/tools/encode/escape",
    available: true,
    featured: false,
    homeOrder: 14,
    sidebarCategory: "Encode / Decode",
    sidebarLabel: "String Escape",
    sidebarOrder: 7,
    icon: "shield",
  },
  {
    name: "JWT Decoder",
    description: "Decode tokens, check expiration",
    href: "/tools/encode/jwt",
    available: true,
    featured: false,
    homeOrder: 6,
    sidebarCategory: "Encode / Decode",
    sidebarLabel: "JWT Decoder",
    sidebarOrder: 8,
    icon: "ticket",
  },

  // ── Crypto ──
  {
    name: "Hash Generator",
    description: "Generate MD5, SHA-256, SHA-3, and HMAC digests",
    href: "/tools/encode/hash",
    available: true,
    featured: true,
    homeOrder: 5,
    sidebarCategory: "Crypto",
    sidebarLabel: "Hash",
    sidebarOrder: 1,
    icon: "fingerprint",
  },
  {
    name: "CRC32 Checksum Calculator",
    description: "Fast checksums for text and files",
    href: "/tools/encode/crc32",
    available: true,
    featured: false,
    homeOrder: 17,
    sidebarCategory: "Crypto",
    sidebarLabel: "CRC32",
    sidebarOrder: 2,
    icon: "hash",
  },
  {
    name: "AES Encryption & Decryption",
    description: "Encrypt/decrypt text and files",
    href: "/tools/encode/aes",
    available: true,
    featured: false,
    homeOrder: 16,
    sidebarCategory: "Crypto",
    sidebarLabel: "AES-GCM",
    sidebarOrder: 3,
    icon: "lock",
  },
  {
    name: "RSA Sign & Verify",
    description: "Sign and verify with PEM keys",
    href: "/tools/encode/rsa",
    available: true,
    featured: false,
    homeOrder: 18,
    sidebarCategory: "Crypto",
    sidebarLabel: "RSA Sign & Verify",
    sidebarOrder: 4,
    icon: "penLine",
  },
  {
    name: "JWT Verifier & Signer",
    description: "Check JWT signatures or sign new tokens",
    href: "/tools/encode/jwt-verify",
    available: true,
    featured: false,
    homeOrder: 33,
    sidebarCategory: "Crypto",
    sidebarLabel: "JWT Verify & Sign",
    sidebarOrder: 5,
    icon: "signature",
  },
  {
    name: "TLS Certificate Decoder",
    description: "Inspect PEM certificate fields and fingerprints",
    href: "/tools/encode/tls-cert",
    available: true,
    featured: false,
    homeOrder: 23,
    sidebarCategory: "Crypto",
    sidebarLabel: "TLS Cert Decoder",
    sidebarOrder: 6,
    icon: "shield",
  },

  // ── PDF ──
  {
    name: "PDF Password Remover",
    description: "Strip a password from a PDF you can open",
    href: "/tools/pdf/unlock",
    available: true,
    featured: true,
    homeOrder: 29,
    sidebarCategory: "PDF",
    sidebarLabel: "Password Remover",
    sidebarOrder: 1,
    icon: "filePdf",
  },
  {
    name: "PDF Password Protector",
    description: "Add a password and permissions to a PDF",
    href: "/tools/pdf/encrypt",
    available: true,
    featured: true,
    homeOrder: 30,
    sidebarCategory: "PDF",
    sidebarLabel: "Password Protector",
    sidebarOrder: 2,
    icon: "lock",
  },
  {
    name: "PDF Merger",
    description: "Combine several PDFs into one document",
    href: "/tools/pdf/merge",
    available: true,
    featured: true,
    homeOrder: 31,
    sidebarCategory: "PDF",
    sidebarLabel: "Merger",
    sidebarOrder: 3,
    icon: "layerGroup",
  },
  {
    name: "PDF Splitter",
    description: "Extract pages or cut a PDF into smaller files",
    href: "/tools/pdf/split",
    available: true,
    featured: true,
    homeOrder: 32,
    sidebarCategory: "PDF",
    sidebarLabel: "Splitter",
    sidebarOrder: 4,
    icon: "scissors",
  },
  {
    name: "PDF Compressor",
    description:
      "Reduce a PDF's file size, losslessly or by re-encoding images",
    href: "/tools/pdf/compress",
    available: true,
    featured: true,
    homeOrder: 35,
    sidebarCategory: "PDF",
    sidebarLabel: "Compressor",
    sidebarOrder: 5,
    icon: "compress",
  },
  {
    name: "PDF Page Rotator",
    description: "Turn PDF pages that came out sideways or upside down",
    href: "/tools/pdf/rotate",
    available: true,
    featured: true,
    homeOrder: 36,
    sidebarCategory: "PDF",
    sidebarLabel: "Rotate Pages",
    sidebarOrder: 6,
    icon: "rotate",
  },
  {
    name: "PDF to Image Converter",
    description: "Turn PDF pages into PNG or JPG images",
    href: "/tools/pdf/to-image",
    available: true,
    featured: true,
    homeOrder: 37,
    sidebarCategory: "PDF",
    sidebarLabel: "PDF to Image",
    sidebarOrder: 7,
    icon: "fileImage",
  },
  {
    name: "Image to PDF Converter",
    description: "Combine JPG, PNG and other images into one PDF",
    href: "/tools/pdf/from-images",
    available: true,
    featured: true,
    homeOrder: 38,
    sidebarCategory: "PDF",
    sidebarLabel: "Image to PDF",
    sidebarOrder: 8,
    icon: "images",
  },
  {
    name: "PDF Metadata Remover",
    description: "See and strip author, software and dates from a PDF",
    href: "/tools/pdf/metadata",
    available: true,
    featured: true,
    homeOrder: 39,
    sidebarCategory: "PDF",
    sidebarLabel: "Metadata Remover",
    sidebarOrder: 9,
    icon: "eraser",
  },

  // ── Data ──
  {
    name: "JSON Formatter & Validator",
    description: "Format, validate, and minify JSON",
    href: "/tools/data/json",
    available: true,
    featured: true,
    homeOrder: 4,
    sidebarCategory: "Data",
    sidebarLabel: "JSON",
    sidebarOrder: 1,
    icon: "fileCode",
  },
  {
    name: "YAML to JSON Converter",
    description: "JSON ↔ YAML with YAML validation",
    href: "/tools/data/yaml",
    available: true,
    featured: false,
    homeOrder: 19,
    sidebarCategory: "Data",
    sidebarLabel: "YAML",
    sidebarOrder: 2,
    icon: "workflow",
  },
  {
    name: "XML Formatter & Validator",
    description: "Format, minify, and check XML",
    href: "/tools/data/xml",
    available: true,
    featured: false,
    homeOrder: 34,
    sidebarCategory: "Data",
    sidebarLabel: "XML",
    sidebarOrder: 3,
    icon: "code2",
  },
  {
    name: "CSV to JSON Converter",
    description: "Convert delimited text and JSON arrays",
    href: "/tools/data/csv",
    available: true,
    featured: false,
    homeOrder: 20,
    sidebarCategory: "Data",
    sidebarLabel: "CSV/TSV ↔ JSON",
    sidebarOrder: 4,
    icon: "workflow",
  },
  {
    name: "Number Base Converter",
    description: "Binary, octal, decimal, hex",
    href: "/tools/data/baseconv",
    available: true,
    featured: false,
    homeOrder: 24,
    sidebarCategory: "Data",
    sidebarLabel: "Number Base",
    sidebarOrder: 5,
    icon: "arrowLeftRight",
  },
  {
    name: "Color Converter",
    description: "HEX, RGB, HSL, OKLCH with palette",
    href: "/tools/data/color",
    available: true,
    featured: false,
    homeOrder: 25,
    sidebarCategory: "Data",
    sidebarLabel: "Color Converter",
    sidebarOrder: 6,
    icon: "palette",
  },

  // ── Text ──
  {
    name: "Text Diff Checker",
    description: "Compare two texts and highlight differences",
    href: "/tools/text/diff",
    available: true,
    featured: false,
    homeOrder: 10,
    sidebarCategory: "Text",
    sidebarLabel: "Diff",
    sidebarOrder: 1,
    icon: "gitCompareArrows",
  },
  {
    name: "Case Converter",
    description: "camelCase, snake_case, and more",
    href: "/tools/text/case",
    available: true,
    featured: false,
    homeOrder: 13,
    sidebarCategory: "Text",
    sidebarLabel: "Case Converter",
    sidebarOrder: 2,
    icon: "aLargeSmall",
  },
  {
    name: "Regex Tester",
    description: "Live matching with capture groups",
    href: "/tools/text/regex",
    available: true,
    featured: false,
    homeOrder: 12,
    sidebarCategory: "Text",
    sidebarLabel: "Regex Tester",
    sidebarOrder: 3,
    icon: "asterisk",
  },

  // ── Network ──
  {
    name: "CIDR / Subnet Calculator",
    description: "IPv4 and IPv6 subnet math, ranges, masks",
    href: "/tools/network/cidr",
    available: true,
    featured: false,
    homeOrder: 28,
    sidebarCategory: "Network",
    sidebarLabel: "CIDR / Subnet",
    sidebarOrder: 1,
    icon: "networkWired",
  },

  // ── Time ──
  {
    name: "Unix Timestamp Converter",
    description: "Convert Unix timestamps to readable dates",
    href: "/tools/time/timestamp",
    available: true,
    featured: false,
    homeOrder: 11,
    sidebarCategory: "Time",
    sidebarLabel: "Timestamp",
    sidebarOrder: 1,
    icon: "clock",
  },
  {
    name: "Cron Expression Parser & Builder",
    description: "Human-readable cron with next runs",
    href: "/tools/time/cron",
    available: true,
    featured: false,
    homeOrder: 26,
    sidebarCategory: "Time",
    sidebarLabel: "Cron Parser / Builder",
    sidebarOrder: 2,
    icon: "calendarDays",
  },
];

// Pre-sorted views over the tool registry for the home page and sidebar.
export const homeTools = [...toolDefinitions].sort(
  (a, b) => a.homeOrder - b.homeOrder,
);

export const featuredTools = homeTools.filter((tool) => tool.featured);

export const sidebarToolGroups: SidebarToolGroup[] = sidebarCategoryOrder.map(
  (category) => ({
    name: category,
    tools: toolDefinitions
      .filter((tool) => tool.sidebarCategory === category)
      .sort((a, b) => a.sidebarOrder - b.sidebarOrder),
  }),
);

export interface ToolCategoryPage {
  name: SidebarToolCategory;
  slug: string;
  heading: string;
  description: string;
}

// Category hub pages: landing pages that group tools by use case. These give
// breadcrumbs a real category link and act as topical hubs for SEO.
export const toolCategories: ToolCategoryPage[] = [
  {
    name: "Generators",
    slug: "generators",
    heading: "Generator Tools",
    description:
      "Generate UUIDs, cryptographically secure passwords, QR codes, and placeholder text — instantly and entirely in your browser.",
  },
  {
    name: "Encode / Decode",
    slug: "encode-decode",
    heading: "Encode & Decode Tools",
    description:
      "Encode and decode Base64, Base32, Base58, Hex, URL components, JWTs, and escaped strings. Everything runs client-side with no uploads.",
  },
  {
    name: "Crypto",
    slug: "crypto",
    heading: "Crypto Tools",
    description:
      "Generate hashes and checksums, encrypt and decrypt with AES-GCM, sign and verify with RSA, verify and sign JWTs, and inspect TLS certificates — all locally in your browser.",
  },
  {
    name: "PDF",
    slug: "pdf",
    heading: "PDF Tools",
    description:
      "Work with PDF files without uploading them. Merge documents, split out pages, add a password, or remove one from files you can already open — entirely inside your browser.",
  },
  {
    name: "Data",
    slug: "data",
    heading: "Data Tools",
    description:
      "Format, validate, and convert structured data: JSON, YAML, XML, CSV/TSV, number bases, and color formats.",
  },
  {
    name: "Text",
    slug: "text",
    heading: "Text Tools",
    description:
      "Compare, transform, and test text with a diff checker, case converter, and live regex tester.",
  },
  {
    name: "Network",
    slug: "network",
    heading: "Network Tools",
    description:
      "Network calculators for developers and sysadmins, including CIDR and subnet math for IPv4 and IPv6.",
  },
  {
    name: "Time",
    slug: "time",
    heading: "Time Tools",
    description:
      "Work with time: convert Unix timestamps to and from dates, and parse cron expressions into human-readable schedules.",
  },
];

export function categoryBySlug(slug: string): ToolCategoryPage | undefined {
  return toolCategories.find((category) => category.slug === slug);
}

export function slugForCategory(name: SidebarToolCategory): string {
  return toolCategories.find((category) => category.name === name)?.slug ?? "";
}

export function toolsInCategory(name: SidebarToolCategory): ToolDefinition[] {
  return (
    sidebarToolGroups.find((group) => group.name === name)?.tools ?? []
  ).filter((tool) => tool.available);
}

/** A tool's display name: the single source for its H1, cards and FAQ. */
export function toolName(href: string): string {
  const tool = toolDefinitions.find((t) => t.href === href);
  if (!tool) throw new Error(`Unknown tool: ${href}`);
  return tool.name;
}
