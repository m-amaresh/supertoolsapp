import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  buildQuery,
  DnsError,
  dohFailureMessage,
  formatRecords,
  formatTtl,
  formatTtlExact,
  normalizeDomain,
  parseResponse,
  rcodeMessage,
  resolverUrl,
  txtKind,
} from "./dns";

/** Real answers from cloudflare-dns.com (2026-12-20), as hex. */
const captured: Record<string, string> = JSON.parse(
  readFileSync(
    join(__dirname, "__fixtures__/dns/cloudflare-answers.json"),
    "utf8",
  ),
);
const answer = (key: string) =>
  parseResponse(Uint8Array.from(Buffer.from(captured[key], "hex")));
const hex = (h: string) =>
  Uint8Array.from(Buffer.from(h.replace(/\s/g, ""), "hex"));

describe("normalizeDomain", () => {
  it.each([
    ["example.com", "example.com"],
    ["  Example.COM.  ", "example.com"],
    ["https://www.example.com/path?q=1", "www.example.com"],
    ["user@mail.example.org", "mail.example.org"],
    ["_dmarc.example.com", "_dmarc.example.com"],
    ["bücher.de", "xn--bcher-kva.de"],
    ["localhost", "localhost"],
  ])("reads %j as %s", (input, domain) => {
    expect(normalizeDomain(input)).toBe(domain);
  });

  it.each([
    ["", /Enter a domain/],
    ["exa mple.com", /not a valid/],
    ["-bad.example.com", /not a valid part/],
    ["a..b", /empty parts|not a valid/],
    [`${"a".repeat(64)}.com`, /63 characters/],
    [`${"a.".repeat(127)}com`, /253 characters/],
    ["192.0.2.1", /IP address/],
    ["2001:db8::1", /IP address/],
  ])("refuses %j", (input, message) => {
    expect(() => normalizeDomain(input)).toThrow(DnsError);
    expect(() => normalizeDomain(input)).toThrow(message);
  });
});

describe("buildQuery", () => {
  it("writes an RFC 1035 question with ID 0, RD and AD", () => {
    expect(Buffer.from(buildQuery("example.com", "A")).toString("hex")).toBe(
      "0000012000010000000000000765" + "78616d706c6503636f6d0000010001",
    );
  });

  it("uses each record type's code", () => {
    const type = (t: Parameters<typeof buildQuery>[1]) => {
      const q = buildQuery("a.b", t);
      return (q[q.length - 4] << 8) | q[q.length - 3];
    };
    expect([
      type("A"),
      type("AAAA"),
      type("CNAME"),
      type("MX"),
      type("TXT"),
      type("NS"),
      type("SOA"),
      type("CAA"),
    ]).toEqual([1, 28, 5, 15, 16, 2, 6, 257]);
  });
});

