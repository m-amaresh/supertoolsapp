import { describe, expect, it } from "vitest";
import {
  ASN1_SAMPLE_PEM,
  Asn1Error,
  type Asn1Node,
  decodeAsn1File,
  decodeAsn1Text,
  decodeOid,
  formatAsn1,
  isPostQuantumOid,
  MAX_ASN1_BYTES,
  MAX_ASN1_DEPTH,
  MAX_ASN1_NODES,
  OID_NAMES,
  parseDer,
  readDerElement,
} from "./asn1";

const fromHex = (text: string) =>
  Uint8Array.from(Buffer.from(text.replace(/\s+/g, ""), "hex"));

/** A self-signed RSA test certificate, the one the browser tests use. */
const CERTIFICATE = `-----BEGIN CERTIFICATE-----
MIIDFTCCAf2gAwIBAgIUeNC73z9u0sgi1sPhs1ptH6br35kwDQYJKoZIhvcNAQEL
BQAwGjEYMBYGA1UEAwwPc3VwZXJ0b29scy50ZXN0MB4XDTI2MDkwNDIxMzM1MVoX
DTI2MDkwNTIxMzM1MVowGjEYMBYGA1UEAwwPc3VwZXJ0b29scy50ZXN0MIIBIjAN
BgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEAtlOAyn+pQL+Rs2GvJEK3w6DXJLxb
/oPtbldiMuJfZzh0fTXcfMF90AGY9gXL55Wyj9KXEMgMaqih78YXxU9+x8JLLszN
89ETQSr2hTWUPiEPFudO1Tmc2WnMC6ArP1ruIf8SquYPAm5uIlZXT36cZO1IFH3c
TRzG49ExjWsE/4JRy5cJlfBulmLqSRczaCeeHQ6UYGZmALnuh9/UWpYd2UNODMF7
1LFGaNt8rhupc9PPEcPatn1XHsBimAngPG7PyhftKgpsN6x6nnW9c2F+L0Q4isuO
hATMm0km4cw9kfBrEc9XcutAvb3cxdHDl1Kb2y9pR5fnlt1fsIIhKrirLwIDAQAB
o1MwUTAdBgNVHQ4EFgQUwPX7THxRcRoBj3Js9VA9LaYyI1cwHwYDVR0jBBgwFoAU
wPX7THxRcRoBj3Js9VA9LaYyI1cwDwYDVR0TAQH/BAUwAwEB/zANBgkqhkiG9w0B
AQsFAAOCAQEAOOds2FZEFZUiJrG06IEukG5wm0axexVcDyeE/84USxqDZMBIC7Vc
sOYfbZqgOXcZEZG3r2pnK2MK6+ly5XUkglq5P6isguL6GnXMSZs5qmYu/z5bAAkD
vnO+gAMih3XR78HuWVfWo8y1KXdt+zxwQdu976DYvN6i74mRlYrSyOaNPRwz1I9s
XpXizhAOTkHnVMJbjkBfK/a8qBKfq11+Su74F8HIAOD5Bm6Hg2klkMXntyY6Hrkk
f+rATDQMIBJI+T5jZzm/nC2OIX37J/wbF9Bt1YTCv6sNLwDsaKyLImmg9xtfzk41
1/1JXowLAsNcFo+j6PQjTinGh2llOf7q5A==
-----END CERTIFICATE-----`;

function find(nodes: Asn1Node[], test: (n: Asn1Node) => boolean): Asn1Node[] {
  const out: Asn1Node[] = [];
  const walk = (list: Asn1Node[]) => {
    for (const n of list) {
      if (test(n)) out.push(n);
      if (n.children) walk(n.children);
    }
  };
  walk(nodes);
  return out;
}

function errorText(run: () => unknown): string {
  try {
    run();
  } catch (e) {
    if (e instanceof Asn1Error) return e.message;
    throw e;
  }
  return "";
}

