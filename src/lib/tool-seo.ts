interface ToolSeoFaqItem {
  question: string;
  answer: string;
}

// Headings come from the tool's registry name (see toolName in tools.ts).
export interface ToolSeoFaqSection {
  about: string;
  howToUse: string[];
  items: ToolSeoFaqItem[];
}

export const TOOL_INTENT_KEYWORDS: Record<string, string[]> = {
  "/tools/ids/uuid": [
    "uuid generator",
    "uuid v4 generator",
    "uuid v7 generator",
    "generate uuid",
    "nano id generator",
  ],
  "/tools/ids/password": [
    "password generator",
    "strong password generator",
    "passphrase generator",
    "random password",
  ],
  "/tools/encode/base64": [
    "base64 encode",
    "base64 decode",
    "base64 encoder",
    "base64 decoder",
  ],
  "/tools/encode/base32": [
    "base32 encode",
    "base32 decode",
    "base32 encoder",
    "base32 decoder",
  ],
  "/tools/encode/hex": [
    "hex encoder",
    "hex decoder",
    "text to hex",
    "hex to text",
  ],
  "/tools/data/json": [
    "json formatter",
    "json beautifier",
    "json minify",
    "json validator",
  ],
  "/tools/text/diff": [
    "text diff",
    "compare text",
    "diff checker",
    "line by line diff",
  ],
  "/tools/time/timestamp": [
    "timestamp converter",
    "unix timestamp converter",
    "epoch converter",
    "unix to date",
  ],
  "/tools/encode/hash": [
    "hash generator",
    "sha256 generator",
    "md5 hash",
    "hmac generator",
  ],
  "/tools/encode/crc32": [
    "crc32",
    "crc32 checksum",
    "crc32 generator",
    "file checksum",
  ],
  "/tools/encode/aes": [
    "aes gcm",
    "aes encrypt",
    "aes decrypt",
    "encrypt text online",
  ],
  "/tools/encode/rsa": [
    "rsa sign",
    "rsa verify",
    "rsa signature",
    "pem key verify",
  ],
  "/tools/encode/jwt-verify": [
    "jwt verify",
    "verify jwt signature",
    "jwt signer",
    "jwt generator",
  ],
  "/tools/encode/url": [
    "url encoder",
    "url decoder",
    "encode url",
    "decode url",
  ],
  "/tools/text/case": [
    "case converter",
    "camelcase converter",
    "snake case converter",
    "kebab case converter",
  ],
  "/tools/text/regex": [
    "regex tester",
    "regular expression tester",
    "regex checker",
    "regex playground",
  ],
  "/tools/text/lorem": [
    "lorem ipsum generator",
    "placeholder text generator",
    "dummy text",
    "lorem generator",
  ],
  "/tools/data/baseconv": [
    "number base converter",
    "binary to decimal",
    "decimal to hex",
    "base conversion",
  ],
  "/tools/encode/jwt": [
    "jwt decoder",
    "decode jwt",
    "jwt payload decoder",
    "jwt token inspector",
  ],
  "/tools/encode/escape": [
    "string escape",
    "html escape",
    "json escape",
    "regex escape",
  ],
  "/tools/data/color": [
    "color converter",
    "hex to rgb",
    "contrast checker",
    "wcag contrast checker",
  ],
  "/tools/data/yaml": [
    "yaml converter",
    "yaml to json",
    "json to yaml",
    "yaml validator",
  ],
  "/tools/data/xml": [
    "xml formatter",
    "xml beautifier",
    "xml validator",
    "xml minify",
  ],
  "/tools/time/cron": [
    "cron parser",
    "cron expression parser",
    "cron builder",
    "cron next run",
  ],
  "/tools/data/csv": [
    "csv to json",
    "json to csv",
    "tsv to json",
    "json to tsv",
  ],
  "/tools/encode/url-parser": [
    "url parser",
    "query parameter builder",
    "url query editor",
    "parse url",
  ],
  "/tools/encode/base58": [
    "base58 encode",
    "base58 decode",
    "base58check",
    "bitcoin base58",
  ],
  "/tools/encode/tls-cert": [
    "tls certificate viewer",
    "x509 parser",
    "pem certificate inspector",
    "certificate fingerprint",
  ],
  "/tools/network/dns": [
    "dns lookup",
    "check dns records",
    "mx record lookup",
    "txt record lookup",
  ],
  "/tools/network/cidr": [
    "cidr calculator",
    "subnet calculator",
    "ipv4 subnet",
    "ipv6 subnet",
    "ip range calculator",
    "wildcard mask",
  ],
  "/tools/ids/qrcode": [
    "qr code generator",
    "qr generator",
    "create qr code",
    "qr code maker",
    "url qr code",
    "wifi qr code",
  ],
  "/tools/pdf/unlock": [
    "remove pdf password",
    "unlock pdf",
    "pdf password remover",
    "decrypt pdf online",
    "remove pdf restrictions",
    "pdf unlocker no upload",
  ],
  "/tools/pdf/encrypt": [
    "password protect pdf",
    "add password to pdf",
    "encrypt pdf",
    "lock pdf with password",
    "pdf permissions",
    "protect pdf no upload",
  ],
  "/tools/pdf/merge": [
    "merge pdf",
    "combine pdf",
    "pdf merger",
    "join pdf files",
    "merge pdf without uploading",
    "pdf merger no upload",
  ],
  "/tools/pdf/split": [
    "split pdf",
    "extract pdf pages",
    "pdf splitter",
    "separate pdf pages",
    "split pdf by range",
    "split pdf no upload",
  ],
  "/tools/pdf/compress": [
    "compress pdf",
    "reduce pdf size",
    "pdf compressor",
    "shrink pdf file",
    "lossless pdf compression",
    "compress pdf no upload",
  ],
  "/tools/pdf/rotate": [
    "rotate pdf",
    "rotate pdf pages",
    "turn pdf page",
    "fix sideways pdf",
    "rotate one page in pdf",
    "rotate pdf no upload",
  ],
  "/tools/pdf/to-image": [
    "pdf to jpg",
    "pdf to png",
    "pdf to image",
    "convert pdf to image",
    "pdf to jpg 300 dpi",
    "pdf to image no upload",
  ],
  "/tools/pdf/from-images": [
    "jpg to pdf",
    "png to pdf",
    "image to pdf",
    "combine images into pdf",
    "photos to pdf",
    "jpg to pdf no upload",
  ],
  "/tools/pdf/metadata": [
    "remove pdf metadata",
    "pdf metadata viewer",
    "remove author from pdf",
    "strip pdf metadata",
    "pdf xmp metadata",
    "clean pdf metadata",
  ],
  "/tools/pdf/organize": [
    "organize pdf pages",
    "reorder pdf pages",
    "delete pages from pdf",
    "rearrange pdf",
  ],
  "/tools/pdf/to-text": [
    "pdf to text",
    "extract text from pdf",
    "pdf to txt",
    "convert pdf to text",
  ],
  "/tools/pdf/flatten": [
    "flatten pdf",
    "flatten pdf form",
    "flatten pdf annotations",
    "make pdf form uneditable",
  ],
  "/tools/pdf/compare": [
    "compare pdf",
    "compare two pdf files",
    "pdf diff",
    "find differences between pdfs",
  ],
  "/tools/data/sql": [
    "sql formatter",
    "sql beautifier",
    "format sql online",
    "sql pretty print",
  ],
  "/tools/text/lines": [
    "remove duplicate lines",
    "sort lines alphabetically",
    "sort text lines",
    "dedupe lines",
  ],
  "/tools/text/count": [
    "word counter",
    "character counter",
    "word count tool",
    "reading time calculator",
  ],
  "/tools/pdf/page-numbers": [
    "add page numbers to pdf",
    "number pdf pages",
    "pdf header and footer",
    "insert page numbers pdf",
  ],
  "/tools/pdf/watermark": [
    "add watermark to pdf",
    "pdf watermark",
    "watermark pdf online",
    "stamp confidential on pdf",
  ],
  "/tools/encode/totp": [
    "totp generator",
    "2fa code generator",
    "authenticator code online",
    "otpauth",
  ],
  "/tools/pqc/ml-kem-keygen": [
    "ml-kem key generator",
    "kyber key pair generator",
    "post-quantum key generator",
    "ml-kem-768 key pair",
  ],
  "/tools/pqc/ml-kem-encapsulation": [
    "ml-kem encapsulation",
    "ml-kem decapsulation",
    "kyber encapsulate online",
    "ml-kem shared secret",
  ],
  "/tools/pqc/ml-kem-key-exchange": [
    "ml-kem key exchange simulator",
    "kyber key exchange demo",
    "post-quantum key exchange",
    "ml-kem implicit rejection demo",
  ],
  "/tools/pqc/ml-dsa-keygen": [
    "ml-dsa key generator",
    "dilithium key pair generator",
    "slh-dsa key generator",
    "post-quantum signature keys",
  ],
  "/tools/pqc/sign-verify": [
    "ml-dsa sign and verify",
    "post-quantum digital signature online",
    "slh-dsa verify signature",
    "dilithium sign file",
  ],
  "/tools/pqc/x-wing": [
    "x-wing kem",
    "hybrid post-quantum kem",
    "ml-kem-768 x25519 hybrid",
    "xwing encapsulate decapsulate",
  ],
  "/tools/encode/asn1": [
    "asn.1 decoder online",
    "der decoder",
    "decode pem certificate",
    "asn1 parser",
  ],
  "/tools/pqc/acvp-validator": [
    "nist acvp test vectors",
    "ml-kem test vectors",
    "ml-dsa known answer tests",
    "validate pqc implementation",
  ],
  "/tools/time/timezone": [
    "time zone converter",
    "convert time zones",
    "utc to ist",
    "world time converter",
  ],
  "/tools/time/date-diff": [
    "date difference calculator",
    "days between dates",
    "business days calculator",
    "add days to date",
  ],
  "/tools/data/json-to-ts": [
    "json to typescript",
    "json to typescript interface",
    "generate typescript types from json",
    "json to ts converter",
  ],
};

