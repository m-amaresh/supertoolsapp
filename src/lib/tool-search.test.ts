import { describe, expect, it } from "vitest";
import { aliasRoutes, normalizeSearchText, searchTools } from "./tool-search";
import { homeTools as tools } from "./tools";

const top = (query: string) => searchTools(tools, query)[0]?.href;

describe("normalizeSearchText", () => {
  it("treats spelling and punctuation variants as one term", () => {
    expect(normalizeSearchText("SHA-256")).toBe("sha256");
    expect(normalizeSearchText("sha 256")).toBe("sha256");
    expect(normalizeSearchText("Base 64")).toBe("base64");
    expect(normalizeSearchText("  url_decode ")).toBe("url decode");
    expect(normalizeSearchText("Colòur")).toBe("colour");
  });
});

describe("searchTools", () => {
  // Each of these returned nothing, or the wrong tool first, in review.
  it.each([
    ["sha256", "/tools/encode/hash"],
    ["SHA-256", "/tools/encode/hash"],
    ["pdf unlock", "/tools/pdf/unlock"],
    ["base 64", "/tools/encode/base64"],
    ["url decode", "/tools/encode/url"],
    ["urlencode", "/tools/encode/url"],
    ["md5", "/tools/encode/hash"],
    ["epoch", "/tools/time/timestamp"],
    ["subnet", "/tools/network/cidr"],
    ["nslookup", "/tools/network/dns"],
    ["mx record", "/tools/network/dns"],
    ["dig", "/tools/network/dns"],
    ["dmarc", "/tools/network/dns"],
    ["guid", "/tools/ids/uuid"],
    ["uuid v7", "/tools/ids/uuid"],
    ["uuidv7", "/tools/ids/uuid"],
    ["nanoid", "/tools/ids/uuid"],
    ["passphrase", "/tools/ids/password"],
    ["diceware", "/tools/ids/password"],
    ["contrast checker", "/tools/data/color"],
    ["reorder pdf", "/tools/pdf/organize"],
    ["pdf to txt", "/tools/pdf/to-text"],
    ["flatten form", "/tools/pdf/flatten"],
    ["compare pdf", "/tools/pdf/compare"],
    ["sql", "/tools/data/sql"],
    ["json to typescript", "/tools/data/json-to-ts"],
    ["typescript interface", "/tools/data/json-to-ts"],
    ["dedupe", "/tools/text/lines"],
    ["word count", "/tools/text/count"],
    ["page numbers", "/tools/pdf/page-numbers"],
    ["watermark", "/tools/pdf/watermark"],
    ["2fa", "/tools/encode/totp"],
    ["totp", "/tools/encode/totp"],
    ["timezone", "/tools/time/timezone"],
    ["days between dates", "/tools/time/date-diff"],
    ["wcag", "/tools/data/color"],
    ["json", "/tools/data/json"],
    ["merge pdf", "/tools/pdf/merge"],
    ["x509", "/tools/encode/tls-cert"],
    ["kyber", "/tools/pqc/ml-kem-keygen"],
    ["post-quantum key", "/tools/pqc/ml-kem-keygen"],
    ["ml-kem key pair", "/tools/pqc/ml-kem-keygen"],
    ["decapsulate", "/tools/pqc/ml-kem-encapsulation"],
    ["ml-kem shared secret", "/tools/pqc/ml-kem-encapsulation"],
    ["key exchange", "/tools/pqc/ml-kem-key-exchange"],
    ["alice and bob", "/tools/pqc/ml-kem-key-exchange"],
    ["dilithium", "/tools/pqc/ml-dsa-keygen"],
    ["sphincs", "/tools/pqc/ml-dsa-keygen"],
    ["ml-dsa key pair", "/tools/pqc/ml-dsa-keygen"],
    ["ml-dsa verify", "/tools/pqc/sign-verify"],
    ["dilithium signature", "/tools/pqc/sign-verify"],
    ["xwing", "/tools/pqc/x-wing"],
    ["hybrid kem", "/tools/pqc/x-wing"],
    ["asn1", "/tools/encode/asn1"],
    ["der decoder", "/tools/encode/asn1"],
    ["acvp", "/tools/pqc/acvp-validator"],
    ["nist test vectors", "/tools/pqc/acvp-validator"],
  ])("ranks %s to %s first", (query, href) => {
    expect(top(query)).toBe(href);
  });

  it("requires every word to match", () => {
    expect(searchTools(tools, "pdf sha256")).toEqual([]);
  });

  it("returns every tool for an empty query", () => {
    expect(searchTools(tools, "  ")).toHaveLength(tools.length);
  });

  it("only keys aliases to real routes", () => {
    const hrefs = new Set(tools.map((tool) => tool.href));
    for (const route of aliasRoutes) expect(hrefs).toContain(route);
  });
});