describe("the ML-DSA-44 sample", () => {
  const input = decodeAsn1Text(ASN1_SAMPLE_PEM);
  const { nodes, count, depth, warnings } = parseDer(input.bytes);

  it("is a PUBLIC KEY PEM block of 1,334 bytes", () => {
    expect(input.format).toBe("pem");
    expect(input.label).toBe("PUBLIC KEY");
    expect(input.bytes).toHaveLength(1334);
  });

  it("decodes as SubjectPublicKeyInfo with the ML-DSA-44 identifier", () => {
    expect(nodes).toHaveLength(1);
    const [spki] = nodes;
    expect(spki.name).toBe("SEQUENCE");
    expect(spki.children?.map((n) => n.name)).toEqual([
      "SEQUENCE",
      "BIT STRING",
    ]);
    const oid = spki.children?.[0].children?.[0];
    expect(oid?.value).toBe("2.16.840.1.101.3.4.3.17 (ML-DSA-44)");
    const key = spki.children?.[1];
    expect(key?.length).toBe(1313);
    expect(key?.value).toMatch(/^1,312 bytes, 0 unused bits: /);
    // Raw key bytes, not mistaken for nested DER.
    expect(key?.encapsulated).toBeUndefined();
    expect([count, depth, warnings]).toEqual([4, 3, []]);
  });
});

describe("a certificate", () => {
  const { nodes, warnings } = parseDer(decodeAsn1Text(CERTIFICATE).bytes);

  it("has tbsCertificate, signatureAlgorithm and signature", () => {
    expect(nodes[0].children?.map((n) => n.name)).toEqual([
      "SEQUENCE",
      "SEQUENCE",
      "BIT STRING",
    ]);
    expect(warnings).toEqual([]);
  });

  it("names the identifiers it uses", () => {
    const oids = find(nodes, (n) => n.name === "OBJECT IDENTIFIER").map(
      (n) => n.value,
    );
    expect(oids).toContain("1.2.840.113549.1.1.11 (sha256WithRSAEncryption)");
    expect(oids).toContain("2.5.4.3 (commonName)");
    expect(oids).toContain("2.5.29.19 (basicConstraints)");
  });

  it("reads the version, strings and times", () => {
    const version = find(nodes, (n) => n.name === "[0]")[0];
    expect(version.children?.[0].value).toBe("2");
    expect(
      find(nodes, (n) => n.name === "UTF8String").map((n) => n.value),
    ).toEqual(['"supertools.test"', '"supertools.test"']);
    expect(
      find(nodes, (n) => n.name === "UTCTime").map((n) => n.value),
    ).toEqual(["2026-09-04 21:33:51 UTC", "2026-09-05 21:33:51 UTC"]);
  });

  it("opens DER inside extension OCTET STRINGs and the key's BIT STRING", () => {
    const encapsulated = find(nodes, (n) => n.encapsulated === true);
    expect(encapsulated.map((n) => n.name)).toEqual([
      "BIT STRING",
      "OCTET STRING",
      "OCTET STRING",
      "OCTET STRING",
    ]);
    // The RSA public key: SEQUENCE { modulus, exponent 65537 }.
    const rsa = encapsulated[0].children?.[0];
    expect(rsa?.children?.[1].value).toBe("65537");
    expect(rsa?.children?.[0].value).toMatch(/\(2,048 bits\)$/);
  });

  it("prints like openssl asn1parse", () => {
    const text = formatAsn1(nodes);
    expect(text.split("\n")[0]).toBe("     0: hl=4 l=  789  SEQUENCE");
    expect(text).toContain("OBJECT IDENTIFIER 2.5.4.3 (commonName)");
    expect(text).toContain("(contains DER)");
  });
});

describe("decodeOid", () => {
  it.each([
    ["2a864886f70d01010b", "1.2.840.113549.1.1.11"],
    ["550403", "2.5.4.3"],
    ["608648016503040403", "2.16.840.1.101.3.4.4.3"],
    ["2b0601040183e62d81c87a", "1.3.6.1.4.1.62253.25722"],
    ["8837", "2.999"],
    ["00", "0.0"],
  ])("decodes %s as %s", (content, oid) => {
    expect(decodeOid(fromHex(content))).toBe(oid);
  });

  it("refuses a leading zero, an unfinished arc and an empty value", () => {
    expect(() => decodeOid(fromHex("2a8001"))).toThrow(/leading zero/);
    expect(() => decodeOid(fromHex("2a86"))).toThrow(/mid-arc/);
    expect(() => decodeOid(new Uint8Array(0))).toThrow(/Empty/);
  });

  it("knows every post-quantum identifier as post-quantum", () => {
    const pq = Object.keys(OID_NAMES).filter(isPostQuantumOid);
    expect(pq).toHaveLength(3 + 12 + 3 + 3 + 1);
    expect(isPostQuantumOid("1.2.840.113549.1.1.11")).toBe(false);
    expect(isPostQuantumOid("2.16.840.1.101.3.4.3.99")).toBe(false);
  });
});