export const TOOL_FAQ_BY_PATH: Record<string, ToolSeoFaqSection> = {
  "/tools/ids/uuid": {
    about:
      "Generate universally unique identifiers (UUIDs) or Nano IDs directly in your browser using cryptographically secure randomness. UUID v4 is entirely random; UUID v7 starts with the time it was made, so new IDs sort after older ones, which keeps database indexes compact. UUIDs are essential for distributed systems, database primary keys, session tokens, and message correlation where globally unique identifiers are needed without central coordination. Nano IDs are shorter, URL-safe random IDs: the default 21 characters carry 126 random bits, slightly more than a UUID v4, in a string that fits neatly in a URL. This tool lets you generate single or bulk IDs instantly, copy them to your clipboard, and choose formatting options such as uppercase or braces for UUIDs, or size and alphabet for Nano IDs. Because everything runs client-side, your generated IDs never leave your device.",
    howToUse: [
      "Choose UUID v4, UUID v7 or Nano ID as the format.",
      "Set the count to generate several IDs at once.",
      "For UUIDs, toggle uppercase, hyphens or braces; for Nano IDs, pick a size and alphabet.",
      "Click Generate, then Copy to copy the list to your clipboard.",
    ],
    items: [
      {
        question: "Which UUID versions does this tool generate?",
        answer:
          "Versions 4 and 7, both defined in RFC 9562. Version 4 is random apart from its version and variant bits. Version 7 is a 48-bit Unix timestamp in milliseconds followed by 74 random bits. Both take their randomness from the Web Crypto API.",
      },
      {
        question: "Can I generate multiple UUIDs at once?",
        answer:
          "Yes, you can set a quantity and generate UUIDs in bulk, then copy the entire list.",
      },
      {
        question: "Are the generated UUIDs truly unique?",
        answer:
          "UUID v4 has 122 random bits, making the probability of a collision astronomically low — far less than one in a billion even at massive scale. UUID v7 has 74, and two can only collide if they were made in the same millisecond.",
      },
      {
        question: "What are UUIDs commonly used for?",
        answer:
          "UUIDs are used as database primary keys, distributed system identifiers, session tokens, API request IDs, and anywhere a globally unique value is needed without a central authority.",
      },
      {
        question: "Is any data sent to a server?",
        answer:
          "No. UUID generation happens entirely in your browser using the Web Crypto API. Nothing is transmitted over the network.",
      },
      {
        question: "Should I use UUID v4 or UUID v7?",
        answer:
          "Use v7 for database primary keys: new rows go at the end of the index instead of random places, so inserts stay fast as a table grows. Use v4 when an ID is public and its creation time should stay private, because anyone can read the time from a v7. IDs generated here in one batch are listed in sorted order.",
      },
      {
        question: "Are these UUIDs RFC 4122 compliant?",
        answer:
          "Yes. Version 4 UUIDs follow the layout of RFC 4122 and RFC 9562, which replaced it. Version 7 was added in RFC 9562 and keeps the same layout and variant bits, so it fits any column or field that accepts a UUID; only software that checks for specific versions may reject it.",
      },
      {
        question:
          "What is a Nano ID, and is it compatible with the nanoid package?",
        answer:
          "A Nano ID is a random string drawn from a URL-safe alphabet (A–Z, a–z, 0–9, _ and -). With the default size of 21 and the URL-safe alphabet, the IDs here have the same format and the same 126 bits of randomness as the nanoid npm package, so they can be used interchangeably. Each character comes from crypto.getRandomValues with rejection sampling, so no character is more likely than another.",
      },
      {
        question: "How short can a Nano ID safely be?",
        answer:
          "It depends on how many IDs you will create. The tool shows the random bits per ID for your size and alphabet: 126 bits (the default) is safe at any realistic scale, while 8 digits is only about 27 bits, with an even chance of a collision after about 12,000 IDs. Shorter sizes and smaller alphabets suit display codes, not database keys.",
      },
    ],
  },
  "/tools/ids/password": {
    about:
      "Create strong, random passwords or memorable passphrases using cryptographically secure browser APIs. In Password mode you control length, character sets, and exclusion rules to produce passwords that meet virtually any security policy. In Passphrase mode the tool picks words at random from the EFF large wordlist of 7,776 words, the list designed for diceware, giving about 12.9 bits per word: six words make a passphrase of about 77 bits that is far easier to type and remember than a random string. Everything is generated locally using the Web Crypto API — nothing is sent to a server or stored anywhere. Use it for accounts, password manager master passwords, disk encryption, API keys, and any context where randomness and length matter.",
    howToUse: [
      "Choose Password or Passphrase as the type.",
      "For a password, set the length and the character sets to include, and optionally exclude ambiguous characters like 0, O, l, and 1.",
      "For a passphrase, set the number of words and the separator, and optionally capitalize words or add a number.",
      "Click Generate, check the strength shown, then copy the result to your clipboard.",
    ],
    items: [
      {
        question: "Are generated passwords secure?",
        answer:
          "Yes. Passwords are generated using the Web Crypto API, which provides cryptographically secure random values directly in your browser.",
      },
      {
        question: "Can I exclude specific characters?",
        answer:
          "Yes. Each selected group must still contain an allowed character. If you exclude every digit, deselect the numbers group or allow at least one digit before generating.",
      },
      {
        question: "What password length should I use?",
        answer:
          "For most accounts, 16 characters or more is recommended. For encryption passphrases or high-security contexts, 20 or more characters with all character sets enabled provides very strong entropy.",
      },
      {
        question: "Is my generated password stored anywhere?",
        answer:
          "No. The password exists only in your browser tab. It is not saved, logged, or transmitted to any server.",
      },
      {
        question: "Can I use this for generating API keys or tokens?",
        answer:
          "Yes. The output is cryptographically random and suitable for API keys, tokens, secrets, and other security-sensitive values.",
      },
      {
        question:
          "How strong is a passphrase, and how many words should I use?",
        answer:
          "Each word chosen from the 7,776-word EFF list adds about 12.9 bits, and the estimate assumes an attacker knows the list and your settings. Five words give about 65 bits, six about 77 bits and seven about 90 bits. Six or more words is a good choice for a password manager master password or disk encryption. Capitalizing words and the separator add readability, not strength; adding a number adds about 6 bits.",
      },
      {
        question: "Why use a passphrase instead of a random password?",
        answer:
          "A passphrase like crop-tavern-ladle-outlast-spoken-bunny is as hard to guess as a random password of similar entropy, but much easier to remember and to type on a phone or TV. Use a passphrase for the few secrets you must remember, and random passwords stored in a password manager for everything else.",
      },
      {
        question: "Where does the passphrase wordlist come from?",
        answer:
          "It is the EFF large wordlist, published by the Electronic Frontier Foundation under CC BY 3.0 US. It is bundled with the site and loaded from SuperTools itself when you switch to Passphrase mode, so no third-party request is made and the words you get are never sent anywhere.",
      },
    ],
  },
  "/tools/encode/base64": {
    about:
      "Encode text or binary data to Base64 and decode Base64 strings back to their original form, entirely in your browser. Base64 is a binary-to-text encoding scheme that represents binary data using a set of 64 ASCII characters, making it safe for transport in text-based systems like email, JSON, HTML, and URLs. This tool supports standard Base64 and the URL-safe Base64 variant (Base64url), and can handle both text input and file uploads. All encoding and decoding runs client-side — your data never leaves your device.",
    howToUse: [
      "Paste your text or upload a file in the input area.",
      "Select Encode to convert to Base64, or Decode to convert Base64 back to the original.",
      "Choose between standard Base64 and Base64url format if needed.",
      "Copy the result from the output area using the copy button.",
    ],
    items: [
      {
        question: "What is Base64 used for?",
        answer:
          "Base64 converts binary or text data into ASCII-safe output for transport and storage in text-based systems like JSON payloads, email attachments (MIME), data URIs in HTML/CSS, and HTTP headers.",
      },
      {
        question: "Is Base64 encryption?",
        answer:
          "No. Base64 is an encoding scheme, not encryption. Anyone can decode a Base64 string without a key. It is used for safe transport of data, not for securing it.",
      },
      {
        question: "What is the difference between Base64 and Base64url?",
        answer:
          "Base64url replaces + with - and / with _ and usually omits the = padding. URL-safe mode accepts input with or without correct padding; standard mode requires it. Both reject non-zero trailing bits.",
      },
      {
        question: "Can I encode files with this tool?",
        answer: "Yes. Choose a file up to 16 MB to encode its bytes locally.",
      },
      {
        question: "Why does Base64 increase the size of data?",
        answer:
          "Base64 represents every 3 bytes of input as 4 ASCII characters, resulting in roughly a 33% size increase. This trade-off provides text-safe representation of binary data.",
      },
      {
        question: "How do I decode Base64 to text online?",
        answer:
          "Paste your Base64 string into the input and switch to Decode mode. The tool instantly converts it back to the original text or binary data, with no upload to any server.",
      },
      {
        question: "Is this Base64 encoder safe for sensitive data?",
        answer:
          "Yes. Encoding and decoding run entirely in your browser using native JavaScript, so your data is never sent over the network — safe for tokens, credentials, and other sensitive payloads.",
      },
    ],
  },
  "/tools/encode/base32": {
    about:
      "Encode and decode data using Base32, a binary-to-text encoding that uses a 32-character alphabet (A-Z and 2-7). Base32 is widely used for TOTP/HOTP secrets in two-factor authentication, DNS labels, and any context where case-insensitive, human-readable encoding is needed. Unlike Base64, Base32 avoids characters that can be confused in certain fonts or input methods. This tool supports both padded and unpadded output, uppercase and lowercase modes, and runs entirely in your browser with no server-side processing.",
    howToUse: [
      "Enter text in the input field or paste a Base32-encoded string.",
      "Select Encode or Decode to perform the conversion.",
      "Toggle padding and case options to match your requirements.",
      "Copy the output using the copy button.",
    ],
    items: [
      {
        question: "When should I use Base32 instead of Base64?",
        answer:
          "Base32 is ideal for case-insensitive systems, manual human entry, and contexts like OTP secrets where avoiding ambiguous characters matters. Base64 is more space-efficient when those constraints do not apply.",
      },
      {
        question: "Does this support padded and lowercase output?",
        answer:
          "Yes. Choose padded or unpadded Base32 and uppercase or lowercase letters. Decoding accepts either case. Choose Hex or Latin-1 for bytes that are invalid UTF-8.",
      },
      {
        question: "What is Base32 commonly used for?",
        answer:
          "Base32 is used for TOTP/HOTP secret keys in authenticator apps, Crockford encoding, DNS labels, file names on case-insensitive file systems, and encoded tokens where readability matters.",
      },
      {
        question: "How does Base32 differ from Base32hex?",
        answer:
          "Standard Base32 uses A-Z and 2-7. Base32hex uses 0-9 and A-V, which preserves sort order of the encoded data — useful for database indexing.",
      },
      {
        question: "Is my data sent to a server?",
        answer:
          "No. All encoding and decoding happens locally in your browser. Your data stays on your device.",
      },
    ],
  },
  "/tools/encode/hex": {
    about:
      "Convert text to hexadecimal representation and decode hex strings back to readable text. Hexadecimal encoding expresses each byte as two characters (0-9, a-f), making it a standard format for displaying binary data, hash digests, memory addresses, colour codes, and network packet dumps. Developers frequently use hex encoding when debugging binary protocols, inspecting file headers, or working with cryptographic output. This tool handles UTF-8 text-to-hex conversion and hex-to-text decoding entirely in the browser.",
    howToUse: [
      "Paste text to encode it as hexadecimal, or paste a hex string to decode it.",
      "Select the Encode or Decode direction.",
      "Choose UTF-8, Latin-1 or Hex. Enable Uppercase if you want capital letters when encoding.",
      "Copy the result using the copy button.",
    ],
    items: [
      {
        question: "Can I convert text to hexadecimal and back?",
        answer:
          "Yes. The tool encodes text as hex bytes and decodes valid hex strings back to readable text.",
      },
      {
        question: "Which text encodings are supported?",
        answer:
          "The default is UTF-8. For arbitrary bytes, choose Latin-1 or Hex. Invalid UTF-8 produces an error.",
      },
      {
        question: "What are common uses for hex encoding?",
        answer:
          "Hex is used to display hash digests (SHA-256, MD5), inspect binary file headers, represent colour codes (#FF5733), debug network packets, and view memory dumps.",
      },
      {
        question: "Can I use separators between hex bytes?",
        answer:
          "Whitespace is allowed between input digits. Colons are rejected. Encoded output contains consecutive hex digits.",
      },
      {
        question: "Is hex encoding the same as encryption?",
        answer:
          "No. Hex encoding is a reversible representation of bytes, not a security measure. Anyone can decode hex without a key.",
      },
    ],
  },
  "/tools/data/json": {
    about:
      "Format, validate, and minify JSON data instantly in your browser. JSON (JavaScript Object Notation) is the most widely used data interchange format in modern APIs, configuration files, and databases. This formatter helps developers quickly beautify minified JSON for readability, validate JSON syntax to catch errors before deployment, and minify formatted JSON to reduce payload size. You can control indentation depth and optionally sort object keys for consistent output. All processing runs locally — your JSON payloads, API responses, and configuration data are never transmitted to a server.",
    howToUse: [
      "Paste your JSON into the input area.",
      "Formatting runs as you type. Choose Minify for compact output.",
      "Optionally enable Sort Keys to alphabetically order object keys.",
      "Adjust the indentation level (2 or 4 spaces) to match your project style.",
      "Copy the formatted result using the copy button.",
    ],
    items: [
      {
        question: "How do I format JSON online?",
        answer:
          "Paste your JSON into the input area to see formatted output as you type. You can choose 2-space or 4-space indentation and sort keys alphabetically.",
      },
      {
        question: "Will invalid JSON be detected?",
        answer:
          "Yes. Syntax errors include a location when the browser provides one. The formatter accepts up to 1,000,000 characters and 256 nesting levels. It also checks the expanded size before indenting.",
      },
      {
        question: "Can I minify JSON to reduce file size?",
        answer:
          "Yes. Click Minify to strip all whitespace and produce the most compact valid JSON. This is useful for reducing API payload sizes and config file footprints.",
      },
      {
        question: "Does sorting keys change the data?",
        answer:
          "Sorting preserves array order and numeric literals. As with JSON.parse, duplicate keys keep their last value and integer index keys appear in numeric order.",
      },
      {
        question: "Is my JSON data sent to a server?",
        answer:
          "No. All formatting, validation, and minification happens locally in your browser. Your data never leaves your device.",
      },
    ],
  },
  "/tools/text/diff": {
    about:
      "Compare two blocks of text side by side and see exactly what changed between them. This diff tool highlights added, removed, and unchanged lines using a clear colour-coded display. It is useful for reviewing configuration changes, comparing API responses, checking code edits, verifying migration output, and any scenario where you need to spot differences between two versions of text. Options to ignore whitespace and case let you focus on meaningful changes. All comparison runs locally in your browser — nothing is uploaded.",
    howToUse: [
      "Paste the original text in the left input area and the modified text in the right area.",
      "Click Compare to generate the diff.",
      "Review the highlighted output — green lines are additions, red lines are removals.",
      "Toggle options to ignore whitespace or case differences if needed.",
    ],
    items: [
      {
        question: "How is the diff calculated?",
        answer:
          "The tool compares text line-by-line using a standard diff algorithm and marks each line as added, removed, or unchanged with colour coding.",
      },
      {
        question: "Can I ignore whitespace or case?",
        answer:
          "Yes. Options are available to ignore whitespace, case, and leading/trailing differences so you can focus on meaningful content changes.",
      },
      {
        question: "What types of text can I compare?",
        answer:
          "Any plain text — code, configuration files, API responses, CSV data, log output, documentation, and more. The tool works with any text content.",
      },
      {
        question: "Is there a size limit?",
        answer:
          "Each side can have up to 1,000,000 characters and 3,000 lines. The product of the two line counts must be at most 250,000. For example, you can compare 500 lines with 500 lines.",
      },
      {
        question: "Is my text uploaded to a server?",
        answer:
          "No. The entire comparison runs in your browser. Neither the original nor modified text is transmitted anywhere.",
      },
    ],
  },
  "/tools/time/timestamp": {
    about:
      'Convert between Unix timestamps and human-readable dates instantly. Unix timestamps count the seconds (or milliseconds) since January 1, 1970 (the Unix epoch) and are the standard time representation in APIs, databases, log files, and system events. This converter lets you paste a Unix timestamp and see it as ISO 8601, UTC, local time, and relative time (e.g. "3 hours ago"), or enter a date and get the corresponding Unix seconds and milliseconds. Everything runs in your browser — no server calls are made.',
    howToUse: [
      "Enter a Unix timestamp (seconds or milliseconds) to convert it to human-readable date formats.",
      "Or enter a date string to convert it to Unix seconds and milliseconds.",
      "View the result in ISO 8601, UTC, local time, and relative formats.",
      "Copy any output value using the copy button.",
    ],
    items: [
      {
        question: "Can I convert Unix timestamps to human-readable dates?",
        answer:
          "Yes. Enter Unix seconds or milliseconds and the tool instantly shows ISO 8601, UTC, local, and relative time formats.",
      },
      {
        question: "Can I convert dates back to Unix time?",
        answer:
          "Yes. Enter a date string and the tool outputs the corresponding Unix timestamp in both seconds and milliseconds.",
      },
      {
        question: "Does it handle millisecond timestamps?",
        answer:
          "Yes. Signed integers with an absolute value above 32,503,680,000 are milliseconds. Smaller magnitudes and the boundary itself are seconds. For milliseconds close to 1970, use an ISO date instead.",
      },
      {
        question: "What is the Unix epoch?",
        answer:
          "The Unix epoch is January 1, 1970 00:00:00 UTC. Unix timestamps count the number of seconds elapsed since this reference point.",
      },
      {
        question: "Which timezone is used for local time display?",
        answer:
          "Local time uses your browser's timezone setting. UTC output is always shown alongside for unambiguous reference.",
      },
    ],
  },
  "/tools/encode/hash": {
    about:
      "Calculate MD5, SHA-1, SHA-256, SHA-512 and SHA3-256 digests for text or a file. Enable HMAC to compute keyed digests with a secret key. Compare a downloaded file with a published checksum or check a webhook signature. All processing runs in your browser.",
    howToUse: [
      "Enter or paste text into the input field.",
      "Use Upload to hash a file instead. The five digests appear together in Hash Results.",
      "For HMAC, enable the HMAC option and enter your secret key.",
      "View the hash digest in the output area and copy it with the copy button.",
    ],
    items: [
      {
        question: "Which hash algorithm should I use for security?",
        answer:
          "Use SHA-256 or stronger (SHA-384, SHA-512, SHA3) for new systems. MD5 and SHA-1 are provided for legacy compatibility but are considered weak against collision attacks.",
      },
      {
        question: "What is HMAC?",
        answer:
          "HMAC (Hash-based Message Authentication Code) is a keyed hash that provides both integrity and authenticity verification. Both sender and receiver must share the same secret key.",
      },
      {
        question: "Can I hash files?",
        answer:
          "Yes. Click Upload to choose a file up to 16 MB. The tool hashes the original bytes directly in your browser.",
      },
      {
        question: "Is MD5 still safe to use?",
        answer:
          "MD5 is not collision-resistant and should not be used for security-sensitive purposes. It is acceptable for non-security checksums and legacy system compatibility.",
      },
      {
        question: "Is my data sent to a server during hashing?",
        answer:
          "No. The browser computes the digests locally. Your text, files and HMAC keys stay on your device.",
      },
      {
        question: "How do I generate a SHA-256 hash online?",
        answer:
          "Type or paste text, or choose Upload. Find SHA-256 under Hash Results and use its Copy button.",
      },
      {
        question: "How do I create an HMAC?",
        answer:
          "Turn on Enable HMAC, enter the HMAC Key and provide your message or file. Copy the keyed digest for the algorithm you need: HMAC is computed with SHA-1, SHA-256, SHA-512 and SHA3-256, not MD5. A key that is not valid in its chosen Key Encoding is reported as such.",
      },
    ],
  },
  "/tools/encode/crc32": {
    about:
      "Calculate CRC32 checksums for text and files directly in your browser. CRC32 (Cyclic Redundancy Check) is a fast, widely-used error-detection algorithm that produces a 32-bit checksum. It is used in file formats like ZIP and PNG, network protocols like Ethernet, storage systems, and data transfer pipelines to verify data integrity. While CRC32 is not cryptographically secure, it is extremely fast and effective at catching accidental data corruption. This tool computes CRC32 for text input and file uploads entirely client-side.",
    howToUse: [
      "Enter text or upload a file to calculate its CRC32 checksum.",
      "The checksum is computed instantly and displayed as a hexadecimal value.",
      "Copy the checksum using the copy button.",
      "Compare checksums to verify file or data integrity across transfers.",
    ],
    items: [
      {
        question: "Is CRC32 cryptographically secure?",
        answer:
          "No. CRC32 is designed for error detection, not security. It can catch accidental data corruption but should not be used for tamper detection or authentication.",
      },
      {
        question: "Can I checksum files with CRC32?",
        answer:
          "Yes. The tool supports both text input and file uploads for CRC32 calculation.",
      },
      {
        question: "Where is CRC32 commonly used?",
        answer:
          "CRC32 is used in ZIP archives, PNG images, Ethernet frame checks, GZIP compression, and many storage and network protocols for integrity verification.",
      },
      {
        question: "How long is a CRC32 checksum?",
        answer:
          "CRC32 produces a 32-bit (4-byte) value, typically displayed as an 8-character hexadecimal string.",
      },
      {
        question: "Is my file uploaded to a server?",
        answer:
          "No. Files are read and checksummed entirely in your browser. No data leaves your device.",
      },
    ],
  },
  "/tools/encode/aes": {
    about:
      "Encrypt and decrypt text and files using AES-256-GCM, a modern authenticated encryption standard, directly in your browser. AES-GCM provides both confidentiality and integrity protection, ensuring data cannot be read or tampered with without the correct key. This tool derives the encryption key from your passphrase using PBKDF2-SHA256 with a random salt and IV, following security best practices. Everything runs locally via the Web Crypto API — your plaintext, ciphertext, and passphrase are never transmitted to any server.",
    howToUse: [
      "Enter or paste the text you want to encrypt in the input field.",
      "Enter a strong passphrase that will be used to derive the encryption key.",
      "Click Encrypt to produce the ciphertext, or paste ciphertext and click Decrypt.",
      "Copy the output using the copy button.",
    ],
    items: [
      {
        question: "Which AES mode is used?",
        answer:
          "The tool uses AES-256-GCM, an authenticated encryption mode that provides both confidentiality and integrity. The key is derived from your passphrase using PBKDF2-SHA256.",
      },
      {
        question: "Does encryption happen in the browser?",
        answer:
          "Yes. All encryption and decryption operations run locally using the Web Crypto API. Your data and passphrase never leave your device.",
      },
      {
        question: "What makes AES-GCM better than AES-CBC?",
        answer:
          "AES-GCM is an authenticated encryption mode that detects tampering automatically. AES-CBC requires a separate MAC for integrity, and is more vulnerable to padding oracle attacks.",
      },
      {
        question: "How is the encryption key derived from my passphrase?",
        answer:
          "The tool uses PBKDF2 with SHA-256 and a random salt to derive a 256-bit AES key from your passphrase. A fresh random IV is generated for each encryption operation.",
      },
      {
        question: "Can I encrypt files?",
        answer:
          "Yes. The tool supports encrypting and decrypting both text input and file uploads using AES-256-GCM. Files up to 32 MB can be encrypted. The encrypted payload is text about 1.8 times the file's size, so it can be downloaded as a file, and Decrypt accepts payload files as large as the biggest file the tool encrypts.",
      },
    ],
  },
  "/tools/encode/jwt-verify": {
    about:
      "Verify the signature on a JSON Web Token, or sign a new one, using the same algorithms your API uses: HS256/384/512 with a shared secret, RS256/384/512 and PS256/384/512 with RSA keys, ES256/384/512 with EC keys, and EdDSA with Ed25519. Keys can be PEM (SPKI public or PKCS#8 private), a JWK, or a JWK Set, where the token's kid picks the key. The algorithm is read from the token header and the key must fit it, so an RSA public key is never silently used as an HMAC secret. Unsecured tokens (alg: none) and unknown critical headers are rejected. Everything runs in your browser through the Web Crypto API.",
    howToUse: [
      "Choose Verify to check an existing token, or Sign to create one.",
      "To verify, paste the token and the secret or public key, then click Verify.",
      "To sign, pick an algorithm, enter the payload and any extra header fields, add the secret or private key, then click Sign.",
      "Read the result and any warnings about expiry, short secrets or small RSA keys.",
    ],
    items: [
      {
        question: "Is it safe to paste a secret or private key here?",
        answer:
          "Verification and signing run locally through the Web Crypto API, and nothing you enter is sent to a server. Even so, prefer test keys, and verify with a public key where you can. A production HMAC secret is better checked inside your own infrastructure.",
      },
      {
        question: "Which key formats are supported?",
        answer:
          "Shared secrets as UTF-8, Base64, Base64URL or hex for HS* algorithms; PEM SPKI public keys and PKCS#8 private keys; and JWKs or JWK Sets. A private key can verify as well as sign. PKCS#1, SEC1 and certificate PEMs are recognised, and the tool tells you the openssl command that converts them.",
      },
      {
        question: "Why is my ES256 signature reported as the wrong length?",
        answer:
          "JWS ECDSA signatures are the raw r and s values joined together: 64 bytes for ES256. Many crypto libraries emit DER-encoded signatures instead, which are a different length and must be converted before they form a valid JWT.",
      },
      {
        question: "Does a valid signature mean the token should be accepted?",
        answer:
          "Not on its own. The signature proves the token was issued by the key holder and not modified. Your application must still check expiry (exp), not-before (nbf), issuer (iss) and audience (aud). This tool flags expired and not-yet-valid tokens but does not enforce a policy.",
      },
      {
        question: "Why are alg: none tokens rejected?",
        answer:
          "An unsecured token has no signature, so there is nothing to verify, and accepting one lets anyone forge claims. Real verifiers must refuse them, and so does this tool.",
      },
      {
        question: "What is the algorithm-confusion warning?",
        answer:
          "If a server accepts HS256 tokens and uses its RSA public key as the HMAC secret, anyone with the public key can forge tokens. The tool warns when a PEM key is used as an HMAC secret so you can spot a token built that way.",
      },
    ],
  },
  "/tools/encode/rsa": {
    about:
      "Sign messages with an RSA private key and verify signatures with the corresponding public key, all in your browser. RSA digital signatures provide authentication and non-repudiation — proving that a message was created by the holder of a specific private key and was not altered in transit. This tool accepts PEM-encoded keys (PKCS#8 for private, SPKI for public) and uses the Web Crypto API for all operations. Your private keys and messages never leave your device.",
    howToUse: [
      "Paste your PEM-encoded private key to sign, or public key to verify.",
      "Enter the message you want to sign or verify.",
      "Click Sign to generate a signature, or paste a signature and click Verify.",
      "Copy the signature output using the copy button.",
    ],
    items: [
      {
        question: "Which key formats are supported?",
        answer:
          "Private keys should be in PKCS#8 PEM format and public keys in SPKI PEM format. These are the standard formats used by OpenSSL and most cryptographic libraries.",
      },
      {
        question: "Can this encrypt data with RSA?",
        answer:
          "No. This tool focuses specifically on RSA digital signatures (sign and verify). For encryption, use the AES Encryption & Decryption tool.",
      },
      {
        question: "Which signature algorithm is used?",
        answer:
          "The tool uses RSASSA-PKCS1-v1_5 with SHA-256 via the Web Crypto API, which is widely compatible with most systems.",
      },
      {
        question: "Is my private key sent to a server?",
        answer:
          "No. All signing and verification happens locally in your browser via the Web Crypto API. Your private key never leaves your device.",
      },
      {
        question: "What are RSA signatures used for?",
        answer:
          "RSA signatures verify document authenticity, authenticate API requests, sign software releases and packages, validate JWT tokens, and prove message origin in secure communications.",
      },
    ],
  },
  "/tools/encode/url": {
    about:
      "Encode and decode URL components using percent-encoding, the standard mechanism for representing special characters in URLs. When building API requests, form submissions, query strings, or redirect URLs, special characters like spaces, ampersands, and equals signs must be percent-encoded to be transmitted correctly. This tool supports both full URI encoding (preserving URL structure) and component encoding (encoding delimiters such as / and ?). All encoding and decoding runs locally in your browser.",
    howToUse: [
      "Paste text containing special characters to encode it for use in URLs.",
      "Or paste a percent-encoded string to decode it back to readable text.",
      "Choose between full URI mode and component mode based on your needs.",
      "Copy the result using the copy button.",
    ],
    items: [
      {
        question: "What is the difference between full URI and component mode?",
        answer:
          "Full URI mode preserves URL structure characters like /, ?, and #. Component mode encodes those delimiters for individual values. Input is limited to 1,000,000 characters.",
      },
      {
        question: "Can I decode percent-encoded strings?",
        answer:
          "Yes. Switch to decode mode and paste a percent-encoded string to convert it back to readable text.",
      },
      {
        question: "When do I need URL encoding?",
        answer:
          "URL encoding is required when including special characters in query strings, form data, redirect URLs, API parameters, and any context where characters like &, =, spaces, or unicode must be safely embedded in a URL.",
      },
      {
        question: "What is percent-encoding?",
        answer:
          "Percent-encoding represents a byte as a % followed by two hex digits. For example, a space becomes %20, and an ampersand becomes %26.",
      },
      {
        question: "Is my data sent to a server?",
        answer:
          "No. All encoding and decoding runs locally in your browser using standard JavaScript APIs.",
      },
    ],
  },
  "/tools/text/case": {
    about:
      "Convert text between common naming conventions used in programming, writing, and data processing. This tool transforms text into camelCase, PascalCase, snake_case, kebab-case, CONSTANT_CASE, Title Case, Sentence case, and more with a single click. Case conversion is a routine task when adapting variable names between languages, formatting API field names, preparing database column names, or normalizing text for display. All conversion runs locally in your browser.",
    howToUse: [
      "Paste or type text into the input area.",
      "Select the target case format from the available options.",
      "View all converted outputs simultaneously.",
      "Copy any output variant using the copy button next to it.",
    ],
    items: [
      {
        question: "Which text cases are supported?",
        answer:
          "The tool supports camelCase, PascalCase, snake_case, kebab-case, CONSTANT_CASE, Title Case, UPPERCASE and lowercase.",
      },
      {
        question: "Can I convert multiple lines at once?",
        answer:
          "Yes. Multi-line input is converted line by line, preserving line breaks.",
      },
      {
        question: "How does the tool detect word boundaries?",
        answer:
          "The tool splits on spaces, underscores, hyphens, dots, slashes, and camelCase boundaries to identify individual words before re-joining in the target format.",
      },
      {
        question: "What is the difference between camelCase and PascalCase?",
        answer:
          "camelCase starts with a lowercase letter (myVariableName), while PascalCase starts with an uppercase letter (MyVariableName). Both capitalise subsequent words.",
      },
      {
        question: "When should I use snake_case vs kebab-case?",
        answer:
          "snake_case is common in Python, Ruby, SQL, and environment variables. kebab-case is common in URLs, CSS class names, CLI flags, and file names.",
      },
    ],
  },
  "/tools/text/regex": {
    about:
      "Test and debug regular expressions with live matching, capture group highlighting, and flag support. Regular expressions are a powerful pattern-matching language used for text search, validation, extraction, and replacement in virtually every programming language. This tester uses the browser JavaScript RegExp engine, giving you accurate results for patterns you will use in frontend and Node.js code. Matches are highlighted in real time as you type, and capture groups are displayed in a structured table. The regex runs in a Web Worker to avoid blocking the page on complex patterns.",
    howToUse: [
      "Enter your regular expression pattern in the pattern field.",
      "Set flags (g, i, m, s, u) using the flag toggles.",
      "Type or paste test text in the input area.",
      "View highlighted matches and capture group details in real time.",
    ],
    items: [
      {
        question: "Which regex engine is used?",
        answer:
          "The tool uses the browser JavaScript RegExp engine, so pattern behaviour matches what you get in frontend JavaScript and Node.js.",
      },
      {
        question: "Can I test capture groups and flags?",
        answer:
          "Yes. The tester displays all capture groups (numbered and named) in a structured table and supports standard flags: global (g), case-insensitive (i), multiline (m), dotAll (s), and unicode (u).",
      },
      {
        question: "Will complex patterns freeze the page?",
        answer:
          "Each search runs in a separate worker with a 500 ms timeout. The pattern and test string can each contain up to 1,000,000 characters. Only the first 10,000 matches are displayed and copied.",
      },
      {
        question: "Can I use this to test regex for other languages?",
        answer:
          "The tool uses JavaScript regex syntax, which is largely compatible with other languages. However, features like lookbehinds, possessive quantifiers, and atomic groups vary between engines.",
      },
      {
        question: "What are common use cases for regex?",
        answer:
          "Regular expressions are used for form validation, log parsing, search-and-replace in editors, URL routing, data extraction from text, and input sanitisation in applications.",
      },
    ],
  },
  "/tools/text/lorem": {
    about:
      'Generate placeholder text for design mockups, layout testing, and content prototyping. Lorem Ipsum is the standard dummy text used by designers and developers since the 1500s to fill layouts without distracting from the visual design. This generator lets you produce 1 to 100 words, sentences, or paragraphs, with options to start with the classic "Lorem ipsum dolor sit amet" opening. All text is generated locally in your browser.',
    howToUse: [
      "Select the output unit: words, sentences, or paragraphs.",
      "Set the quantity of units to generate.",
      "Optionally enable the classic Lorem ipsum opening.",
      "Click Generate and copy the result.",
    ],
    items: [
      {
        question: "Can I generate words, sentences, and paragraphs?",
        answer:
          "Yes. You can choose the output unit (words, sentences, or paragraphs) and choose a count from 1 to 100.",
      },
      {
        question: "Can output start with classic lorem ipsum text?",
        answer:
          'Yes. There is an option to start the output with the traditional "Lorem ipsum dolor sit amet" opening.',
      },
      {
        question: "What is Lorem Ipsum?",
        answer:
          "Lorem Ipsum is scrambled Latin text derived from Cicero's De Finibus (45 BC). It has been the typesetting industry's standard placeholder text since the 1500s.",
      },
      {
        question: "Why use placeholder text instead of real content?",
        answer:
          "Placeholder text allows designers and developers to focus on layout, typography, and visual hierarchy without being distracted by meaningful content during the prototyping phase.",
      },
      {
        question: "Is the generated text random?",
        answer:
          "The generator randomly selects words from a local word list. If you enable the classic opening, the first sentence or the first one or two words are fixed.",
      },
    ],
  },
  "/tools/data/baseconv": {
    about:
      "Convert numbers between binary (base 2), octal (base 8), decimal (base 10), and hexadecimal (base 16) representations. Number base conversion is a fundamental operation in programming, computer science, and digital electronics. Developers routinely convert between bases when working with bitwise operations, memory addresses, colour codes, file permissions, and low-level protocols. This tool uses BigInt for arbitrary-precision conversion, handling signed integers without floating-point rounding. All conversion runs locally in your browser.",
    howToUse: [
      "Enter a number in any supported base (binary, octal, decimal, or hex).",
      "Select the input base. Any prefix must match that base.",
      "View the instant conversion to all other bases.",
      "Copy any output value using the copy button.",
    ],
    items: [
      {
        question: "Which number bases are supported?",
        answer:
          "Binary (base 2), octal (base 8), decimal (base 10), and hexadecimal (base 16) are supported for bidirectional conversion.",
      },
      {
        question: "Does it support very large numbers?",
        answer:
          "Yes. BigInt keeps integers exact. Input is limited to 1,000,000 characters, including the sign and any prefix.",
      },
      {
        question: "Can I convert negative numbers?",
        answer:
          "Yes. Place the minus sign before the digits or prefix, as in -0xFF. The sign is preserved in each base and negative zero becomes zero.",
      },
      {
        question: "What are common uses for base conversion?",
        answer:
          "Base conversion is used for bitwise operations, reading memory addresses, setting Unix file permissions (octal), defining CSS colour codes (hex), and understanding binary data formats.",
      },
      {
        question: "Is the conversion accurate for very large numbers?",
        answer:
          "Yes. BigInt provides exact integer arithmetic regardless of number size, unlike standard JavaScript numbers which lose precision beyond 53 bits.",
      },
    ],
  },
  "/tools/encode/jwt": {
    about:
      "Decode JSON Web Tokens (JWTs) to inspect their header, payload, and metadata without needing a secret key. JWTs are the standard token format for authentication and authorization in modern web APIs, single sign-on systems, and OAuth flows. This decoder splits the token into its three parts (header, payload, signature), shows the decoded JSON, and highlights important fields like expiration (exp), issued-at (iat), issuer (iss), and audience (aud). Bearer prefixes are stripped automatically. All decoding happens locally — your tokens are never sent to a server.",
    howToUse: [
      "Paste a JWT (with or without the Bearer prefix) into the input field.",
      "The header and payload are decoded and displayed instantly.",
      "Review expiration, issued-at, and other standard claims highlighted in the output.",
      "Copy decoded sections using the copy button.",
    ],
    items: [
      {
        question: "Does this tool verify JWT signatures?",
        answer:
          "No. This tool decodes the header and payload without checking the signature. To verify a signature with a secret, PEM or JWK, use the JWT Verifier & Signer, which also runs entirely in your browser.",
      },
      {
        question: "Can I paste tokens with Bearer prefix?",
        answer:
          "Yes. The tool automatically strips the Bearer prefix before decoding.",
      },
      {
        question: "What JWT claims are highlighted?",
        answer:
          "Standard claims like exp (expiration), iat (issued at), nbf (not before), iss (issuer), sub (subject), and aud (audience) are identified and displayed with human-readable labels.",
      },
      {
        question: "Is my token sent to a server?",
        answer:
          "No. All decoding happens locally in your browser. Your JWT and its contents never leave your device.",
      },
      {
        question: "Can I decode expired tokens?",
        answer:
          "Yes. The decoder works on any valid JWT structure regardless of expiration status. It will show the expiration time so you can see when the token expired.",
      },
      {
        question: "How do I decode a JWT without a secret key?",
        answer:
          "JWT payloads and headers are Base64url-encoded, not encrypted, so you can read them without any secret. Paste the token to inspect its header, claims, and expiration. The secret is only needed to verify the signature, not to decode the contents.",
      },
      {
        question: "Is it safe to paste a JWT into an online decoder?",
        answer:
          "With this tool, yes — decoding happens entirely in your browser and the token is never sent to a server. Still, treat production tokens as secrets and avoid pasting them into tools that transmit data remotely.",
      },
    ],
  },
  "/tools/encode/escape": {
    about:
      "Escape and unescape strings for HTML, JSON, URLs, and regular expressions. String escaping converts special characters into safe representations for a target context — preventing injection attacks, encoding issues, and syntax errors. Developers need escaping when building HTML templates, constructing JSON strings, embedding values in URLs, or writing regex patterns with literal special characters. This tool handles all four major escaping contexts in both directions, running entirely in your browser.",
    howToUse: [
      "Paste the string you need to escape or unescape.",
      "Select the escaping context: HTML, JSON, URL, or Regex.",
      "Choose Escape or Unescape direction.",
      "Copy the result using the copy button.",
    ],
    items: [
      {
        question: "Which escape modes are available?",
        answer:
          "HTML entity escaping, JSON string escaping, URL percent-encoding, and regex special character escaping are all supported in both escape and unescape directions.",
      },
      {
        question: "Can escaped strings be reversed?",
        answer:
          "Yes. Unescape converts escaped text back in every mode. HTML decodes numeric references (&#60; and &#x3C;), the five entities Escape writes and common named ones such as &nbsp;, &apos;, &copy; and &mdash;; other names are left as written. A malformed percent sequence or an invalid JSON escape such as \\x41 is reported as an error instead of being passed through unchanged, and URL escaping refuses text with an unpaired surrogate, which UTF-8 cannot represent.",
      },
      {
        question: "When should I use HTML escaping?",
        answer:
          "HTML escaping is essential when inserting user-supplied text into HTML to prevent XSS (cross-site scripting) attacks. Characters like <, >, &, and quotes are converted to HTML entities.",
      },
      {
        question: "What does JSON escaping handle?",
        answer:
          "JSON escaping handles special characters that need backslash escaping in JSON strings: quotes, backslashes, newlines, tabs, and control characters.",
      },
      {
        question: "Is my data sent to a server?",
        answer:
          "No. All escaping and unescaping runs locally in your browser. Your strings never leave your device.",
      },
    ],
  },
  "/tools/data/color": {
    about:
      "Convert colours between HEX, RGB, HSL, and OKLCH formats, check their WCAG contrast, and generate related colour palettes. Colour conversion is a daily task for frontend developers and designers working across CSS, design tools, and brand guidelines that may specify colours in different formats. The contrast checker computes the WCAG 2.2 contrast ratio of your colour as text on white, on black, and on any background you enter, and shows whether it passes AA and AAA for body text and large text, and the 3:1 minimum for icons and UI components. This tool parses any supported format, shows all conversions at once, and generates palette variations. All processing runs locally in your browser.",
    howToUse: [
      "Enter a colour value in any supported format: HEX (#FF5733), RGB, HSL, or OKLCH.",
      "Optionally enter a background colour to check contrast against.",
      "Read the conversions and the contrast results, with pass or fail for AA, AA Large, AAA, AAA Large and UI 3:1.",
      "Copy any colour value using the copy button.",
    ],
    items: [
      {
        question: "Which colour formats are supported?",
        answer:
          "HEX (#RRGGBB, #RGB, and #RRGGBBAA or #RGBA), RGB (rgb(r, g, b) with numbers or percentages, commas or spaces), HSL (hsl(h, s%, l%) with decimals and deg, grad, rad or turn hue units), and OKLCH (oklch(L C H)) inputs are all parsed and converted between formats. An alpha value is accepted but ignored: outputs are for the opaque colour.",
      },
      {
        question: "Can I generate a related palette?",
        answer:
          "Yes. The tool generates a palette of 4 to 12 colours with evenly spaced hues at the same saturation and lightness as your colour. For greys and near-greys, where rotating the hue would change nothing, it produces a lightness ramp instead.",
      },
      {
        question: "What is OKLCH and why use it?",
        answer:
          "OKLCH is a perceptually uniform colour space where equal numeric changes produce visually equal changes in colour. It produces more natural-looking palettes and gradients than HSL, and is supported in modern CSS.",
      },
      {
        question: "How is the contrast ratio calculated?",
        answer:
          "With the WCAG 2.2 formula: (L1 + 0.05) / (L2 + 0.05), where L1 and L2 are the relative luminances of the lighter and darker colour. AA requires 4.5:1 for body text and 3:1 for large text (24px, or 18.66px bold); AAA requires 7:1 and 4.5:1; non-text elements such as icons, input borders and focus indicators need 3:1. WCAG does not allow rounding, so the ratio is compared unrounded and displayed truncated: 4.499:1 shows as 4.49:1 and fails AA.",
      },
      {
        question: "Does the contrast checker handle transparent colours?",
        answer:
          "No. The alpha value in rgba(), hsla() and eight- or four-digit hex is ignored, so the result is for the opaque colour. To check a semi-transparent colour, work out the colour it produces over its background and enter that instead.",
      },
      {
        question: "Can I use the output directly in CSS?",
        answer:
          "Yes. All output formats are valid CSS colour values that you can copy directly into your stylesheets.",
      },
      {
        question: "Is my data sent to a server?",
        answer:
          "No. All colour conversion and palette generation happens locally in your browser.",
      },
    ],
  },
  "/tools/data/xml": {
    about:
      'Check that an XML document is well-formed, then pretty-print it with consistent indentation or minify it to a single line. Errors are reported with the exact line and column and a plain explanation: a mismatched closing tag names the tag that is still open and where it started. The checker covers XML 1.0 and Namespaces in XML: the XML declaration and DOCTYPE syntax, tag nesting, attribute syntax and duplicates (including two prefixes for the same namespace), entity and character references, illegal characters, comment and CDATA rules, a single root element, qualified names, reserved namespace bindings, and undeclared prefixes. Formatting keeps your text, entity references, CDATA sections and comments exactly as written, and never reflows mixed content or elements marked xml:space="preserve". Everything runs locally in your browser.',
    howToUse: [
      "Paste or type XML into the input.",
      "Read the status line: it either confirms the document is well-formed or points to the first error by line and column.",
      "Choose Format and an indent, or Minify to strip the whitespace between tags.",
      "Copy the result, or use it as the new input.",
    ],
    items: [
      {
        question: "Does this validate against a DTD or XML Schema?",
        answer:
          "No. It checks well-formedness: whether the document is correct XML that any parser will accept. Validity against a DTD or XSD is a separate, stricter check that needs the schema.",
      },
      {
        question: "Will formatting change my data?",
        answer:
          'Formatting only replaces indentation: whitespace containing a line break between tags in element-only content. Text, attribute values, entity references, CDATA and comments are copied exactly. Whitespace without a line break, such as the space in <b>Hello</b> <b>world</b>, is treated as content, and elements with only text or whitespace inside, elements that mix text and child elements, and anything under xml:space="preserve" are left untouched.',
      },
      {
        question: "Why is &nbsp; reported as an undefined entity?",
        answer:
          "XML predefines only five entities: &amp;, &lt;, &gt;, &quot; and &apos;. Others, such as HTML's &nbsp;, must be declared in a DTD. Use a character reference like &#160; instead, or declare the entity. Documents with an external DTD are not flagged, because the entity may be defined there.",
      },
      {
        question: "Why does an undeclared prefix count as an error?",
        answer:
          "A name like soap:Envelope only makes sense when xmlns:soap is declared on that element or an ancestor. Namespace-aware parsers, which is nearly all of them, reject the document otherwise.",
      },
      {
        question: "Is my XML uploaded anywhere?",
        answer:
          "No. Parsing and formatting run entirely in your browser, and nothing you paste is sent to a server.",
      },
    ],
  },
  "/tools/data/yaml": {
    about:
      "Convert between YAML and JSON formats with validation feedback. YAML is a human-readable data serialisation language commonly used for configuration files (Docker Compose, Kubernetes manifests, CI/CD pipelines, Ansible playbooks) and data exchange. This converter lets you paste YAML and get valid JSON, or paste JSON and get clean YAML output. It validates your input and reports syntax errors with details. Key sorting is available for deterministic output. All conversion runs locally in your browser.",
    howToUse: [
      "Paste YAML to convert it to JSON, or paste JSON to convert it to YAML.",
      "Select the conversion direction using the mode toggle.",
      "Optionally enable key sorting for deterministic output.",
      "Copy the converted result using the copy button.",
    ],
    items: [
      {
        question: "Can I convert YAML to JSON and JSON to YAML?",
        answer:
          "Yes. Conversion works in both directions with real-time validation and error feedback.",
      },
      {
        question: "Can I sort keys during conversion?",
        answer:
          "Yes. Key sorting produces alphabetically ordered output, which is useful for consistent diffs and version control.",
      },
      {
        question: "Which YAML features are supported?",
        answer:
          'Nested mappings, arrays, multiline strings and ordinary aliases are supported. Conversion limits nesting to 256 levels and checks alias expansion. Cycles and non-finite numbers cannot be represented in JSON. Sets (!!set), ordered maps (!!omap), binary (!!binary), lists or maps used as keys, and keys that would become the same JSON key (such as 1 and quoted "1") are refused with their line rather than converted with data missing. Integer IDs retain their digits. Decimals and exponent notation use floating-point arithmetic, so quote them if you need exact precision.',
      },
      {
        question: "Will YAML syntax errors be reported?",
        answer:
          "Yes. Invalid YAML input produces specific error messages with line numbers to help you locate and fix the issue.",
      },
      {
        question: "Is my configuration data sent to a server?",
        answer:
          "No. All conversion and validation happens locally in your browser. Your YAML and JSON data never leaves your device.",
      },
    ],
  },
  "/tools/time/cron": {
    about:
      "Parse and build cron expressions with a human-readable description and a preview of upcoming execution times. Cron expressions define recurring schedules in Unix cron jobs, CI/CD pipelines, Kubernetes CronJobs, cloud scheduler services, and task automation systems. This tool accepts standard five-field cron expressions (minute, hour, day-of-month, month, day-of-week), translates them to plain English, and calculates the next scheduled run times from the current moment. All parsing runs locally in your browser.",
    howToUse: [
      "Enter a five-field cron expression (e.g. 0 9 * * 1-5 for weekdays at 9 AM).",
      "Read the human-readable description of the schedule.",
      "Review the list of next upcoming execution times.",
      "Adjust the expression and see results update in real time.",
    ],
    items: [
      {
        question: "What cron format is supported?",
        answer:
          "The parser accepts standard five-field cron expressions: minute (0-59), hour (0-23), day of month (1-31), month (1-12 or JAN-DEC), and day of week (0-7 or SUN-SAT, where 0 and 7 are Sunday). The macros @yearly, @annually, @monthly, @weekly, @daily, @midnight and @hourly work too; @reboot has no schedule, so it has no run times. When both day fields are restricted, a day matching either one runs, as in Vixie cron and cronie.",
      },
      {
        question: "Can I preview upcoming run times?",
        answer:
          "Yes. The tool calculates and displays the next several scheduled execution times from the current moment.",
      },
      {
        question: "What do special characters mean in cron?",
        answer:
          "* means every value, , separates list items, - defines ranges, and / defines step values. For example, */5 in the minute field means every 5 minutes. A step counts within its field, so */45 runs at minutes 0 and 45 of each hour, not every 45 minutes around the clock; the description says when a step restarts like this.",
      },
      {
        question: "Can I use this for Kubernetes CronJobs?",
        answer:
          "Yes. Kubernetes CronJobs use the standard five-field cron format, which is exactly what this tool parses. The expression you build here can be used directly in your CronJob spec.",
      },
      {
        question: "Is my cron expression sent to a server?",
        answer:
          "No. All parsing and schedule calculation happens locally in your browser.",
      },
    ],
  },
  "/tools/data/csv": {
    about:
      "Convert between CSV/TSV and JSON formats for data interchange, analysis, and API integration. CSV (comma-separated values) and TSV (tab-separated values) are the most common formats for tabular data exported from spreadsheets, databases, and analytics tools. This converter transforms delimited text into JSON arrays of objects (using the header row as keys) and converts JSON arrays back to delimited output. It handles quoted fields, comma or tab delimiters, and optional header rows. All conversion runs locally in your browser — your data is never uploaded.",
    howToUse: [
      "Paste CSV or TSV data into the input area.",
      "Select the delimiter mode (comma for CSV, tab for TSV).",
      "Set the header option and review the live JSON output.",
      "To go the other direction, paste a JSON array and convert to CSV/TSV.",
      "Copy the result using the copy button.",
    ],
    items: [
      {
        question: "Does it support CSV and TSV input?",
        answer:
          "Yes. You can switch the delimiter between comma (CSV) and tab (TSV) to match your input format.",
      },
      {
        question: "Can I convert JSON objects back to CSV?",
        answer:
          "Yes. Array-of-object JSON input is converted to delimited output with automatic header row generation from object keys.",
      },
      {
        question: "How are headers handled?",
        answer:
          "With headers enabled, the first row supplies the object keys. Blank and duplicate headers get unique names. Expanded tables are limited to 1,000,000 data cells and 8,000,000 characters of repeated JSON headers.",
      },
      {
        question: "Does it handle quoted fields and commas inside values?",
        answer:
          "Yes. Fields containing commas, newlines, or quotes can be enclosed in double quotes following standard CSV conventions.",
      },
      {
        question: "Is my data sent to a server?",
        answer:
          "No. All conversion happens locally in your browser. Your spreadsheet data never leaves your device.",
      },
    ],
  },
  "/tools/encode/url-parser": {
    about:
      "Parse URLs into their components and build URLs by editing individual parts. Understanding URL structure — protocol, host, port, path, query parameters, and fragment — is essential for debugging API calls, constructing redirect URLs, and analysing links. This tool breaks any URL into its constituent parts, lets you add, edit, or remove query parameters, and reconstructs the full URL instantly. It uses the browser URL API for consistent encoding behaviour. All parsing runs locally in your browser.",
    howToUse: [
      "Paste a URL into the input field to break it into components.",
      "Review the parsed parts: protocol, host, port, path, query parameters, and fragment.",
      "Edit, add, or remove query parameters using the parameter editor.",
      "Copy the reconstructed URL or individual components using the copy buttons.",
    ],
    items: [
      {
        question: "Can I edit query parameters after parsing?",
        answer:
          "Yes. Parse up to 1,000,000 characters and edit up to 500 query parameters. The full URL updates when you change a field.",
      },
      {
        question: "Does it preserve URL encoding rules?",
        answer:
          "Yes. The tool uses the browser URL API for reconstruction, so query parameters are encoded consistently according to standard rules.",
      },
      {
        question: "Which URL components are shown?",
        answer:
          "The tool displays protocol (scheme), hostname, port, pathname, search (query string), individual query parameters, and hash (fragment).",
      },
      {
        question: "Can I use this to debug API request URLs?",
        answer:
          "Yes. Paste a complex API URL to see each query parameter separated and editable. This is especially useful for URLs with many encoded parameters.",
      },
      {
        question: "Is my URL sent to a server?",
        answer:
          "No. All parsing and URL reconstruction happens locally in your browser.",
      },
    ],
  },
  "/tools/encode/base58": {
    about:
      "Encode and decode data using Base58 and Base58Check, the encoding schemes designed for Bitcoin addresses and other cryptocurrency applications. Base58 uses a 58-character alphabet that omits visually ambiguous characters (0, O, I, l) to reduce transcription errors. Base58Check adds a 4-byte checksum (from double SHA-256) for integrity validation, ensuring that addresses and keys can be verified before use. This tool supports both plain Base58 and Base58Check modes, running entirely in your browser.",
    howToUse: [
      "Enter text or hex data to encode as Base58 or Base58Check.",
      "Or paste a Base58-encoded string to decode it.",
      "Select between Base58 (plain) and Base58Check (with checksum) modes.",
      "Copy the result using the copy button.",
    ],
    items: [
      {
        question: "What is the difference between Base58 and Base58Check?",
        answer:
          "Base58Check appends a 4-byte checksum derived from double SHA-256 to help catch typos. The tool encodes up to 2,048 bytes (2,044 with the checksum) and decodes up to 4,096 Base58 characters.",
      },
      {
        question: "Which alphabet is used?",
        answer:
          "The Bitcoin Base58 alphabet: 123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz. It omits 0, O, I, and l to avoid visual ambiguity.",
      },
      {
        question: "Where is Base58 used?",
        answer:
          "Base58 and Base58Check are used for Bitcoin addresses, private keys (WIF format), IPFS content hashes, and other cryptocurrency and distributed system identifiers.",
      },
      {
        question: "Why not just use Base64?",
        answer:
          "Base64 includes characters (+, /, 0, O, I, l) that can be confused when manually transcribed. Base58 was specifically designed to avoid these ambiguities for human-readable identifiers.",
      },
      {
        question: "Is my data sent to a server?",
        answer:
          "No. All encoding and decoding runs locally in your browser, including the SHA-256 checksum computation for Base58Check.",
      },
    ],
  },
  "/tools/network/cidr": {
    about:
      "Calculate IPv4 and IPv6 subnet ranges, network addresses, broadcast addresses, netmasks, wildcard masks, and host counts directly in your browser. CIDR (Classless Inter-Domain Routing) notation is the standard way to describe network ranges in modern networking, used in routing tables, firewall rules, cloud security groups, VPC configurations, and Kubernetes networking. This tool accepts a CIDR expression like 192.168.1.0/24 or 2001:db8::/32 and produces every value you need to plan a subnet, validate a firewall rule, or audit a network design. All math runs locally using arbitrary-precision BigInt — your network topology never leaves your device.",
    howToUse: [
      "Enter a CIDR expression (e.g. 192.168.1.0/24) or a bare IP address.",
      "View the network address, broadcast, host range, masks, and address counts instantly.",
      "Use the preset buttons for common ranges like 10.0.0.0/8 or fe80::/10.",
      "Copy individual values or the full summary using the copy buttons.",
    ],
    items: [
      {
        question: "Does this support IPv6?",
        answer:
          "Yes. The calculator handles both IPv4 (/0–/32) and IPv6 (/0–/128) using BigInt math, including IPv6 :: compression, embedded IPv4 addresses, and link-local detection.",
      },
      {
        question: "What does /24 mean in CIDR notation?",
        answer:
          "The /24 suffix means the first 24 bits of the address are the network portion, leaving 8 bits for hosts. In IPv4 this gives 256 total addresses (254 usable hosts after reserving network and broadcast).",
      },
      {
        question: "Why are /31 and /32 prefixes special?",
        answer:
          "A /32 represents a single host address. A /31 represents a 2-address point-to-point link where both addresses are usable (per RFC 3021), so the calculator does not subtract network and broadcast for these prefixes.",
      },
      {
        question: "What is the wildcard mask used for?",
        answer:
          "Wildcard masks (the inverse of a netmask) are used in Cisco access control lists and OSPF area definitions, where they specify which bits the router should ignore when matching addresses.",
      },
      {
        question: "Is my input sent to a server?",
        answer:
          "No. All CIDR parsing and subnet math runs locally in your browser using BigInt arithmetic. Nothing is transmitted.",
      },
    ],
  },
  "/tools/network/dns": {
    about:
      "Look up a domain's DNS records from your browser: A and AAAA addresses, CNAME aliases, MX mail servers, TXT records (SPF, DMARC, site verification), NS name servers, the SOA record and CAA certificate rules. A web page cannot use your computer's own DNS, so the lookup goes over DNS-over-HTTPS (RFC 8484) straight from your browser to the public resolver you choose: Cloudflare (1.1.1.1) or Google (8.8.8.8). The SuperTools server is not involved. Answers are shown as dig prints them, with each record's TTL.",
    howToUse: [
      "Choose a resolver and a record type, or leave All common types.",
      "Type or paste a domain, such as example.com. A pasted URL or email address works too.",
      "Select Look up.",
      "Read the records by type, and copy one type or all of them.",
    ],
    items: [
      {
        question: "Is my lookup private?",
        answer:
          "The domain you look up, and your IP address, go to the resolver you choose, as they would to any DNS provider; the SuperTools server never sees them. Each resolver publishes its own privacy policy. Nothing is sent until you select Look up.",
      },
      {
        question: "Why can't it use my computer's DNS?",
        answer:
          "Browsers give web pages no access to the system's DNS resolver, so a page can only ask a resolver that speaks DNS-over-HTTPS. The answers are the same public DNS your computer sees, unless your network uses its own internal names or filtering.",
      },
      {
        question: "Why do different resolvers show different answers?",
        answer:
          "Records cached at different times can differ until their TTL runs out, and some domains answer by location (CDNs, geo-DNS). Comparing resolvers is a quick way to check whether a DNS change has spread.",
      },
      {
        question: "How do I check SPF, DMARC and DKIM records?",
        answer:
          "All three are TXT records, labelled when found. SPF sits on the domain itself: look up example.com. DMARC sits under _dmarc: look up _dmarc.example.com. DKIM sits under a selector the mail provider chose, such as google._domainkey.example.com or selector1._domainkey.example.com; the selector appears in the DKIM-Signature header of a message the domain sent.",
      },
      {
        question: "How do I check whether a DNS change has spread?",
        answer:
          "Look the record up with each resolver and compare. Resolvers keep an answer until its TTL, shown beside each record, runs out; once every resolver shows the new value and the old TTL has passed, the change has spread.",
      },
      {
        question: "What does DNSSEC validated mean here?",
        answer:
          "The resolver set the AD flag, saying it checked the answer's DNSSEC signatures. This page reports that claim; it does not check the signatures itself.",
      },
      {
        question:
          "Can it do reverse (PTR) lookups or query other record types?",
        answer:
          "Not yet. It looks up A, AAAA, CNAME, MX, TXT, NS, SOA and CAA records for a domain name. Records of other types that come back with an answer are shown as raw bytes.",
      },
    ],
  },
  "/tools/ids/qrcode": {
    about:
      "Generate QR codes for URLs, plain text, Wi-Fi credentials, contact cards, and any string up to a few thousand characters — directly in your browser. QR codes encode short payloads as a 2D matrix that smartphones, scanners, and modern cameras can read instantly, making them ideal for sharing links, joining Wi-Fi networks, presenting payment details, or distributing app download URLs. This generator runs entirely client-side, supports four error correction levels, and lets you download the result as SVG (scales perfectly) or PNG (works everywhere). Your input is never sent to a server.",
    howToUse: [
      "Type or paste the text or URL you want to encode.",
      "Choose an error correction level: L (smallest), M, Q, or H (most resilient to damage).",
      "Download the QR code as SVG or PNG, or scan it directly from the preview.",
    ],
    items: [
      {
        question: "What is QR error correction?",
        answer:
          "QR codes embed Reed-Solomon error correction so they can still be read when partly damaged or obscured. Level L recovers ~7% damage, M ~15%, Q ~25%, and H ~30%. Higher correction creates denser, larger QR codes.",
      },
      {
        question: "Which error correction level should I pick?",
        answer:
          "Use M for normal screen or print use, Q if the QR will be on a busy or low-quality surface, and H if a logo or sticker may overlap part of the code. L produces the smallest code but is fragile.",
      },
      {
        question: "How much data can a QR code hold?",
        answer:
          "The input limit is 2,953 UTF-8 bytes. The actual capacity depends on the text and error correction level. A four-module white margin surrounds the preview and both downloads.",
      },
      {
        question: "Can I generate Wi-Fi or vCard QR codes?",
        answer:
          "Yes. Paste a Wi-Fi join string (WIFI:T:WPA;S:MySSID;P:MyPassword;;) or a vCard payload to encode it. Most modern phone cameras recognise both formats automatically.",
      },
      {
        question: "Is the QR code generated in my browser?",
        answer:
          "Yes. Generation is entirely local — your input text, URLs, and any sensitive data like Wi-Fi passwords never leave your device.",
      },
    ],
  },
  "/tools/encode/tls-cert": {
    about:
      "Inspect a PEM certificate or chain in your browser. Read the subject, issuer, validity dates, Subject Alternative Names, public key and SHA-256 fingerprint. The viewer parses certificate metadata locally. It does not verify the chain of trust.",
    howToUse: [
      "Paste a PEM certificate or use Upload to choose a PEM file up to 2 MB.",
      "Click Analyze to view the subject, issuer, validity dates, names and fingerprint.",
      "If multiple certificates are pasted, each one is parsed and displayed separately.",
      "Use Copy to copy one certificate or all results as JSON.",
    ],
    items: [
      {
        question: "What certificate details are shown?",
        answer:
          "The viewer shows the subject, issuer, version, serial number, validity dates, algorithms, SHA-256 fingerprint, DER size and Subject Alternative Names.",
      },
      {
        question: "Can I inspect multiple PEM certificates at once?",
        answer:
          "Yes. If you paste a PEM file containing multiple CERTIFICATE blocks (e.g. a full chain), each certificate is parsed and displayed separately.",
      },
      {
        question: "Can I check if a certificate is expired?",
        answer:
          "Yes. The validity dates (not before and not after) are displayed, so you can immediately see if the certificate is currently valid or has expired.",
      },
      {
        question: "What are Subject Alternative Names (SANs)?",
        answer:
          "SANs list the domain names and IP addresses that a certificate is valid for. Modern browsers require the domain to appear in the SAN field, not just the Common Name.",
      },
      {
        question: "Does it read post-quantum certificates?",
        answer:
          "Yes. ML-DSA and SLH-DSA signatures (FIPS 204 and 205) and ML-KEM keys (FIPS 203) are named by parameter set, such as ML-DSA-65 or ML-KEM-768, from the same NIST identifier list as the ASN.1 / DER Decoder. No bit size is shown for these keys: each parameter set has a fixed size and a NIST security category instead. The signature is not checked.",
      },
      {
        question: "Is my certificate data sent to a server?",
        answer:
          "No. All certificate parsing happens locally in your browser. Your PEM data never leaves your device.",
      },
    ],
  },
  "/tools/pdf/unlock": {
    about:
      "Remove password protection from a PDF entirely inside your browser. Supply the password you already use to open the document and the tool decrypts every string and stream, then writes a clean copy with no encryption dictionary — so the unlocked file opens without a prompt in any reader. Decryption runs through a WebAssembly build of qpdf, the long-standing open-source PDF toolkit, executing in a Web Worker on your own device. Most online PDF unlockers upload your file to a server, which means handing a confidential document and its password to a third party. This tool never transmits either. It supports every standard PDF security handler: RC4 40-bit and 128-bit, AES-128, and AES-256.",
    howToUse: [
      "Confirm you own the document or are authorized to modify it.",
      "Drop your PDF onto the upload area, or choose a file from your device.",
      "Type the password you normally use to open the document.",
      "Leave the password empty if the PDF opens freely but blocks printing or copying.",
      "Select Unlock PDF, then download the decrypted copy.",
    ],
    items: [
      {
        question: "Is my PDF uploaded to a server?",
        answer:
          "No. The file is read directly in your browser and decrypted by a WebAssembly module running in a Web Worker on your device. Neither the PDF nor the password is transmitted anywhere, and the worker is terminated as soon as the result is ready.",
      },
      {
        question: "Can this recover a password I do not know?",
        answer:
          "No. This tool removes protection from a document you can already open, which requires the correct password. It does not guess, crack, or brute-force passwords.",
      },
      {
        question:
          "What is the difference between a user password and an owner password?",
        answer:
          "A user password is required to open the document at all. An owner password leaves the PDF readable but restricts actions like printing, copying text, or editing. Either one works here, and removing the encryption clears the restrictions along with it.",
      },
      {
        question:
          "The PDF opens without a password but I cannot print or copy. Will this help?",
        answer:
          "Yes. That is an owner password with an empty user password. Leave the password field blank and unlock the file — the permission restrictions are removed along with the encryption.",
      },
      {
        question: "Which types of PDF encryption are supported?",
        answer:
          "All standard security handlers: RC4 40-bit and 128-bit (revisions 2 and 3), AES-128 (revision 4), and AES-256 (revisions 5 and 6). Enterprise DRM systems such as Adobe LiveCycle or FileOpen use custom handlers and cannot be removed with a password.",
      },
      {
        question: "Does unlocking change the contents of my PDF?",
        answer:
          "Document content — text, images, and page structure — is preserved. qpdf rewrites the file without the encryption layer, so the internal file structure and size may change: streams are recompressed and objects can be renumbered. Keep your original until you have checked the unlocked copy.",
      },
      {
        question: "Am I allowed to remove a password from any PDF?",
        answer:
          "Only remove protection from documents you own or are authorized to modify. Bypassing protection on material you have no right to alter may breach the document owner's terms or your local law. This tool requires the correct password precisely because it is meant for documents you already have legitimate access to.",
      },
      {
        question: "Does this work offline?",
        answer:
          "Not reliably. The work happens on your device and never needs a server, but each run starts a fresh engine and the browser may check with the site before reusing its files, so keep a connection while you use the tool.",
      },
      {
        question: "Is there a file size limit?",
        answer:
          "Files up to 100 MB are accepted. The limit exists because the PDF is held in browser memory during decryption, and larger files would risk exhausting the tab.",
      },
    ],
  },
  "/tools/pdf/encrypt": {
    about:
      "Add password protection to a PDF entirely inside your browser. Choose a password, optionally restrict printing, copying, editing and commenting, and the tool writes an encrypted copy that no reader will open without the password. Encryption runs through a WebAssembly build of qpdf, the long-standing open-source PDF toolkit, executing in a Web Worker on your own device. Most online PDF protection services upload your file to a server, which means handing a confidential document to a third party and trusting them with the password you chose for it. This tool transmits neither. The default is AES-256, the strongest encryption the PDF format defines, with AES-128 available when a document has to open in much older software.",
    howToUse: [
      "Drop your PDF onto the upload area, or choose a file from your device.",
      "Type the password readers will need to open the document, then confirm it.",
      "Leave the encryption on AES-256 unless the file must open in very old software.",
      "Clear any of the Allow boxes to restrict printing, copying, editing or commenting.",
      "Select Protect PDF, then download the encrypted copy.",
    ],
    items: [
      {
        question: "Is my PDF uploaded to a server?",
        answer:
          "No. The file is read directly in your browser and encrypted by a WebAssembly module running in a Web Worker on your device. Neither the PDF nor the password is transmitted anywhere, and the worker is terminated as soon as the result is ready.",
      },
      {
        question: "What happens if I forget the password?",
        answer:
          "The document becomes unreadable. This is real encryption with no recovery path and no backdoor — nobody, including us, can open the file without the password. Keep the original unprotected copy or store the password in a password manager before you close the page.",
      },
      {
        question: "Which encryption does this use?",
        answer:
          "AES-256 by default, which is revision 6 of the PDF standard security handler and the strongest the format defines. AES-128 (revision 4) is offered for documents that must open in readers older than roughly 2009. RC4 and 40-bit encryption are deliberately not offered: they are broken rather than merely dated.",
      },
      {
        question:
          "What is the difference between the password and the permissions password?",
        answer:
          "The first password is required to open the document at all. The permissions password, called the owner password, lifts the restrictions you set. If you do not set a separate one, the open password is used for both — which means anyone who can open the document can also remove the restrictions. Set a different permissions password when recipients should be able to read but not unlock.",
      },
      {
        question:
          "Do the printing and copying restrictions actually stop anyone?",
        answer:
          "They are enforced by the reader, not by the cryptography. Compliant software such as Adobe Acrobat honours them, but the page content is still decrypted once the document is open, so tools that ignore the permission flags can bypass them. Treat restrictions as a clear statement of intent, and the open password as the control that actually protects the file.",
      },
      {
        question: "Can I protect a PDF that already has a password?",
        answer:
          "Not directly. qpdf cannot add encryption to a file it cannot read, and silently replacing protection you may not know is there would be worse. Remove the existing password first with the PDF Password Remover, then protect the result here.",
      },
      {
        question: "Does the whole password get used?",
        answer:
          "AES-256 hashes the first 127 bytes of the password as UTF-8. AES-128 is far tighter: it uses exactly 32 bytes and encodes them as PDFDocEncoding, so characters outside Latin-1 are mangled. The tool warns you when a password exceeds the limit for the encryption you picked. Readers truncate identically, so the document still opens with the full password you typed.",
      },
      {
        question: "Does protecting the PDF change its contents?",
        answer:
          "Document content — text, images, and page structure — is preserved. qpdf rewrites the file with an encryption layer, so the internal file structure and size may change: streams are recompressed and objects can be renumbered. Keep your original until you have checked the protected copy opens as expected.",
      },
      {
        question: "Does this work offline?",
        answer:
          "Not reliably. The work happens on your device and never needs a server, but each run starts a fresh engine and the browser may check with the site before reusing its files, so keep a connection while you use the tool.",
      },
      {
        question: "Is there a file size limit?",
        answer:
          "Files up to 100 MB are accepted. The limit exists because the PDF is held in browser memory during encryption, and larger files would risk exhausting the tab.",
      },
    ],
  },
  "/tools/pdf/compress": {
    about:
      "Reduce the size of a PDF entirely inside your browser. Lossless mode repacks the document's internal objects into compressed object streams and recompresses every stream at the highest level, so nothing visible changes. Balanced and Strong go further and re-encode large images as JPEG, keeping each new image only when it actually comes out smaller. Compression runs through a WebAssembly build of qpdf, the long-standing open-source PDF toolkit, executing in a Web Worker on your own device. Most online PDF compressors upload your file to a server; this one never transmits it. The size before and after is shown, and if the result is no smaller the tool says so instead of handing you a rewritten copy of the same file.",
    howToUse: [
      "Drop your PDF onto the upload area, or choose a file from your device.",
      "Pick Lossless to keep every pixel, Balanced for a sensible default, or Strong for the smallest file.",
      "Select Compress PDF and wait while the file is rewritten.",
      "Check the before and after sizes, then download the compressed copy.",
    ],
    items: [
      {
        question: "Is my PDF uploaded to a server?",
        answer:
          "No. The file is read directly in your browser and compressed by a WebAssembly module running in a Web Worker on your device. Nothing is transmitted anywhere, and the worker is terminated as soon as the result is ready.",
      },
      {
        question: "What is the difference between the three levels?",
        answer:
          "Lossless only changes how the file is stored: objects are packed into compressed object streams and every stream is recompressed at the highest level. Balanced does the same and re-encodes large images as JPEG at quality 75, which is hard to tell apart from the original for photographs. Strong uses JPEG quality 50, which is smaller and shows artefacts on close inspection. Text, vector graphics and fonts are never degraded at any level.",
      },
      {
        question: "How much smaller will my PDF get?",
        answer:
          "It depends entirely on what is inside. Files written by older or simpler software, with streams stored raw or lightly compressed, can shrink noticeably even in Lossless mode. Documents with large uncompressed or PNG-style images can shrink much more under Balanced or Strong. A file that has already been optimised may not shrink at all, and the tool tells you when that happens rather than offering a copy that is no better.",
      },
      {
        question: "Why did my scanned PDF barely shrink?",
        answer:
          "Balanced and Strong re-encode each large image as JPEG at the same resolution, keeping the result only if it is smaller. A scan already saved at low JPEG quality has little left to give, and this tool does not lower image resolution. Substantially shrinking such a scan means resampling every page to a lower DPI, which needs a full rendering engine such as Ghostscript. That is a deliberate limit: it keeps the engine small and the processing entirely on your device.",
      },
      {
        question: "Is the text still selectable after compression?",
        answer:
          "Yes. Unlike compressors that turn every page into a picture, this one never rasterises pages. Text stays searchable and selectable, links keep working, and vector graphics stay sharp.",
      },
      {
        question: "Can I compress a password-protected PDF?",
        answer:
          "Not directly. Remove the password first with the PDF Password Remover, then compress the result here. Compressing an encrypted file in place would either silently keep or silently drop its restrictions, and neither should happen without you choosing it.",
      },
      {
        question: "Does compressing a signed PDF break the signature?",
        answer:
          "Yes. A digital signature covers the exact bytes of the file, and compression rewrites them, so the signature will no longer validate. Keep the signed original for anything where the signature matters.",
      },
      {
        question: "Does this work offline?",
        answer:
          "Not reliably. The work happens on your device and never needs a server, but each run starts a fresh engine and the browser may check with the site before reusing its files, so keep a connection while you use the tool.",
      },
      {
        question: "Is there a file size limit?",
        answer:
          "Files up to 100 MB are accepted. The limit exists because the PDF is held in browser memory during compression, and larger files would risk exhausting the tab.",
      },
    ],
  },
  "/tools/pdf/rotate": {
    about:
      "Rotate the pages of a PDF entirely inside your browser. Turn the whole document, or only the pages you name, by 90 degrees either way or by 180, and see the result on the page thumbnails before anything is written. Rotation is applied through a WebAssembly build of qpdf, the long-standing open-source PDF toolkit, running in a Web Worker on your own device. Nothing on the page is re-drawn: the rotation is recorded in the page itself, so text stays selectable, images keep their quality and links keep working. Page selections use the same range syntax as the PDF Splitter, so 1-3, 7 and r1 all work.",
    howToUse: [
      "Drop your PDF onto the upload area, or choose a file from your device.",
      "Pick the direction: 90° right, 180° or 90° left.",
      "Leave Pages on All pages, or choose Some pages and type a range such as 2, 5-7.",
      "Check the thumbnails, which turn to show the result.",
      "Select Rotate PDF, then download the rotated copy.",
    ],
    items: [
      {
        question: "Is my PDF uploaded to a server?",
        answer:
          "No. The file is read directly in your browser and rotated by a WebAssembly build of qpdf running in a Web Worker on your own device. Nothing is transmitted anywhere.",
      },
      {
        question: "Does rotating reduce quality?",
        answer:
          "No. A PDF records each page's orientation as a single number, and rotating changes only that number. Nothing is re-rendered or re-compressed, so text, images and vector graphics are exactly as they were.",
      },
      {
        question: "How do I rotate just one page?",
        answer:
          "Choose Some pages and type that page's number, such as 4. Ranges, lists and positions from the end all work: 2-5, 1,3,9 or r1 for the last page. The thumbnails show which pages will turn. A selection may list up to 100,000 pages more than the document has, counting repeats and exclusions, so the browser never stalls expanding it.",
      },
      {
        question: "Is the rotation added to the current orientation?",
        answer:
          "Yes. A page that is already turned 90 degrees and is rotated another 90 ends up at 180, which is what the thumbnails show. To undo a rotation, rotate the same pages the other way.",
      },
      {
        question: "Can I rotate a password-protected PDF?",
        answer:
          "Not directly. Remove the password first with the PDF Password Remover, then rotate the result here. That keeps removing protection an explicit choice rather than a side effect.",
      },
      {
        question: "Does this work offline?",
        answer:
          "Not reliably. The work happens on your device and never needs a server, but each run starts a fresh engine and the browser may check with the site before reusing its files, so keep a connection while you use the tool.",
      },
      {
        question: "Is there a file size limit?",
        answer:
          "Files up to 100 MB are accepted. The limit exists because the PDF is held in browser memory while it is rotated, and larger files would risk exhausting the tab.",
      },
    ],
  },
  "/tools/pdf/to-image": {
    about:
      "Convert the pages of a PDF into PNG or JPG images entirely inside your browser. Choose a resolution — 72 DPI for the web, 150 for screens, 300 for print — convert every page or just a range, and download each image or all of them in one ZIP. Pages are drawn by pdf.js, Mozilla's PDF renderer, on your own device, so a confidential document is never sent anywhere to be rasterised. Each image is padded with leading zeros in its name, so the files sort into page order in any file manager.",
    howToUse: [
      "Drop your PDF onto the upload area, or choose a file from your device.",
      "Pick PNG for documents and diagrams, or JPG for photographs.",
      "Choose a resolution: 72, 150 or 300 DPI.",
      "Leave Pages empty to convert everything, or type a range such as 1-3, 7.",
      "Select Convert to images, then download each image or all of them as a ZIP.",
    ],
    items: [
      {
        question: "Is my PDF uploaded to a server?",
        answer:
          "No. The file is read directly in your browser and drawn by pdf.js on your own device. Nothing is transmitted anywhere.",
      },
      {
        question: "Should I choose PNG or JPG?",
        answer:
          "PNG is lossless and keeps text and line art perfectly crisp, which suits documents, slides and diagrams. JPG produces far smaller files for pages that are mostly photographs, at the cost of slight softening around text.",
      },
      {
        question: "Which resolution should I pick?",
        answer:
          "72 DPI matches a page's size on screen and is fine for thumbnails or the web. 150 DPI is sharp on most displays. 300 DPI is print quality, and a letter-size page at 300 DPI comes out at 2550 by 3300 pixels. The resolution is written into each PNG and JPG, so print and layout software sizes the image correctly.",
      },
      {
        question: "Why was a page drawn below the resolution I chose?",
        answer:
          "Browsers limit how large a canvas can be, at roughly 16 megapixels in Safari. A very large page, such as a poster, at 300 DPI would cross that limit and render blank, so it is drawn at the largest size that works and the tool says which pages were affected.",
      },
      {
        question: "How many pages can I convert at once?",
        answer:
          "Up to 200 per run. Each image is kept in memory until you download it, and at high resolution a few hundred pages would strain the tab. For a longer document, convert it in ranges. A range itself may list up to 100,000 pages more than the document has, counting repeats and exclusions, so the browser never stalls expanding it.",
      },
      {
        question: "Can I convert a password-protected PDF?",
        answer:
          "No. Remove the password first with the PDF Password Remover. A document that restricts copying is refused as well, since turning its pages into images is exactly what that restriction forbids.",
      },
      {
        question: "Does this work offline?",
        answer:
          "Not reliably. The work happens on your device and never needs a server, but each run starts a fresh engine and the browser may check with the site before reusing its files, so keep a connection while you use the tool.",
      },
      {
        question: "Is there a file size limit?",
        answer:
          "Files up to 100 MB are accepted. The limit exists because the PDF is held in browser memory while its pages are drawn, and larger files would risk exhausting the tab.",
      },
    ],
  },
  "/tools/pdf/from-images": {
    about:
      "Combine images into a single PDF entirely inside your browser. Add photos, scans or screenshots, put them in order, choose a page size, and download one document with a page per image. Upright RGB and grayscale JPGs are embedded unchanged. Rotated and CMYK JPGs are decoded and saved again. PNG, WebP, GIF and BMP images are stored losslessly at their own size, unless they are larger than about 16 megapixels, when they are scaled down to what a browser can draw. Phone photos come out the right way up, because their orientation tag is honoured. Nothing is uploaded: the PDF is assembled on your own device.",
    howToUse: [
      "Drop your images onto the upload area, or choose them from your device.",
      "Use the arrows under each image to put the pages in order.",
      "Pick a page size: Fit image, A4 or Letter.",
      "Select Create PDF, then download the result.",
    ],
    items: [
      {
        question: "Are my images uploaded to a server?",
        answer:
          "No. Each image is read in your browser and the PDF is assembled on your device. Nothing is transmitted anywhere.",
      },
      {
        question: "Does converting reduce image quality?",
        answer:
          "Not for JPGs that are already upright: they are embedded exactly as they are. PNG, WebP, GIF and BMP images are stored losslessly, unless they exceed about 16 megapixels, in which case they are scaled down to fit what a browser can draw and the tool tells you. The other exception is a JPG with an orientation tag or in CMYK colour, which has to be decoded to be turned or converted, and is saved again as a high-quality JPG.",
      },
      {
        question: "What do the page sizes do?",
        answer:
          "Fit image makes each page exactly the size of its picture, treating 96 pixels as an inch. A4 and Letter use the standard paper size, turned to landscape for a landscape image, with a half-inch margin; the image is centred and scaled down to fit, but never enlarged beyond its natural size.",
      },
      {
        question: "What happens to transparent areas?",
        answer:
          "They become white. A PDF page has no transparent background to show through, and white matches how the page will look when printed.",
      },
      {
        question: "How many images can I combine?",
        answer:
          "Up to 200, with a combined size of up to 100 MB. Images that have to be decoded are limited to 50 megapixels each; between about 16 and 50 megapixels they are scaled down to fit what a browser can draw, and the tool tells you when that happens. Upright RGB and grayscale JPGs can be embedded unchanged without decoding.",
      },
      {
        question: "Does this work offline?",
        answer:
          "Yes. Once the page has loaded, building a PDF requires no network connection at all.",
      },
    ],
  },
  "/tools/pdf/metadata": {
    about:
      "See and remove the metadata stored in a PDF, entirely inside your browser. PDFs record a document-level title, author, subject and keywords, the software that created them and the dates they were made and changed, often twice — in the document information dictionary and again in an XMP packet that can also hold an editing history. This tool lists every field it finds, then writes a copy with both removed, using a WebAssembly build of qpdf on your own device. It is honest about its scope: the author name on a comment, filled-in form values, attachments and metadata inside embedded images are separate from document metadata and are left untouched.",
    howToUse: [
      "Drop your PDF onto the upload area, or choose a file from your device.",
      "Review the table of metadata the document carries.",
      "Select Remove metadata, then download the cleaned copy.",
    ],
    items: [
      {
        question: "Is my PDF uploaded to a server?",
        answer:
          "No. The file is read directly in your browser and cleaned by a WebAssembly build of qpdf running in a Web Worker on your own device. Nothing is transmitted anywhere.",
      },
      {
        question: "What metadata is removed?",
        answer:
          "Everything at the document level: the information dictionary (title, author, subject, keywords, creator, producer, creation and modification dates and any custom fields) and the XMP metadata packet attached to the document catalog.",
      },
      {
        question: "What is not removed?",
        answer:
          "Anything stored elsewhere in the file. The author name on a comment or annotation, values typed into form fields, attached files, metadata embedded inside individual images, and of course whatever the pages themselves say. Check those separately before sharing a sensitive document.",
      },
      {
        question: "Does removing metadata change how the document looks?",
        answer:
          "No. Pages, text, images, links and bookmarks are untouched. Only the descriptive fields are dropped, so a reader will show the file name instead of a title in its window.",
      },
      {
        question: "Why does the tool show metadata before removing it?",
        answer:
          "So you can see what a document has been carrying. A file can name its author and the software and computer account that produced it, and seeing that first is often the reason to remove it.",
      },
      {
        question: "Can I clean a password-protected PDF?",
        answer:
          "Not directly. Remove the password first with the PDF Password Remover, then clean the result here.",
      },
      {
        question: "Does this work offline?",
        answer:
          "Not reliably. The work happens on your device and never needs a server, but each run starts a fresh engine and the browser may check with the site before reusing its files, so keep a connection while you use the tool.",
      },
      {
        question: "Is there a file size limit?",
        answer:
          "Files up to 100 MB are accepted. The limit exists because the PDF is held in browser memory while it is cleaned, and larger files would risk exhausting the tab.",
      },
    ],
  },
  "/tools/pdf/split": {
    about:
      "Split a PDF entirely inside your browser. Pull a selection of pages into a single new document, or cut the whole file into fixed-size pieces and download them individually or as one archive. Splitting runs through a WebAssembly build of qpdf, the long-standing open-source PDF toolkit, executing in a Web Worker on your own device. Most online PDF splitters upload your file to a server, which means handing contracts, statements, medical records and other confidential documents to a third party purely to cut them up. This tool never transmits them. Page selections accept ranges, lists, exclusions and positions counted from the end, and the number of pages a selection produces is shown before anything runs.",
    howToUse: [
      "Drop your PDF onto the upload area or choose a file, then wait a moment while its pages are counted.",
      "Pick Extract pages to take a selection into one PDF, or Split into files to cut the document up.",
      "Type a range such as 1-5, 8, 11-13, or the number of pages you want in each file.",
      "Check the line describing what will be produced, then select Split PDF.",
      "Download each piece, or take them all as a single ZIP archive.",
    ],
    items: [
      {
        question: "Is my PDF uploaded to a server?",
        answer:
          "No. The file is read directly in your browser and split by a WebAssembly module running in a Web Worker on your device. Nothing is transmitted anywhere, and the worker is terminated as soon as the result is ready.",
      },
      {
        question: "What page ranges can I use?",
        answer:
          "A single page (5), a range (2-6), or a comma-separated list (1,3,5). Use z for the last page and rN to count back from it, so 4-z means page four to the end and r2 is the second from last. Prefix a range with x to exclude it from the range just before it, as in 1-z,x3 for every page except the third. An exclusion cannot come first, because it would have nothing to subtract from. A selection may list up to 100,000 pages more than the document has, counting repeats and exclusions, so the browser never stalls expanding it.",
      },
      {
        question: "Can I reorder pages while extracting?",
        answer:
          "Yes. The order you give is the order you get, so 3-1 reverses those three pages and 5,1,3 produces exactly that sequence. A page asked for twice appears twice.",
      },
      {
        question: "How do I delete pages from a PDF?",
        answer:
          "Extract everything except the pages you want gone. To drop pages 4 and 7 from a document, use 1-z,x4,x7 — the result is the same file without them. The original is never modified.",
      },
      {
        question: "Can I split a password-protected PDF?",
        answer:
          "Not directly, and deliberately so. qpdf cannot read an encrypted file without the password, and a document that opens with an empty user password would otherwise split silently into pieces with its restrictions quietly removed. Remove the password first with the PDF Password Remover, which makes that an explicit choice.",
      },
      {
        question: "How many files can one split produce?",
        answer:
          "Up to 200. The limit is about the browser rather than the engine: every piece is held in memory with its own download link, and a list of several hundred is neither usable nor kind to the tab. If you hit it, use more pages per file.",
      },
      {
        question: "Do bookmarks and metadata survive the split?",
        answer:
          "Page content does; bookmarks and document-level metadata generally do not. They describe the document as a whole, and there is no correct way to divide them among its pieces. Links that point inside the document may also break when their target lands in a different file.",
      },
      {
        question: "Does splitting change the pages themselves?",
        answer:
          "Text, images and page structure are preserved. qpdf writes each piece as a new document, so the internal file structure and size may change: streams are recompressed and objects are renumbered. Keep your original until you have checked the pieces.",
      },
      {
        question: "Does this work offline?",
        answer:
          "Not reliably. The work happens on your device and never needs a server, but each run starts a fresh engine and the browser may check with the site before reusing its files, so keep a connection while you use the tool.",
      },
      {
        question: "Is there a file size limit?",
        answer:
          "Files up to 100 MB are accepted. The limit exists because the PDF is held in browser memory while it is split, and larger files would risk exhausting the tab.",
      },
    ],
  },
  "/tools/pdf/merge": {
    about:
      "Combine several PDF files into a single document entirely inside your browser. Add the files, drag them into the order you want, and the tool concatenates their pages into one PDF you can download. Merging runs through a WebAssembly build of qpdf, the long-standing open-source PDF toolkit, executing in a Web Worker on your own device. Most online PDF mergers upload every file to a server, which means handing contracts, statements, scans and other confidential documents to a third party purely to staple them together. This tool never transmits them. Page content, annotations and form fields are copied across, and the merged document inherits the bookmarks and metadata of the first file in the list. The result is always unencrypted, so a document that restricts printing cannot pass that restriction on to the pages it is merged with.",
    howToUse: [
      "Drop your PDFs onto the upload area, or choose files from your device.",
      "Add as many files as you need — they queue up rather than replacing each other.",
      "Use the up and down arrows to put the documents in the order you want them.",
      "Remove any file you added by mistake with the cross beside it.",
      "Select Merge PDFs, then download the combined document.",
    ],
    items: [
      {
        question: "Are my PDFs uploaded to a server?",
        answer:
          "No. Every file is read directly in your browser and combined by a WebAssembly module running in a Web Worker on your device. Nothing is transmitted anywhere, and the worker is terminated as soon as the merged file is ready.",
      },
      {
        question: "In what order are the pages combined?",
        answer:
          "Top to bottom, exactly as the list shows. Each document contributes all of its pages, in its own page order, before the next document begins. Use the up and down arrows to rearrange the list before merging.",
      },
      {
        question: "Can I merge a password-protected PDF?",
        answer:
          "If it needs a password to open, no — the merge stops and names the file responsible. Remove the protection first with the PDF Password Remover, which also runs entirely in your browser, then add the unlocked file to the list. A PDF that opens without a prompt but restricts printing or editing does merge, and the tool tells you that the restriction was removed: the merged file is always unencrypted, so one restricted document cannot impose its limits on everything merged with it.",
      },
      {
        question: "How many files can I merge at once?",
        answer:
          "Up to 50 files per merge, each up to 100 MB, with a combined total of 200 MB. The limits exist because every input and the output are held in browser memory at the same time, and larger jobs would risk exhausting the tab.",
      },
      {
        question: "Are bookmarks and metadata preserved?",
        answer:
          "Partly. Page content, annotations and form fields are carried over from every file. Bookmarks (document outlines) and document-level metadata come from the first file in the list only — the bookmarks of later files are dropped, which is a known limitation of qpdf's page-assembly mode. If bookmarks matter, put the document whose outline you want to keep first.",
      },
      {
        question: "Can I merge the same PDF twice?",
        answer:
          "Yes. Adding a file again queues it as a separate entry, so you can repeat a cover sheet or a terms page wherever you need it in the sequence.",
      },
      {
        question: "Does merging reduce the quality of the pages?",
        answer:
          "No. Pages are copied, not re-rendered, so text stays selectable and images keep their original resolution. The file size may differ slightly from the sum of the inputs because streams are rewritten and shared resources are consolidated.",
      },
    ],
  },
  "/tools/pdf/organize": {
    about:
      "Rearrange the pages of a PDF without uploading it. Every page is shown as a thumbnail you can move earlier or later, turn left or right, duplicate or delete, and the result is saved as a new PDF. Pages are copied rather than redrawn, so text stays selectable, images keep their resolution, and links and form fields come through intact. The document is rewritten by a WebAssembly build of qpdf running in your browser, so it never leaves your device.",
    howToUse: [
      "Drop a PDF onto the page or choose a file.",
      "Use the buttons under each thumbnail to move, rotate, duplicate or delete that page; click a thumbnail to open the page.",
      "Click Reset to go back to the original order if you change your mind.",
      "Click Save PDF, then Download the organized file.",
    ],
    items: [
      {
        question: "Is there a page limit?",
        answer:
          "Yes: up to 200 pages, and files up to 100 MB. Every page has to be shown and movable, which stops being practical beyond that. For a longer document, use the PDF Splitter to extract the part you need first, then organize it here.",
      },
      {
        question: "Does rotating a page here redraw it?",
        answer:
          "No. The rotation is added to the page's existing orientation, exactly as the thumbnail shows it, and the page content itself is untouched.",
      },
      {
        question: "What happens to bookmarks and links?",
        answer:
          "The document's own bookmarks and metadata are kept. A bookmark or link that pointed at a page you deleted no longer leads anywhere, and links never point at a duplicate, only at the original page.",
      },
      {
        question: "What happens to form fields?",
        answer:
          "They move with their pages. Fields on a page you delete are removed, and a duplicated page gets its own copy of each field, renamed (name becomes name+1) so the copies can be filled separately.",
      },
      {
        question: "Can I organize a password-protected PDF?",
        answer:
          "Not directly. Remove the password first with the PDF Password Remover, then organize the result. Encrypted files are refused rather than having their protection silently dropped.",
      },
      {
        question: "Is my PDF uploaded to a server?",
        answer:
          "No. The file is read and rewritten entirely in your browser. Nothing is sent to a server.",
      },
      {
        question: "Does this work offline?",
        answer:
          "Not reliably. The work happens on your device and never needs a server, but each run starts a fresh engine and the browser may check with the site before reusing its files, so keep a connection while you use the tool.",
      },
    ],
  },
  "/tools/pdf/to-text": {
    about:
      "Extract the text from a PDF so you can copy it, search it or save it as a .txt file. The tool reads the text layer the PDF already contains with pdf.js, page by page, and can mark where each page starts. It does not perform OCR: a scanned PDF is a set of images with no text layer, and the tool tells you so instead of returning an empty file. Everything runs in your browser, so confidential documents never leave your device.",
    howToUse: [
      "Drop a PDF onto the page or choose a file.",
      "Click Extract text.",
      "Turn Page markers on or off to include or drop the --- Page N --- lines.",
      "Copy the text or Download it as a .txt file.",
    ],
    items: [
      {
        question: "Does it support OCR or scanned PDFs?",
        answer:
          "No, OCR is not supported. The tool reads the text a PDF already contains, which works for PDFs made by software such as Word, Google Docs, invoicing and banking systems. A scanned PDF is a set of page images with no text in it; for one of those the tool tells you no text was found instead of giving you an empty file. A quick check: if you can select a word in your PDF viewer, this tool can extract it.",
      },
      {
        question: "Why is the extracted text empty?",
        answer:
          "The PDF has no text layer, which almost always means its pages are scanned images. Getting text out of images needs OCR (optical character recognition), which this tool does not do.",
      },
      {
        question: "Why are columns or table cells mixed together?",
        answer:
          "Text comes out in the order it was written into the page, which is usually reading order but not always. Multi-column layouts and tables are the common exceptions.",
      },
      {
        question: "Does it keep formatting?",
        answer:
          "No. The output is plain text: line breaks are kept where the PDF marks the end of a line, but fonts, bold, colours, images and layout are not.",
      },
      {
        question: "Can it read password-protected PDFs?",
        answer:
          "Remove the password first with the PDF Password Remover. The tool checks every file with qpdf before reading it and refuses encrypted ones.",
      },
      {
        question: "Is my PDF uploaded to a server?",
        answer:
          "No. pdf.js reads the file inside your browser, and nothing is sent to a server.",
      },
      {
        question: "Does this work offline?",
        answer:
          "Not reliably. The work happens on your device and never needs a server, but each run starts a fresh engine and the browser may check with the site before reusing its files, so keep a connection while you use the tool.",
      },
    ],
  },
  "/tools/pdf/flatten": {
    about:
      "Flatten a PDF to turn form fields and drawable annotations into page content. Flattened fields can no longer be filled in. Some comments remain editable and some links can stop working. Missing appearances may cause the whole form to be redrawn in a plain font. Check the result before sharing it and keep your original. Processing takes place in your browser with a WebAssembly build of qpdf.",
    howToUse: [
      "Drop a PDF onto the page or choose a file.",
      "Click Flatten PDF.",
      "Read the summary of how many form fields were flattened.",
      "Download the flattened file.",
    ],
    items: [
      {
        question: "What does flattening a PDF do?",
        answer:
          "It draws the saved appearances of form fields and annotations into the page. The tool checks for remaining form widgets and reports visible comments or markup left editable. Flattening does not prevent someone with a PDF editor from changing the page.",
      },
      {
        question: "Will my filled-in values be kept?",
        answer:
          "Check the result before sharing. If a field needs an appearance or the form requests redrawing, qpdf can redraw all text and choice fields. That can change fonts and spacing. Width checks are estimates, especially for custom fonts. A field that would fit may be refused. The tool stops when it detects a risk of exposing a password, clipping text, substituting an internal choice value, losing multiple selections or replacing unsupported characters. It cannot detect every display problem.",
      },
      {
        question: "Why did flattening refuse my form?",
        answer:
          "Because flattening could change what the PDF shows. A ticked box or a chosen list item might have been lost, a field might have had to be redrawn in a way that shows a password, cuts off text or replaces a label with an internal code, an annotation hidden from screen view might have appeared on screen, or a field would have stayed editable. The message names what it found. Open the PDF in a PDF editor and save it, so every field gets an appearance of its own, then flatten it here again.",
      },
      {
        question: "Are comments and highlights flattened too?",
        answer:
          "Comments, highlights and stamps with drawable appearances usually become page content. A comment without one can remain editable, and the summary reports visible annotations left behind. Links without appearances usually keep working. Flattening a link with an appearance can remove its action.",
      },
      {
        question: "Can flattening be undone?",
        answer:
          "No. Keep the original if you might need to edit the form again.",
      },
      {
        question: "Does flattening protect sensitive information?",
        answer:
          "No. Flattening stops casual editing; it does not hide anything. To remove content, redact it properly; to restrict access, add a password with the PDF Password Protector.",
      },
      {
        question: "Is my PDF uploaded to a server?",
        answer: "No. The file is processed entirely in your browser.",
      },
      {
        question: "Does this work offline?",
        answer:
          "Not reliably. The work happens on your device and never needs a server, but each run starts a fresh engine and the browser may check with the site before reusing its files, so keep a connection while you use the tool.",
      },
    ],
  },
  "/tools/pdf/compare": {
    about:
      "Compare two versions of a PDF and see what changed in their text, line by line. The tool extracts the text of both documents with pdf.js and shows lines added and removed, ignoring where the page breaks fall so text that merely moved to the next page is not reported as a change. It compares text only: changes to images, fonts, colours or layout are not detected, and scanned pages have no text to compare. Both files are read in your browser and never uploaded.",
    howToUse: [
      "Add the original PDF and the changed PDF.",
      "Choose whether to ignore whitespace and case.",
      "Click Compare.",
      "Read the added and removed lines, or Copy the whole diff.",
    ],
    items: [
      {
        question: "What kind of changes does it find?",
        answer:
          "Changes to the text: words, lines and paragraphs added, removed or edited. It does not detect changes to images, formatting, fonts or layout.",
      },
      {
        question: "Why does a whole paragraph show as changed?",
        answer:
          "The comparison works line by line, so a one-word edit marks its line as removed and added. If the text was reflowed, more lines may differ than words did.",
      },
      {
        question: "Is there a size limit?",
        answer:
          "Yes. Files can be up to 100 MB, and each document up to 5,000 lines of text; when both are long, the two line counts multiplied must stay under 10 million, which is about 3,100 lines each. Larger documents are refused with a clear message rather than freezing the tab.",
      },
      {
        question: "Can it compare scanned PDFs?",
        answer:
          "No, OCR is not supported. Scanned pages are images with no text in them, so there is nothing to compare; the tool warns when either PDF has no text. PDFs made by software, where you can select the text, compare fine.",
      },
      {
        question: "Are my PDFs uploaded to a server?",
        answer:
          "No. Both files are read inside your browser, and nothing is sent to a server.",
      },
      {
        question: "Does this work offline?",
        answer:
          "Not reliably. The work happens on your device and never needs a server, but each run starts a fresh engine and the browser may check with the site before reusing its files, so keep a connection while you use the tool.",
      },
    ],
  },
  "/tools/data/sql": {
    about:
      "Format SQL queries into clean, readable, consistently indented code. Choose your database's dialect — standard SQL, PostgreSQL, MySQL, MariaDB, SQLite, SQL Server (T-SQL), Oracle PL/SQL, BigQuery, Snowflake or Redshift — so its quoting, operators and keywords are understood, and choose keyword case and indentation. Formatting only changes whitespace and, if you ask, keyword case: identifiers, string literals and comments are kept exactly as written. It runs locally with the open-source sql-formatter library, so your queries never leave the browser.",
    howToUse: [
      "Paste or type SQL into the input.",
      "Pick the dialect that matches your database.",
      "Choose keyword case and indentation in the options.",
      "Copy the formatted SQL, or use it as the new input.",
    ],
    items: [
      {
        question: "Does the formatter validate my SQL?",
        answer:
          "Only as far as it needs to lay the query out. It reports syntax it cannot parse, with a line and column, but it does not check table or column names or run the query.",
      },
      {
        question: "Why does it fail on my query?",
        answer:
          "Usually the dialect does not match: square-bracket identifiers are T-SQL, backticks are MySQL, and $$-quoted bodies are PostgreSQL. Pick the right dialect and try again.",
      },
      {
        question: "Will it change my query's behaviour?",
        answer:
          "No. Only whitespace and, if you choose, keyword case change. Identifiers, strings and comments are left exactly as written.",
      },
      {
        question: "Is there a size limit?",
        answer:
          "Yes, 256 KB, since the query is fully parsed. That is far beyond a typical query or migration.",
      },
      {
        question: "Is my SQL sent anywhere?",
        answer: "No. Formatting runs entirely in your browser.",
      },
    ],
  },
  "/tools/text/lines": {
    about:
      "Clean up lists and logs line by line: sort lines alphabetically, in reverse, naturally (so item2 comes before item10) or by length; remove duplicate lines, keeping the first occurrence; remove empty lines; trim whitespace; and reverse the order. Options combine and apply in a fixed order — trim, remove empty, remove duplicates, sort, reverse — and the output updates as you type. Everything runs locally in your browser.",
    howToUse: [
      "Paste or type your lines into the input.",
      "Choose a sort order. Duplicate lines are removed by default.",
      "Use the options to keep duplicates, remove empty lines, trim whitespace, ignore case or reverse.",
      "Copy the result, or use it as the new input.",
    ],
    items: [
      {
        question: "Which duplicate is kept?",
        answer:
          "The first occurrence. Later copies are removed, and the note under the result says how many.",
      },
      {
        question: "Does it treat 'Apple' and 'apple' as duplicates?",
        answer:
          "Only with Ignore case on. That option also makes sorting ignore case.",
      },
      {
        question: "What is natural sort?",
        answer:
          "It orders numbers inside text by their value, so file2 comes before file10. Plain A → Z sorting compares character by character and puts file10 first.",
      },
      {
        question: "Are lines with only spaces treated as empty?",
        answer:
          "Yes. Remove empty lines drops lines that are blank or contain only whitespace.",
      },
      {
        question: "Is my text sent anywhere?",
        answer: "No. All processing happens in your browser.",
      },
    ],
  },
  "/tools/text/count": {
    about:
      "Count words, characters, sentences, paragraphs and lines as you type, and see estimated reading and speaking time. Characters are counted the way you see them, so an emoji or an accented letter counts as one, and the UTF-16 length that JavaScript and many form limits use is shown separately, along with the UTF-8 size in bytes. Words and sentences follow Unicode's segmentation rules, which also work for languages written without spaces, such as Chinese and Japanese. Everything runs locally in your browser.",
    howToUse: [
      "Paste or type text into the box.",
      "Read the counts as you type.",
      "Copy all the counts at once with Copy.",
    ],
    items: [
      {
        question: "How is reading time calculated?",
        answer:
          "At 238 words a minute, the average silent reading speed for adults; speaking time uses 140 words a minute, a typical presentation pace.",
      },
      {
        question: "Why do Characters and UTF-16 units differ?",
        answer:
          "Characters counts what you see. UTF-16 units is what JavaScript's .length and many character limits count, and an emoji or some accented letters take two or more units.",
      },
      {
        question: "How are words counted in Chinese or Japanese?",
        answer:
          "With the browser's Unicode word segmentation, which finds word boundaries even without spaces. Counts can differ slightly from other tools that use different dictionaries.",
      },
      {
        question: "What counts as a paragraph?",
        answer:
          "A block of text separated from the next by at least one blank line.",
      },
      {
        question: "Is my text stored or sent anywhere?",
        answer:
          "No. Counting happens in your browser, and nothing is saved or transmitted.",
      },
    ],
  },
  "/tools/pdf/page-numbers": {
    about:
      "Add page numbers to a PDF, or a running header or footer, without uploading it. Choose where the number goes (any corner or the centre, at the top or bottom), a format such as Page 1 of 9, the number to start from, and whether to leave the cover page unnumbered. A custom text such as Confidential · Page {n} turns it into a footer, and leaving out {n} gives a plain header or footer. Numbers are placed relative to the page as you see it, so rotated and landscape pages come out right. The stamp is added by a WebAssembly build of qpdf in your browser as new content on top of each page; the page's own content is kept as it was.",
    howToUse: [
      "Drop a PDF onto the page or choose a file.",
      "Choose the position and format; pick Custom… to type your own text with {n} and {total}.",
      "In the options, set the number to start at, the text size, and whether to skip the first page.",
      "Click Add page numbers, then Download the numbered PDF.",
    ],
    items: [
      {
        question: "How large a PDF can I stamp?",
        answer:
          "The limits are 100 MB and 10,000 pages. Stamping also stops above 32 MiB of page and object descriptions, 200,000 objects or 250,000 content references. Split complex files into smaller documents first.",
      },
      {
        question: "Can I add a header or footer instead of numbers?",
        answer:
          "Yes. Choose Custom… and type the text. Include {n} for the page number and {total} for the last number, or leave them out for the same text on every page, such as a company name or Confidential.",
      },
      {
        question: "Can I start numbering on the second page?",
        answer:
          "Yes. Turn on Skip first page and numbering starts on page 2, beginning at the Start at number, which is useful for a cover page. A one-page PDF cannot skip its only page.",
      },
      {
        question: "Which characters can I use?",
        answer:
          "Western European (Latin) letters, digits and common punctuation, which the standard Helvetica font covers, up to 120 characters. Other scripts, such as Cyrillic, Greek or Chinese, are refused with a message rather than printed as blank boxes.",
      },
      {
        question: "Will the numbers cover my text?",
        answer:
          "They sit about 10 mm from the edge of the visible page, where most documents have a margin, but they are drawn on top of the page. Check pages with content near the edge. If the text is too wide for a page at the size you chose, the tool names the page and stamps nothing, rather than letting the text run off the edge.",
      },
      {
        question: "Can I number a password-protected PDF?",
        answer:
          "Not directly. Remove the password first with the PDF Password Remover, then number the result.",
      },
      {
        question: "Is my PDF uploaded to a server?",
        answer: "No. The file is read and stamped entirely in your browser.",
      },
      {
        question: "Does this work offline?",
        answer:
          "Not reliably. The work happens on your device and never needs a server, but each run starts a fresh engine and the browser may check with the site before reusing its files, so keep a connection while you use the tool.",
      },
    ],
  },
  "/tools/pdf/watermark": {
    about:
      "Stamp a text watermark such as CONFIDENTIAL, DRAFT or COPY across every page of a PDF. Choose a diagonal or level angle, a size, colour and opacity; the watermark is centred on each page as you see it, rotated and landscape pages included. It is drawn over the content in bold Helvetica with the opacity you pick, and sized so the whole text stays on the page. At low opacity the page underneath stays readable; at high opacity, or in black at a large size, it can hide what is under it, so check the result. Everything happens in your browser with a WebAssembly build of qpdf, so the document is never uploaded.",
    howToUse: [
      "Drop a PDF onto the page or choose a file.",
      "Type the watermark text.",
      "Choose Diagonal or Level, then the size, colour and opacity in the options.",
      "Click Add watermark, then Download the watermarked PDF.",
    ],
    items: [
      {
        question: "How large a PDF can I stamp?",
        answer:
          "The limits are 100 MB and 10,000 pages. Stamping also stops above 32 MiB of page and object descriptions, 200,000 objects or 250,000 content references. Split complex files into smaller documents first.",
      },
      {
        question: "Does a watermark protect my PDF?",
        answer:
          "No. It is a visible mark that discourages copying and shows a document's status, but it can be removed with PDF editing software and the text underneath stays selectable. To control who can open the file, add a password with the PDF Password Protector.",
      },
      {
        question: "Can I use an image or logo as the watermark?",
        answer: "Not yet. This tool stamps text only.",
      },
      {
        question: "Which characters can I use?",
        answer:
          "Western European (Latin) letters, digits and common punctuation, up to 120 characters. Other scripts are refused with a message rather than printed as blank boxes.",
      },
      {
        question: "Will the watermark hide my content?",
        answer:
          "It can. It is drawn on top of the page, so at 75% or 100% opacity, especially in black or at a large size, it covers the text under it. Use a low opacity such as 15% or 30% to keep the page readable, and check the result before sharing it.",
      },
      {
        question: "Is the watermark on every page?",
        answer:
          "Yes, centred on each page at the angle you choose. A diagonal watermark follows each page's own corner-to-corner line, so it fits portrait and landscape pages alike.",
      },
      {
        question: "Can I watermark a password-protected PDF?",
        answer:
          "Not directly. Remove the password first with the PDF Password Remover, then watermark the result.",
      },
      {
        question: "Is my PDF uploaded to a server?",
        answer: "No. The file is read and stamped entirely in your browser.",
      },
      {
        question: "Does this work offline?",
        answer:
          "Not reliably. The work happens on your device and never needs a server, but each run starts a fresh engine and the browser may check with the site before reusing its files, so keep a connection while you use the tool.",
      },
    ],
  },
  "/tools/encode/totp": {
    about:
      "Generate time-based one-time passwords (TOTP), the 6-digit codes authenticator apps such as Google Authenticator, Microsoft Authenticator and Authy show for two-factor authentication. Paste the Base32 secret key from a 2FA setup screen, or the otpauth:// link inside its QR code, and the current code and the next one appear with a countdown. SHA-1, SHA-256 and SHA-512, 6 or 8 digits, and 30- or 60-second periods are supported, following RFC 6238. It is useful for testing a 2FA implementation, checking a secret before saving it, or recovering a code while setting up a new device. Codes are computed with Web Crypto in your browser, and the secret is never sent or stored.",
    howToUse: [
      "Paste the secret key or the otpauth:// link.",
      "Check the algorithm, digits and period; a link sets them for you.",
      "Read the current code and the seconds until it changes.",
      "Click Copy to copy the code.",
    ],
    items: [
      {
        question: "Why does my code not match my authenticator app?",
        answer:
          "TOTP codes depend on the time, so the most common cause is a device clock that is off by more than a few seconds; turn on automatic time. Also check the algorithm, digits and period match the account's settings; an otpauth:// link sets them correctly.",
      },
      {
        question: "Is it safe to paste my 2FA secret here?",
        answer:
          "The secret stays in this browser tab: it is not saved, logged or sent anywhere, and the page works without a server. Leaving the page clears the field and its codes, including when the browser keeps the page for the Back button, and the decoded key bytes are zeroed when replaced. But anyone with the secret can generate your codes, so treat it like a password and do not paste a real secret on a shared or untrusted computer.",
      },
      {
        question: "What is an otpauth:// link?",
        answer:
          "It is the text inside a 2FA QR code. It carries the secret together with the issuer, account name, algorithm, digits and period. Paste it here and the tool reads all of them.",
      },
      {
        question: "Does it support HOTP (counter-based) codes?",
        answer:
          "No. Only time-based codes, which nearly every service uses. Counter-based links, repeated settings and ambiguous links with multiple secrets are refused.",
      },
      {
        question: "Which standards does it follow?",
        answer:
          "RFC 6238 (TOTP) on top of RFC 4226 (HOTP), checked against the test vectors published in both RFCs for SHA-1, SHA-256 and SHA-512.",
      },
      {
        question: "Why is my secret key refused?",
        answer:
          "A secret key is Base32: the letters A to Z and the digits 2 to 7, with spaces, hyphens, padding and lowercase allowed. Any other character is refused, and so is a key with a length no Base32 encoder produces, which usually means a character was missed when copying it. If the last character carries bits past the key's final byte, they are ignored, as authenticator apps do, and the tool says so. Input over 2,048 characters is not read.",
      },
    ],
  },
  "/tools/pqc/ml-kem-keygen": {
    about:
      "Generate an ML-KEM-512, ML-KEM-768 or ML-KEM-1024 key pair in your browser. ML-KEM, the Module-Lattice-Based Key-Encapsulation Mechanism, is the post-quantum algorithm NIST standardised in FIPS 203 (August 2024) from CRYSTALS-Kyber, for agreeing a shared secret, designed to resist attacks by quantum computers as well as classical ones. ML-KEM-768 is the default, and the set the X25519MLKEM768 hybrid key exchange in TLS uses. The tool creates the public (encapsulation) key and the private (decapsulation) key as raw FIPS 203 bytes in hex or Base64, checks both, and shows how long generation took. It is for testing, interoperability work and learning. Keys come from the open-source @noble/post-quantum library, seeded by crypto.getRandomValues, and never leave the tab.",
    howToUse: [
      "Choose ML-KEM-512, 768 or 1024, and Hex or Base64 for the keys.",
      "Click Generate to create a key pair; click it again for a new one.",
      "Click Copy to copy the public key.",
      "Click Reveal to see the private key, or Download to save it as a file.",
      "Click Clear both to discard the keys when you are done.",
    ],
    items: [
      {
        question: "What is ML-KEM used for?",
        answer:
          "A key-encapsulation mechanism lets two parties agree on a shared secret. Anyone with the public key can encapsulate a fresh 32-byte secret into a ciphertext (1,088 bytes for ML-KEM-768), and only the holder of the private key can decapsulate it; the secret then keys symmetric encryption such as AES-GCM. Browsers and servers already pair ML-KEM-768 with X25519 in TLS 1.3 to protect traffic recorded today from decryption by a future quantum computer. This tool generates keys; the ML-KEM Encapsulate & Decapsulate tool uses them.",
      },
      {
        question: "Is ML-KEM the same as Kyber?",
        answer:
          "ML-KEM is the standardised form of CRYSTALS-Kyber, but not identical to it. FIPS 203 changed key generation and how the shared secret is derived, so keys and ciphertexts from Kyber round 3 code do not interoperate with ML-KEM. Use ML-KEM for anything new.",
      },
      {
        question: "Which parameter set should I choose?",
        answer:
          "ML-KEM-768 unless something tells you otherwise: it is NIST security category 3 and the set the X25519MLKEM768 hybrid key exchange in TLS uses. ML-KEM-512 (category 1) is smaller and faster; ML-KEM-1024 (category 5) is for policies that require the highest level, such as CNSA 2.0. Sizes in bytes, public key / private key / ciphertext: ML-KEM-512 800 / 1,632 / 768; ML-KEM-768 1,184 / 2,400 / 1,088; ML-KEM-1024 1,568 / 3,168 / 1,568. The shared secret is always 32 bytes. Both parties must use the same parameter set.",
      },
      {
        question: "What is in the private key?",
        answer:
          "It is the FIPS 203 expanded decapsulation key: the encoded secret vector (1,152 bytes for ML-KEM-768), a copy of the public key, the 32-byte SHA3-256 hash of that public key, and a 32-byte secret value z used when a ciphertext is rejected. The public key can therefore always be recovered from the private key. Some formats store only the 64-byte seed the pair was derived from instead; this tool does not show that seed and zeroes it once the keys exist.",
      },
      {
        question: "Which formats can I export?",
        answer:
          "Raw FIPS 203 key bytes, as lowercase hex or as standard Base64 with padding (RFC 4648). They are not wrapped in PEM, SPKI, PKCS#8 or JWK. Copy puts the public key on the clipboard; Download saves the private key as a text file in the encoding you chose.",
      },
      {
        question: "How are the keys checked?",
        answer:
          "Before a key pair is shown, both keys must have exactly the size their parameter set defines; every coefficient of the public key must be below the modulus 3,329 (the FIPS 203 modulus check); the hash stored in the private key must match the public key inside it (the FIPS 203 hash check); and that embedded public key must equal the one shown. The key generation is tested against all 75 key-generation vectors (25 per parameter set) from NIST's ACVP server.",
      },
      {
        question: "Can I use these keys in production?",
        answer:
          "Treat them as test keys. @noble/post-quantum is MIT-licensed and passes NIST's test vectors, but its authors report only a self-audit (of version 0.6.1), not an independent audit, and as pure JavaScript it makes no constant-time guarantee. It is not a FIPS 140-3 validated module. A web page also cannot protect a key from browser extensions, malware or anyone who can see your screen. Generate production keys inside the system that will use them, with a vetted implementation or a hardware security module.",
      },
      {
        question: "Are the keys sent or stored anywhere?",
        answer:
          "No. Keys are generated in this tab and are never sent, logged or saved, and generating them makes no network request. The private key is not put on the page until you click Reveal, and it has no Copy button, so it does not land in clipboard history by accident. Analytics, where enabled, record page visits and which tool was used, never key material. Clear both, a new Generate or leaving the page zeroes the private key bytes the tool holds and drops the keys, including when the browser keeps the page for the Back button. Text copies of a revealed key (the field, strings JavaScript makes, a downloaded file) cannot be wiped by a web page, so close the tab when you are done.",
      },
      {
        question: "Why does the generation time vary?",
        answer:
          "The time covers key generation alone, measured with performance.now(). Browsers coarsen that timer to blunt timing attacks, and early runs include the JavaScript engine warming up, so later runs are usually faster and very short times show as multiples of the browser's timer step.",
      },
    ],
  },
  "/tools/pqc/ml-kem-encapsulation": {
    about:
      "Run both halves of an ML-KEM key exchange in your browser. Encapsulate takes a recipient's ML-KEM-512, ML-KEM-768 or ML-KEM-1024 public key and produces a ciphertext to send and a 32-byte shared secret to keep; Decapsulate takes the matching private key and that ciphertext and recovers the same secret. ML-KEM is the post-quantum key-encapsulation mechanism NIST standardised in FIPS 203. Keys and ciphertexts are accepted as hex or Base64, every key is checked as FIPS 203 requires before it is used, and each run shows how long it took. It is for testing an implementation, checking interoperability and learning how KEMs work. Everything runs locally with the open-source @noble/post-quantum library.",
    howToUse: [
      "Choose Encapsulate or Decapsulate and the ML-KEM parameter set.",
      "Paste the public key, or the private key and ciphertext; Load sample key pair fills both keys with a new test pair, its private key hidden until Reveal.",
      "Click Encapsulate or Decapsulate.",
      "Click Reveal to see the shared secret; after Encapsulate, Copy the ciphertext to send.",
    ],
    items: [
      {
        question: "What do encapsulation and decapsulation do?",
        answer:
          "Encapsulation picks a fresh random secret, derives a 32-byte shared secret from it and the public key, and wraps it in a ciphertext only the private key can open. Decapsulation opens the ciphertext with the private key and derives the same 32-byte secret. The two sides then use that secret as a symmetric key, for example for AES-GCM. Encapsulating twice to the same key gives a different ciphertext and secret each time.",
      },
      {
        question:
          "Does a successful decapsulation mean the ciphertext is genuine?",
        answer:
          "No. ML-KEM uses implicit rejection: a ciphertext of the right length that was altered, or made for a different key, still decapsulates without any error, to a pseudorandom secret unrelated to the sender's. That is deliberate, so an attacker learns nothing from failures. The tool therefore never says a ciphertext is valid. When testing, compare the two secrets on your own screen. In a real protocol, never send a secret to compare it: rely on a key-confirmation step or on authenticated encryption (such as AES-GCM) failing when the secrets differ.",
      },
      {
        question: "Which checks are made on the inputs?",
        answer:
          "Each field says as you type what it holds. A public key must have its parameter set's exact length and pass the FIPS 203 modulus check (every coefficient below 3,329). A private key must have the exact length and pass the FIPS 203 hash check (its stored hash matches the public key inside it); the field then shows the start and end of that public key. A ciphertext must have the exact length. If a value is the size of another parameter set, the tool says which one to choose. Encapsulation, decapsulation and both key checks are tested against every NIST ACVP vector for them, 165 cases across the three parameter sets, including the modified-ciphertext cases.",
      },
      {
        question: "Hex or Base64?",
        answer:
          "Either, for any input: the tool recognises which one you pasted from the length the value must have, and ignores spaces and line breaks. A complete value cannot be read the wrong way, but hex that is too short can also be valid Base64; when that happens the field says it was read as Base64. Base64 must be standard and canonical, with = padding. Each field takes up to 16 KB of text, far more than any ML-KEM value. Output Encoding chooses how the ciphertext and shared secret are shown and copied. Values are raw FIPS 203 bytes, not PEM, SPKI or PKCS#8.",
      },
      {
        question: "How large are the ciphertext and shared secret?",
        answer:
          "The ciphertext is 768 bytes for ML-KEM-512, 1,088 bytes for ML-KEM-768 and 1,568 bytes for ML-KEM-1024. The shared secret is always 32 bytes.",
      },
      {
        question: "Are my keys and secrets safe here?",
        answer:
          "They stay in this tab: nothing is sent, logged or saved. Shared secrets, and the private key Load sample key pair makes, are hidden until you click Reveal. A private key pasted into the public key or ciphertext field by mistake is named as one, and that field is emptied when you leave the page. The secret bytes and the decoded private key are zeroed after use, and leaving the page drops the private key and results, including when the browser keeps the page for the Back button. Text a web page cannot wipe: what is in the fields, strings JavaScript makes, and copies the browser keeps, so close the tab when done. The library reports a self-audit (of version 0.6.1) and no independent audit, and makes no constant-time guarantee; a page cannot protect against extensions or malware. Use test keys here, not production private keys.",
      },
    ],
  },
  "/tools/pqc/ml-kem-key-exchange": {
    about:
      "Watch two parties agree on a secret with ML-KEM, the post-quantum key-encapsulation mechanism NIST standardised in FIPS 203. Alice makes a key pair and sends her public key; Bob encapsulates a fresh 32-byte secret to it and sends back a ciphertext; Alice decapsulates the ciphertext and recovers the same secret. Run each step yourself, inspect every value, then change the ciphertext on its way to Alice and see what ML-KEM does with it. It is a teaching tool with throwaway keys made in your browser by the open-source @noble/post-quantum library; nothing is sent anywhere.",
    howToUse: [
      "Choose ML-KEM-512, 768 or 1024.",
      "Click Generate Alice's Keys, then Bob Encapsulates, then Alice Decapsulates, or Run All Steps.",
      "Compare Bob's and Alice's shared secrets.",
      "Click Tamper (or edit the ciphertext), then Alice Decapsulates again, and see the secrets differ.",
    ],
    items: [
      {
        question: "What does the simulator show?",
        answer:
          "The three moves of an ML-KEM key exchange. Only the public key and the ciphertext cross the wire; the shared secret never does. Bob derives it while encapsulating, Alice derives it while decapsulating, and when the ciphertext arrives unchanged the two are identical. The tool also shows sizes and how long each step took.",
      },
      {
        question: "Why is there no error when the ciphertext is changed?",
        answer:
          "ML-KEM uses implicit rejection: a ciphertext of the right length that was altered still decapsulates, to a pseudorandom secret unrelated to Bob's. That is deliberate, so an attacker learns nothing from failures. Here you can see it by comparing the secrets; in a real protocol the mismatch shows up when the first message encrypted with the secret fails to decrypt, or in an explicit key-confirmation step. The secret itself is never sent to compare.",
      },
      {
        question: "Do matching secrets prove I am talking to Bob?",
        answer:
          "No. They show that Alice and whoever encapsulated to her public key now share a key. ML-KEM does not say who that was. Real protocols such as TLS add authentication, for example a certificate and signature, so an attacker cannot swap in their own key or ciphertext.",
      },
      {
        question: "Are the keys safe to use?",
        answer:
          "Treat them as throwaway: they exist only to demonstrate the exchange. Both shared secrets are shown so you can compare them; Alice's private key stays hidden until you click Reveal and has no Copy button. Leaving the page, starting over or changing the parameter set zeroes the key and secret bytes the tool holds. @noble/post-quantum reports a self-audit (of version 0.6.1), not an independent audit, and makes no constant-time guarantee.",
      },
      {
        question: "How is this different from TLS's post-quantum key exchange?",
        answer:
          "Browsers combine ML-KEM-768 with classical X25519 in a hybrid called X25519MLKEM768, so the connection stays secure if either part holds. This simulator shows ML-KEM on its own, which is the post-quantum half of that exchange.",
      },
    ],
  },
  "/tools/pqc/ml-dsa-keygen": {
    about:
      "Generate a post-quantum signature key pair in your browser. ML-DSA (FIPS 204, from CRYSTALS-Dilithium) is NIST's main post-quantum signature scheme: lattice-based, with fast signing and signatures of a few kilobytes. SLH-DSA (FIPS 205, from SPHINCS+) is the conservative alternative: its security rests only on hash functions, at the cost of larger signatures and slower signing. The tool makes the public (verification) key and the private (signing) key as raw FIPS bytes in hex or Base64, checks their sizes and shows how long generation took. It is for testing, interoperability work and learning. Keys come from the open-source @noble/post-quantum library, seeded by crypto.getRandomValues, and never leave the tab.",
    howToUse: [
      "Choose ML-DSA or SLH-DSA, then the parameter set.",
      "Choose Hex or Base64 for the keys.",
      "Click Generate to create a key pair; click it again for a new one.",
      "Click Copy for the public key; Reveal to see the private key, or Download to save it.",
      "Click Clear both to discard the keys when you are done.",
    ],
    items: [
      {
        question: "ML-DSA or SLH-DSA: which should I choose?",
        answer:
          "ML-DSA for most uses: it is fast and its signatures are 2,420 to 4,627 bytes. SLH-DSA when you want a signature whose security depends only on well-studied hash functions, for example for firmware or long-lived roots of trust, and can afford signatures of 7,856 to 49,856 bytes and slower signing. Both are NIST standards.",
      },
      {
        question: "Which parameter set should I pick?",
        answer:
          "ML-DSA-65 (NIST security category 3) is a common default; ML-DSA-44 is category 2 and ML-DSA-87 category 5, as CNSA 2.0 requires. SLH-DSA sets name their hash (SHA2 or SHAKE), their level (128, 192 or 256 for categories 1, 3 and 5) and a trade-off: s for small signatures with slow signing, f for fast signing with larger signatures.",
      },
      {
        question: "How large are the keys and signatures?",
        answer:
          "Public key / private key / signature in bytes. ML-DSA-44: 1,312 / 2,560 / 2,420. ML-DSA-65: 1,952 / 4,032 / 3,309. ML-DSA-87: 2,592 / 4,896 / 4,627. SLH-DSA-128: 32 / 64 / 7,856 (s) or 17,088 (f). SLH-DSA-192: 48 / 96 / 16,224 or 35,664. SLH-DSA-256: 64 / 128 / 29,792 or 49,856.",
      },
      {
        question: "Which formats can I export?",
        answer:
          "Raw FIPS 204 or FIPS 205 key bytes, as lowercase hex or as standard Base64 with padding. They are not wrapped in PEM, SPKI or PKCS#8. Copy puts the public key on the clipboard; Download saves the private key as a text file in the encoding you chose. Some formats store only the seed a key was derived from; this tool does not show that seed and zeroes it once the keys exist.",
      },
      {
        question: "How is key generation checked?",
        answer:
          "Both keys must have exactly the size their parameter set defines. Key generation is tested against all 75 ML-DSA and all 120 SLH-DSA key-generation vectors from NIST's ACVP server, and signing and verification against NIST's signature vectors.",
      },
      {
        question: "Can I use these keys in production?",
        answer:
          "Treat them as test keys. @noble/post-quantum is MIT-licensed and passes NIST's test vectors, but its authors report only a self-audit (of version 0.6.1), not an independent audit, and as pure JavaScript it makes no constant-time guarantee. It is not a FIPS 140-3 validated module. Generate production keys inside the system that will use them, with a vetted implementation or a hardware security module.",
      },
      {
        question: "Are the keys sent or stored anywhere?",
        answer:
          "No. Keys are generated in a worker in this tab and are never sent, logged or saved. The private key is not put on the page until you click Reveal and has no Copy button. Clear both, a new Generate or leaving the page zeroes the private key bytes the tool holds. Text copies of a revealed key (the field, a downloaded file) cannot be wiped by a web page, so close the tab when you are done.",
      },
    ],
  },
  "/tools/pqc/sign-verify": {
    about:
      "Sign a message or a file with a post-quantum private key, or check a signature with the matching public key, in your browser. It supports ML-DSA (FIPS 204, from CRYSTALS-Dilithium) and SLH-DSA (FIPS 205, from SPHINCS+), all NIST parameter sets, with keys, signatures and an optional context string as hex or Base64. Signing runs in a Web Worker, so even SLH-DSA's slow small sets keep the page responsive. It is for testing implementations, checking interoperability and learning; everything stays in the tab and uses the open-source @noble/post-quantum library.",
    howToUse: [
      "Choose Sign or Verify, then ML-DSA or SLH-DSA and the parameter set.",
      "Type the message or Upload a file, and add a context string if your application uses one.",
      "To sign, paste a private key (or Load sample key pair) and click Sign, then Copy or Download the signature.",
      "To verify, paste the public key and the signature and click Verify.",
    ],
    items: [
      {
        question: "What does a valid signature prove?",
        answer:
          "That the signature was made with the private key belonging to this public key, over exactly this message and context. Any change to the message, context, key or signature makes it invalid. It does not say who holds that private key: trust in a public key has to come from elsewhere, such as a certificate.",
      },
      {
        question: "What is the context string?",
        answer:
          "An optional label of up to 255 bytes that FIPS 204 and FIPS 205 sign together with the message, so a signature made for one purpose cannot be reused for another. Applications that use one fix it in their specification. Verification must use exactly the same context, or the signature is invalid. Leave it empty if you do not need one.",
      },
      {
        question: "Hedged or deterministic signing?",
        answer:
          "Hedged signing, the default, mixes fresh randomness into each signature, which protects against fault and side-channel attacks; signing the same message twice gives two different signatures, both valid. Deterministic signing always gives the same signature for the same key and message, which is useful for test vectors and reproducible builds.",
      },
      {
        question: "Can I sign files?",
        answer:
          "Yes, up to 50 MB: the file's bytes are signed exactly as they are, and Download saves the signature as a raw .sig file. To verify, upload or paste the same file, the public key and the signature (a .sig file can be uploaded into the signature field).",
      },
      {
        question: "Why is there no pre-hash (HashML-DSA) option?",
        answer:
          "The tool offers the pure signing mode FIPS 204 and 205 recommend for most uses. The pre-hash variants, HashML-DSA and HashSLH-DSA, sign a digest of the message instead and produce different signatures, so a signature from one mode never verifies in the other. If a system uses pre-hash signing, its signatures will show as invalid here.",
      },
      {
        question: "How is it tested?",
        answer:
          "Signing and verification are tested against NIST's ACVP vectors for every ML-DSA and SLH-DSA parameter set, including signatures modified in each part and signatures of the wrong size. Key and signature sizes are checked before any work is done.",
      },
      {
        question: "Are my keys and messages safe here?",
        answer:
          "They stay in this tab: nothing is sent, logged or saved. As you type, a private key is decoded only to check its length, and those bytes are zeroed at once; to sign it is decoded again, handed to the worker and zeroed there right after. The private key from Load sample key pair stays hidden until you click Reveal. Leaving the page clears the private key field. Text in the fields cannot be wiped by a web page, so close the tab when done, and use test keys rather than production keys. @noble/post-quantum reports a self-audit (of version 0.6.1), not an independent audit, and makes no constant-time guarantee.",
      },
    ],
  },
  "/tools/pqc/x-wing": {
    about:
      "Run X-Wing in your browser: a hybrid key-encapsulation mechanism that combines ML-KEM-768 (FIPS 203, post-quantum) with X25519 (classical elliptic-curve Diffie-Hellman), so the shared secret stays safe as long as either one holds. Encapsulate takes a recipient's 1,216-byte public key and makes a 1,120-byte ciphertext and a 32-byte shared secret; Decapsulate takes the 32-byte private key and the ciphertext and recovers the same secret. X-Wing is an IETF draft (draft-connolly-cfrg-xwing-kem) and this tool matches its test vectors. It runs locally with the open-source @noble/post-quantum library.",
    howToUse: [
      "Choose Encapsulate or Decapsulate.",
      "Paste the public key, or the private key and ciphertext; Load sample key pair fills both keys with a new test pair, its private key hidden until Reveal.",
      "Click Encapsulate or Decapsulate.",
      "Click Reveal to see the shared secret; after Encapsulate, Copy the ciphertext to send.",
    ],
    items: [
      {
        question: "Why combine ML-KEM with X25519?",
        answer:
          "As a hedge. ML-KEM is designed to resist quantum computers but is young; X25519 is well studied but breakable by a large quantum computer. X-Wing derives its secret from both, so an attacker has to break both. The same idea protects most TLS traffic today, as X25519MLKEM768.",
      },
      {
        question: "Is X-Wing the same as TLS's X25519MLKEM768?",
        answer:
          "No. Both pair ML-KEM-768 with X25519, but TLS's X25519MLKEM768 concatenates the two shared secrets inside the TLS key schedule, while X-Wing is a self-contained KEM that hashes both secrets with parts of the ciphertext and public key into one 32-byte secret. Their keys and outputs are not interchangeable.",
      },
      {
        question: "What is in the keys and the ciphertext?",
        answer:
          "The public key is the ML-KEM-768 public key (1,184 bytes) followed by an X25519 public key (32 bytes). The ciphertext is the ML-KEM-768 ciphertext (1,088 bytes) followed by an X25519 ephemeral public key (32 bytes). The private key is a single 32-byte seed from which both component private keys are derived.",
      },
      {
        question: "Is X-Wing a standard?",
        answer:
          "Not yet. It is an IETF draft, close to final, already used in some products. This tool implements revision 11 and is tested against that draft's test vectors, since NIST publishes none for X-Wing. If a later revision changes the construction, keys and secrets from this tool may not match it.",
      },
      {
        question:
          "Does a successful decapsulation mean the ciphertext is genuine?",
        answer:
          "No. A changed ciphertext still decapsulates, to an unrelated secret, with no error: ML-KEM's implicit rejection, and X25519 never fails either. When testing, compare the two secrets on your own screen. In a real protocol, rely on key confirmation or authenticated encryption failing; never send the secret to compare it.",
      },
      {
        question: "Are my keys and secrets safe here?",
        answer:
          "They stay in this tab: nothing is sent, logged or saved. Shared secrets, and the private key Load sample key pair makes, are hidden until you click Reveal. A private key pasted into the public key or ciphertext field is named as one, and that field is emptied when you leave the page. Secret bytes are zeroed after use; text in the fields cannot be wiped by a web page. @noble/post-quantum reports a self-audit (of version 0.6.1), not an independent audit, and makes no constant-time guarantee.",
      },
    ],
  },
  "/tools/encode/asn1": {
    about:
      "Decode ASN.1 DER into a readable tree in your browser. Paste a PEM block (certificate, public key, private key, CSR, signature), Base64 or hex, or upload a DER or PEM file, and see every element with its tag, offset and length, and a readable value: integers, object identifiers with their names, strings, times and bit strings. DER nested inside BIT STRING and OCTET STRING values, as in public keys, private keys and certificate extensions, is decoded too. It names common X.509, RSA, EC and hash identifiers and the post-quantum ones: ML-KEM, ML-DSA, SLH-DSA and X-Wing.",
    howToUse: [
      "Paste PEM, Base64 or hex into the field, or Upload a DER or PEM file.",
      "Read the tree as it appears; fold any SEQUENCE or SET open and shut.",
      "Click Copy for the whole structure as text, like openssl asn1parse.",
    ],
    items: [
      {
        question: "What is ASN.1 DER?",
        answer:
          "ASN.1 describes data structures and DER (Distinguished Encoding Rules) is one exact way to write them as bytes. X.509 certificates, public and private keys (SPKI and PKCS#8), certificate requests and many signatures use it. PEM is the same DER bytes in Base64 between BEGIN and END lines.",
      },
      {
        question: "How do I recognise a post-quantum key or certificate?",
        answer:
          "By its algorithm identifier. ML-DSA keys and signatures use 2.16.840.1.101.3.4.3.17 to .19, SLH-DSA 2.16.840.1.101.3.4.3.20 to .31, ML-KEM 2.16.840.1.101.3.4.4.1 to .3, and X-Wing 1.3.6.1.4.1.62253.25722. The decoder names them and marks them post-quantum. Load sample shows an ML-DSA-44 public key.",
      },
      {
        question: "Why is a BIT STRING or OCTET STRING sometimes opened?",
        answer:
          "Many formats wrap DER inside these strings: an RSA public key inside a certificate's BIT STRING, each extension's value inside an OCTET STRING, a private key inside PKCS#8. When the whole content decodes as DER and starts like a structure, the decoder shows it as a subtree marked contains DER. Raw bytes, such as an ML-DSA public key, stay bytes.",
      },
      {
        question: "What does the tool not accept?",
        answer:
          "BER's indefinite lengths, which DER forbids, and inputs over 512 KB of DER, deeper than 64 levels or with more than 10,000 elements, so a malformed or hostile input cannot hang the tab. A length written in more bytes than needed still decodes, with a warning that it is not strict DER.",
      },
      {
        question: "Is it safe to paste a private key?",
        answer:
          "Decoding happens entirely in your browser: nothing is sent, logged or stored. But a decoded private key is shown in full on the screen, so use test keys where you can, and close the tab when done.",
      },
    ],
  },
  "/tools/pqc/acvp-validator": {
    about:
      "Check a post-quantum implementation against NIST's test vectors in your browser. Upload the answers your ML-KEM, ML-DSA or SLH-DSA code produced for an ACVP vector set, and NIST's expected results, and the validator compares every case: keys, ciphertexts, shared secrets, signatures and verification verdicts. Randomized signatures, which can never match NIST's byte for byte, are verified instead. You get a pass, fail, missing or not-checked result for every case, grouped as NIST groups them, with the reason for each problem.",
    howToUse: [
      "Upload your implementation's answers: its ACVP response JSON for a vector set.",
      "Upload NIST's internalProjection.json for that set, or expectedResults.json with prompt.json.",
      "Click Validate, then read the report by test group and the cases to look at.",
      "Click Copy to keep the report as text; Load sample shows a small example.",
    ],
    items: [
      {
        question: "Where do I get the vectors?",
        answer:
          "From NIST's public ACVP-Server repository on GitHub (gen-val/json-files), where each algorithm and mode, such as ML-KEM-keyGen-FIPS203, has a prompt.json (the inputs), an expectedResults.json (the answers) and an internalProjection.json (both). Run your implementation on the prompt, write its answers in the same JSON shape, and upload them here with internalProjection.json.",
      },
      {
        question: "Which algorithms and tests are covered?",
        answer:
          "ML-KEM keyGen and encapDecap (encapsulation, decapsulation and both key checks), and ML-DSA and SLH-DSA keyGen, sigGen and sigVer, in every parameter set and signing interface NIST tests: external pure, external pre-hash (HashML-DSA, HashSLH-DSA) and internal, including ML-DSA's external-μ cases.",
      },
      {
        question: "Why are some signatures verified rather than compared?",
        answer:
          "Randomized (hedged) signing produces a different valid signature every time, so it can never equal NIST's. For those groups the validator checks that your signature verifies with the public key, message and context instead, which needs the inputs: use internalProjection.json, or add prompt.json. Deterministic signatures are compared byte for byte.",
      },
      {
        question: "What does not checked mean?",
        answer:
          "The validator could not judge that case, so it does not call it passed or failed. That happens when a randomized signature cannot be verified because the inputs are missing, when only expectedResults.json is given for signing tests (whether a group is randomized is in prompt.json), and for pre-hash tests with a hash weaker than the parameter set, such as SHA3-224 with ML-DSA-44, which FIPS allows but the library used here refuses.",
      },
      {
        question: "Is this NIST validation?",
        answer:
          "No. It is a development aid that checks your answers against NIST's published vectors. Official validation (CAVP, then CMVP for modules) is done through an accredited laboratory using NIST's ACVP server. Passing here is a good sign before you get there. Randomized signatures are verified with @noble/post-quantum, whose authors report a self-audit (of version 0.6.1) and no independent audit; that is a review of the library, separate from NIST validation of yours.",
      },
      {
        question: "Are my files uploaded anywhere?",
        answer:
          "No. Files up to 64 MB are read and compared in this tab, in a Web Worker, and are never sent, logged or stored.",
      },
    ],
  },
  "/tools/time/timezone": {
    about:
      "Convert a date and time from one time zone to many others at once, for scheduling meetings, reading log timestamps or planning a release across offices. Pick the zone you are converting from, enter a date and time, and see the same moment in UTC, New York, London, India, Tokyo, Sydney or any of the world's time zones, with each zone's UTC offset and whether the date moves forward or back. Daylight-saving rules come from your browser's own time-zone database, and a time that is skipped or repeated when the clocks change is flagged instead of silently shifted. Everything runs locally in your browser.",
    howToUse: [
      "Choose the time zone you are converting from; it starts as your own.",
      "Enter a date and time, or click Now.",
      "Read the same moment in each zone below, with its offset and any date change.",
      "Add or remove zones, and Copy the list to share it.",
    ],
    items: [
      {
        question: "Does it handle daylight saving time?",
        answer:
          "Yes. Offsets come from your browser's time-zone database, which follows each country's daylight-saving rules, past and future as currently scheduled. A time that does not exist because the clocks jumped forward, or happens twice because they went back, is flagged.",
      },
      {
        question:
          "Why do some cities appear under a region, like New York (America)?",
        answer:
          "Time zones are named after a representative city in their region, following the IANA time-zone database that every operating system and browser uses.",
      },
      {
        question: "What does the +1 day next to a time mean?",
        answer:
          "That moment falls on the next calendar day in that zone, compared with the date you entered. −1 day means the previous day.",
      },
      {
        question: "Is UTC the same as GMT?",
        answer:
          "For everyday purposes, yes: both have an offset of +00:00. London uses GMT in winter but British Summer Time (UTC+01:00) in summer, so convert to UTC, not London, when you need a fixed reference.",
      },
      {
        question: "Is anything sent to a server?",
        answer: "No. The conversion runs entirely in your browser.",
      },
    ],
  },
  "/tools/time/date-diff": {
    about:
      "Count the days between two dates, or find the date a number of days, weeks, months or years before or after another. The difference is shown in years, months and days, in total days, in weeks, and in business days (Monday to Friday), with the option to count the end date as well, as for a booking or leave. Dates are whole calendar days, so daylight saving never shifts a result, and month arithmetic follows the calendar: 31 January plus one month is the last day of February. It works for anything from a project deadline to someone's age. Everything runs locally in your browser.",
    howToUse: [
      "Choose Between dates or Add / subtract.",
      "For a difference, enter the start and end dates; turn on Include end date to count both ends.",
      "To shift a date, enter the start date, choose Add or Subtract, the amount and the unit.",
      "Read the result as you type, and Copy it.",
    ],
    items: [
      {
        question: "Does the business day count include public holidays?",
        answer:
          "No. It counts Monday to Friday only, because holidays differ by country and region. Subtract any public holidays that fall in the range.",
      },
      {
        question: "What does Include end date do?",
        answer:
          "It counts the end date as a whole day too. From Monday to Friday is 4 days without it and 5 with it, which is how hotel nights and leave days differ.",
      },
      {
        question: "How are months counted?",
        answer:
          "From the start date, month by month, towards the end date, then the days left over. When the start day does not exist in a month, the last day of that month is used, so 31 January plus one month is 28 or 29 February, and the tool says so. With Include end date, the end date counts as a whole day before the months are counted, so 1 to 31 January is 1 month.",
      },
      {
        question: "What if the end date is before the start date?",
        answer:
          "The difference is counted backwards from the start date and shown with a minus sign. 28 February back to 31 January is 28 days, not a month, because one month before 28 February is 28 January. The start date is the one that is counted, so Monday back to Sunday is one business day.",
      },
      {
        question: "Can I calculate someone's age?",
        answer:
          "Yes. Use Between dates with the date of birth as the start and today as the end; the difference in years, months and days is the age.",
      },
      {
        question: "Is anything sent to a server?",
        answer: "No. The calculation runs entirely in your browser.",
      },
    ],
  },
  "/tools/data/json-to-ts": {
    about:
      "Turn a JSON sample, such as an API response, into TypeScript interfaces or type aliases. Nested objects become their own named types, named after their keys, and array items get the singular name (users becomes User). When an array holds several objects, their shapes are merged: a key missing from some items becomes optional, and a key with different value types becomes a union such as string | null. Shapes with the same keys and types, in any order, share one declaration. Choose interface or type, the root type's name, and whether to export the declarations. Everything runs locally in your browser.",
    howToUse: [
      "Paste JSON into the input, such as a response from your API.",
      "Choose Interface or Type.",
      "Set the root type's name and whether to export, in the options.",
      "Copy the generated types into your code.",
    ],
    items: [
      {
        question: "Are the generated types guaranteed to match my API?",
        answer:
          "They match the sample you paste. A field the sample never shows, or a value type it never shows, will not be in the types, so paste a representative response, ideally an array with several items, and review the result.",
      },
      {
        question: "How are optional fields detected?",
        answer:
          "When an array holds several objects, a key that is missing from some of them is marked optional with ?. A key that is present but null in some items stays required and gets null in its union.",
      },
      {
        question: "Why is a field typed unknown[]?",
        answer:
          "The array was empty in the sample, so there is nothing to infer its items from. Replace unknown with the item type, or paste a sample where the array has items.",
      },
      {
        question: "Does it detect dates or enums?",
        answer:
          "No. JSON has no date type, so dates are strings, and a field with a few fixed values is typed string. Narrow those by hand, for example to a union of literal values.",
      },
      {
        question: "How large can the JSON be?",
        answer:
          "Up to 1 MB of text and 64 levels of nesting. Larger input is not converted, and deeper nesting is refused with an error rather than recursed into.",
      },
      {
        question: "What happens to a key named like a built-in type?",
        answer:
          "The generator reserves common names such as Record, Array and Date. A key named record becomes Record2, and a reserved root name is refused. The list is limited, so check for names that shadow globals you use, such as Uint8Array. The output is intended for a module. In a plain script, names such as Event can clash with browser globals. Keep Export on or add export {} to the file.",
      },
      {
        question: "Is my JSON sent anywhere?",
        answer: "No. Parsing and type generation run entirely in your browser.",
      },
    ],
  },
};