describe("parseResponse: real answers, printed as dig prints them", () => {
  it("A", () => {
    const a = answer("cloudflare.com A");
    expect(a.rcodeName).toBe("NOERROR");
    expect(a.records.map((r) => [r.name, r.type, r.data])).toEqual([
      ["cloudflare.com.", "A", expect.stringMatching(/^104\.16\.\d+\.\d+$/)],
      ["cloudflare.com.", "A", expect.stringMatching(/^104\.16\.\d+\.\d+$/)],
    ]);
  });

  it("AAAA, compressed as RFC 5952 says", () => {
    const data = answer("cloudflare.com AAAA").records.map((r) => r.data);
    expect(data.length).toBeGreaterThan(0);
    for (const d of data) expect(d).toMatch(/^2606:4700::6810:8[45]e5$/);
  });

  it("MX", () => {
    expect(answer("google.com MX").records[0].data).toBe("10 smtp.google.com.");
  });

  it("SOA", () => {
    expect(answer("cloudflare.com SOA").records[0].data).toMatch(
      /^ns3\.cloudflare\.com\. dns\.cloudflare\.com\. \d+ 10000 2400 604800 300$/,
    );
  });

  it("CAA", () => {
    expect(answer("google.com CAA").records.map((r) => r.data)).toContain(
      '0 issue "pki.goog"',
    );
  });

  it("CNAME", () => {
    expect(answer("www.github.com CNAME").records[0]).toMatchObject({
      name: "www.github.com.",
      type: "CNAME",
      data: "github.com.",
    });
  });

  it("TXT and NS", () => {
    const txt = answer("cloudflare.com TXT").records;
    expect(txt.length).toBeGreaterThan(0);
    for (const r of txt) expect(r.data).toMatch(/^"/);
    expect(answer("cloudflare.com NS").records.map((r) => r.data)).toEqual(
      expect.arrayContaining([expect.stringMatching(/\.cloudflare\.com\.$/)]),
    );
  });

  it("NXDOMAIN, with what it means", () => {
    const a = answer("no-such-name.invalid A");
    expect(a.rcodeName).toBe("NXDOMAIN");
    expect(a.records).toEqual([]);
    expect(rcodeMessage(a, "no-such-name.invalid")).toBe(
      "no-such-name.invalid does not exist (NXDOMAIN).",
    );
  });
});

describe("parseResponse: what a resolver could send", () => {
  // Header: ID 0, flags, 1 question, n answers. Question: example.com A.
  const header = (flags: string, answers: number) =>
    `0000${flags}0001${answers.toString(16).padStart(4, "0")}00000000` +
    "076578616d706c6503636f6d0000010001";

  it("reports the AD flag as the resolver's DNSSEC claim", () => {
    expect(parseResponse(hex(header("81a0", 0))).authenticated).toBe(true);
    expect(parseResponse(hex(header("8180", 0))).authenticated).toBe(false);
  });

  it("escapes quotes, backslashes and control bytes in TXT", () => {
    const txt = "05 61 22 62 5c 07"; // a"b\<BEL>
    const a = parseResponse(
      hex(`${header("8180", 1)}c00c 0010 0001 0000003c 0006 ${txt}`),
    );
    expect(a.records[0].data).toBe('"a\\"b\\\\\\007"');
  });

  it("shows an unassigned type's bytes in RFC 3597 form", () => {
    // 65280 (0xff00) is in the private-use range: no library names it.
    const a = parseResponse(
      hex(`${header("8180", 1)}c00c ff00 0001 0000003c 0002 abcd`),
    );
    expect(a.records[0]).toMatchObject({
      type: "TYPE65280",
      data: "\\# 2 abcd",
    });
  });

  it.each([
    ["is cut short", `${header("8180", 1)}c00c 0001 0001 0000003c 0004 5db8`],
    ["has a pointer loop", `${header("8180", 1)}c02d 0001`],
    ["is a question", header("0100", 0)],
    ["is too short", "000081"],
  ])("refuses an answer that %s", (_, message) => {
    expect(() => parseResponse(hex(message))).toThrow(DnsError);
  });

  it("refuses a record whose stated length its data does not fill", () => {
    // An A record claiming 5 bytes: decoding reads 4, so the answer no
    // longer accounts for every byte, and every later record would shift.
    expect(() =>
      parseResponse(
        hex(`${header("8180", 1)}c00c 0001 0001 0000003c 0005 5db8d82201`),
      ),
    ).toThrow("The resolver's answer is not a valid DNS message.");
  });

  it("refuses a name whose pointer points at itself", () => {
    // Answer name at offset 29 points to 29.
    expect(() =>
      parseResponse(
        hex(`${header("8180", 1)}c01d 0001 0001 0000003c 0004 01020304`),
      ),
    ).toThrow("The resolver's answer is not a valid DNS message.");
  });
});

describe("wording", () => {
  it("names the resolver in every failure", () => {
    for (const code of [
      "http",
      "not-dns",
      "too-large",
      "timeout",
      "network",
    ] as const) {
      expect(
        dohFailureMessage({ ok: false, code, status: 503 }, "Google"),
      ).toMatch(/^Google/);
    }
  });

  it("copies records as dig-style lines", () => {
    expect(
      formatRecords([
        {
          name: "example.com.",
          type: "A",
          ttl: 300,
          data: "192.0.2.1",
          view: { kind: "text", value: "192.0.2.1" },
        },
      ]),
    ).toBe("example.com.\t300\tIN\tA\t192.0.2.1");
  });

  it("knows each resolver's URL", () => {
    expect(resolverUrl("google")).toBe("https://dns.google/dns-query");
  });
});

describe("records in parts, for reading", () => {
  it.each([
    [0, "0 s"],
    [45, "45 s"],
    [300, "5 min"],
    [3600, "1 h"],
    [5400, "1 h 30 min"],
    [86400, "1 day"],
    [604800, "7 days"],
    [90061, "1 day 1 h"],
  ])("TTL %i reads %s", (seconds, words) => {
    expect(formatTtl(seconds)).toBe(words);
  });

  it("adds exact seconds only when the words round them", () => {
    expect(formatTtlExact(26)).toBe("26 s");
    expect(formatTtlExact(900)).toBe("15 min (900 s)");
    expect(formatTtlExact(10000)).toBe("2 h 46 min (10,000 s)");
  });

  it.each([
    ["v=spf1 include:_spf.google.com ~all", "SPF"],
    ["v=DMARC1; p=reject; rua=mailto:d@example.com", "DMARC"],
    ["v=DKIM1; k=rsa; p=MIGf", "DKIM"],
    ["v=STSv1; id=2024", "MTA-STS"],
    ["v=TLSRPTv1; rua=mailto:t@example.com", "TLS-RPT"],
    ["v=BIMI1; l=https://example.com/logo.svg", "BIMI"],
    ["google-site-verification=abc123", "Verification"],
    ["facebook-domain-verification=xyz", "Verification"],
    ["MS=ms70274184", "Verification"],
    ["MS=E4A68B9AB2BB9670BCE15412F62916164C0B20BB", "Verification"],
    ["docusign=05958488-4752-4ef2-95eb-aa7ba8a3bd0e", "Verification"],
    ["globalsign-smime-dv=CDYX+XFHUw2wml6", "Verification"],
    ["hello world", null],
    ["v=spf10 nope", null],
  ])("labels %j as %s", (value, label) => {
    expect(txtKind(value)).toBe(label);
  });

  it("splits a real MX answer into priority and host", () => {
    expect(answer("google.com MX").records[0].view).toEqual({
      kind: "mx",
      priority: 10,
      host: "smtp.google.com.",
    });
  });

  it("splits a real CAA answer into its tag and value", () => {
    expect(answer("google.com CAA").records.map((r) => r.view)).toContainEqual({
      kind: "caa",
      tag: "issue",
      value: "pki.goog",
      critical: false,
    });
  });

  it("labels a real SOA answer's fields, the admin as an address", () => {
    const view = answer("cloudflare.com SOA").records[0].view;
    expect(view.kind).toBe("soa");
    const fields = view.kind === "soa" ? view.fields : [];
    expect(fields.map((f) => f.label)).toEqual([
      "Primary name server",
      "Admin contact",
      "Serial",
      "Refresh",
      "Retry",
      "Expire",
      "Negative-answer TTL",
    ]);
    expect(fields[0].value).toBe("ns3.cloudflare.com.");
    expect(fields[1].value).toBe("dns@cloudflare.com");
    expect(fields[3].value).toBe("2 h 46 min (10,000 s)");
  });

  it("joins a TXT record's strings and labels it, keeping dig's form for Copy", () => {
    // Two strings, as long SPF records are split.
    const txt = "09 763d73706631206970 05 202d616c6c";
    const header =
      "0000818000010001000000000765" + "78616d706c6503636f6d0000100001";
    const a = parseResponse(
      hex(`${header}c00c 0010 0001 0000003c 0010 ${txt}`),
    );
    expect(a.records[0].view).toEqual({
      kind: "txt",
      label: "SPF",
      value: "v=spf1 ip -all",
    });
    expect(a.records[0].data).toBe('"v=spf1 ip" " -all"');
  });

  it("keeps other types as dig prints them", () => {
    expect(answer("cloudflare.com A").records[0].view).toEqual({
      kind: "text",
      value: answer("cloudflare.com A").records[0].data,
    });
  });
});