describe("parseDer values", () => {
  it.each([
    ["020100", "0"],
    ["02017f", "127"],
    ["0201ff", "-1"],
    ["02020080", "128"],
    ["0101ff", "TRUE"],
    ["010100", "FALSE"],
    ["0a0102", "2"],
    ["1e0400680069", '"hi"'],
    ["0c03c3a96c", '"él"'],
    ["13026869", '"hi"'],
    ["180f32303236303130323033303430355a", "2026-01-02 03:04:05 UTC"],
  ])("summarises %s as %s", (der, value) => {
    expect(parseDer(fromHex(der)).nodes[0].value).toBe(value);
  });

  it("names tags of every class, including high tag numbers", () => {
    const names = parseDer(fromHex("a000 6000 c000 1f8101 00 80 00")).nodes.map(
      (n) => n.name,
    );
    expect(names).toEqual([
      "[0]",
      "[APPLICATION 0]",
      "[PRIVATE 0]",
      "[UNIVERSAL 129]",
      "[0]",
    ]);
  });

  it("opens a PKCS#8-style OCTET STRING holding a single [0] seed", () => {
    // OCTET STRING { [0] 4 bytes }.
    const node = parseDer(fromHex("0406 8004 01020304")).nodes[0];
    expect(node.encapsulated).toBe(true);
    expect(node.children?.[0].name).toBe("[0]");
  });

  it("leaves an OCTET STRING alone unless all of it is DER", () => {
    expect(parseDer(fromHex("0404 30020500")).nodes[0].encapsulated).toBe(true);
    expect(
      parseDer(fromHex("0405 3002050099")).nodes[0].encapsulated,
    ).toBeUndefined();
    expect(
      parseDer(fromHex("0403 aabbcc")).nodes[0].encapsulated,
    ).toBeUndefined();
  });

  it("warns about a length that is not in its shortest form", () => {
    const { warnings, nodes } = parseDer(fromHex("0481010a"));
    expect(nodes[0].length).toBe(1);
    expect(warnings).toEqual([
      "Byte 0: the length is not in its shortest form, which DER requires.",
    ]);
  });

  it("decodes several top-level elements", () => {
    expect(parseDer(fromHex("0500 0500")).nodes).toHaveLength(2);
  });
});

describe("parseDer errors", () => {
  it.each([
    ["3080 0000", /Indefinite length: this is BER, not DER \(at byte 0\)/],
    ["3005 0500", /runs past the end/],
    ["30", /Missing length/],
    ["3085 0000000001 00", /Length field too long/],
    ["1f", /Tag runs past the end/],
    ["0281", /Length runs past the end/],
  ])("refuses %s", (der, message) => {
    expect(errorText(() => parseDer(fromHex(der)))).toMatch(message);
  });

  it("refuses nesting deeper than the limit", () => {
    let der = "0500";
    for (let i = 0; i <= MAX_ASN1_DEPTH; i++) {
      const length = der.length / 2;
      const lengthHex =
        length < 128
          ? length.toString(16).padStart(2, "0")
          : `82${length.toString(16).padStart(4, "0")}`;
      der = `30${lengthHex}${der}`;
    }
    expect(errorText(() => parseDer(fromHex(der)))).toMatch(
      /Nested deeper than 64 levels/,
    );
  });

  it("stops after the element limit", () => {
    const der = "0500".repeat(MAX_ASN1_NODES + 1);
    expect(errorText(() => parseDer(fromHex(der)))).toMatch(
      /More than 10,000 elements/,
    );
  });

  it("refuses empty input and input over the size limit", () => {
    expect(errorText(() => parseDer(new Uint8Array(0)))).toMatch(/No bytes/);
    expect(
      errorText(() => parseDer(new Uint8Array(MAX_ASN1_BYTES + 1))),
    ).toMatch(/512 KB limit/);
  });
});

describe("decodeAsn1Text and decodeAsn1File", () => {
  it("takes hex with spaces and colons, and Base64", () => {
    expect(decodeAsn1Text("30:03:02 01 05")).toEqual({
      bytes: fromHex("3003020105"),
      format: "hex",
    });
    expect(decodeAsn1Text("MAMCAQU=")).toEqual({
      bytes: fromHex("3003020105"),
      format: "base64",
    });
  });

  it("decodes the first of several PEM blocks and counts them", () => {
    const two = `${CERTIFICATE}\n${CERTIFICATE}`;
    const input = decodeAsn1Text(two);
    expect(input.blocks).toBe(2);
    expect(input.label).toBe("CERTIFICATE");
    expect(input.bytes).toHaveLength(793);
  });

  it("refuses a PEM block without its END line, and text that is neither", () => {
    expect(
      errorText(() => decodeAsn1Text("-----BEGIN CERTIFICATE-----\nMAM=")),
    ).toMatch(/no matching END/);
    expect(errorText(() => decodeAsn1Text("not der!"))).toMatch(
      /not valid Base64/,
    );
    expect(errorText(() => decodeAsn1Text("   "))).toMatch(/Nothing to decode/);
  });

  it("reads a file as PEM text when it is PEM, otherwise as raw DER", () => {
    const pem = new TextEncoder().encode(ASN1_SAMPLE_PEM);
    expect(decodeAsn1File(pem).format).toBe("pem");
    expect(decodeAsn1File(fromHex("3003020105"))).toEqual({
      bytes: fromHex("3003020105"),
      format: "binary",
    });
  });
});

describe("formatAsn1 summaries keep what the DER says", () => {
  const summary = (hex: string) =>
    formatAsn1(parseDer(Buffer.from(hex, "hex")).nodes);

  it("keeps GeneralizedTime fractional seconds", () => {
    // tag 18, length 17: "20260102030405.5Z"
    const text = Buffer.from("20260102030405.5Z").toString("hex");
    expect(summary(`1811${text}`)).toContain("2026-01-02 03:04:05.5 UTC");
    const millis = Buffer.from("20260102030405.123Z").toString("hex");
    expect(summary(`1813${millis}`)).toContain("2026-01-02 03:04:05.123 UTC");
  });

  it("reads two-digit UTCTime years with the 50-year pivot", () => {
    const utc = (text: string) =>
      summary(`170d${Buffer.from(text).toString("hex")}`);
    expect(utc("491231235959Z")).toContain("2049-12-31 23:59:59 UTC");
    expect(utc("500101000000Z")).toContain("1950-01-01 00:00:00 UTC");
  });

  it("counts a large positive integer's significant bits", () => {
    // 0x01000000000000 has bit length 49, stored in 7 bytes.
    expect(summary("020701000000000000")).toContain("(49 bits)");
    // A leading 0x00 sign byte is not counted.
    // 0x00 then 0x8000000000000000: 64 significant bits.
    expect(summary(`020900${"80"}${"00".repeat(7)}`)).toContain("(64 bits)");
  });

  it("labels a large negative integer's width as two's complement", () => {
    expect(summary("020780000000000000")).toContain(
      "(56-bit two's complement)",
    );
  });

  it("keeps a leading U+FEFF in a UTF8String and shows it", () => {
    expect(summary("0c04efbbbf41")).toContain('"\\ufeffA"');
  });
});

describe("readDerElement", () => {
  // SEQUENCE { BIT STRING (00 + SEQUENCE { INTEGER 5 }) } then trailing bytes.
  const bytes = Buffer.from("30080306003003020105ffff", "hex");

  it("reads one element at an offset and leaves what follows", () => {
    const node = readDerElement(bytes, 0);
    expect(node.offset + node.headerLength + node.length).toBe(10);
    expect(node.children?.map((c) => c.name)).toEqual(["BIT STRING"]);
  });

  it("reads plainly: no summaries, no DER guessed inside strings", () => {
    const [bits] = readDerElement(bytes, 0).children ?? [];
    expect(bits.value).toBeUndefined();
    expect(bits.children).toBeUndefined();
    // parseDer, for display, does both.
    expect(() => parseDer(bytes)).toThrow(Asn1Error);
    const [shown] = parseDer(bytes.subarray(0, 10)).nodes[0].children ?? [];
    expect(shown.encapsulated).toBe(true);
  });

  it("is bounded like parseDer", () => {
    // 70 SEQUENCEs, each holding the next, around a NULL.
    let deep = Uint8Array.from([0x05, 0x00]);
    for (let i = 0; i < 70; i++) {
      const n = deep.length;
      const length = n < 0x80 ? [n] : [0x81, n];
      deep = Uint8Array.from([0x30, ...length, ...deep]);
    }
    expect(() => readDerElement(deep, 0)).toThrow(/Nested deeper than 64/);
  });
});
