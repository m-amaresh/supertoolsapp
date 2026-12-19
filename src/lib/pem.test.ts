import { describe, expect, it } from "vitest";
import { decodePemBody, PemError, pemBlocks } from "./pem";

const der = Uint8Array.from({ length: 70 }, (_, i) => (i * 37 + 11) % 256);
const b64 = Buffer.from(der).toString("base64");
const wrap = (text: string, width = 64) =>
  text.match(new RegExp(`.{1,${width}}`, "g"))?.join("\n") ?? "";
const block = (label: string, body: string, eol = "\n") =>
  `-----BEGIN ${label}-----${eol}${body.split("\n").join(eol)}${eol}-----END ${label}-----`;

describe("pemBlocks", () => {
  it("finds every block with its label, in order", () => {
    const text = `junk before\n${block("CERTIFICATE", wrap(b64))}\nbetween\n${block("PRIVATE KEY", b64)}\n`;
    const blocks = pemBlocks(text);
    expect(blocks.map((b) => b.label)).toEqual(["CERTIFICATE", "PRIVATE KEY"]);
    expect(blocks.map((b) => decodePemBody(b.body, b.label))).toEqual([
      der,
      der,
    ]);
  });

  it("needs END to name the same label as BEGIN", () => {
    expect(
      pemBlocks(
        `-----BEGIN CERTIFICATE-----\n${b64}\n-----END PRIVATE KEY-----`,
      ),
    ).toEqual([]);
  });

  it("drops RFC 1421 headers before the Base64", () => {
    const text = block(
      "RSA PRIVATE KEY",
      `Proc-Type: 4,ENCRYPTED\nDEK-Info: AES-128-CBC,00112233445566778899AABBCCDDEEFF\n\n${wrap(b64)}`,
    );
    const [only] = pemBlocks(text);
    expect(decodePemBody(only.body, only.label)).toEqual(der);
  });
});

describe("decodePemBody", () => {
  it.each([
    ["LF, 64-column lines", block("X", wrap(b64))],
    ["CRLF line endings", block("X", wrap(b64), "\r\n")],
    ["one long line", block("X", b64)],
    [
      "indented lines and trailing spaces",
      block(
        "X",
        wrap(b64, 40)
          .split("\n")
          .map((l) => `   ${l}  `)
          .join("\n"),
      ),
    ],
    ["tabs", block("X", wrap(b64).split("\n").join("\n\t"))],
  ])("reads %s", (_, text) => {
    const [only] = pemBlocks(text);
    expect(decodePemBody(only.body, "X")).toEqual(der);
  });

  it("accepts what atob accepts, and refuses what it refuses", () => {
    const bodies = [
      "YQ==",
      "YQ",
      "YWI=",
      "YWI",
      "YWJj",
      " Y W J j ",
      "Y",
      "YQ=",
      "Y===",
      "YQ==YQ==",
      "=YQ=",
      "YW-j",
      "YW_j",
      "YW!j",
      "",
    ];
    for (const body of bodies) {
      let viaAtob: Uint8Array | null = null;
      try {
        viaAtob = Uint8Array.from(atob(body), (c) => c.charCodeAt(0));
      } catch {
        viaAtob = null;
      }
      if (viaAtob === null || viaAtob.length === 0) {
        expect(() => decodePemBody(body, "X"), JSON.stringify(body)).toThrow(
          PemError,
        );
      } else {
        expect(decodePemBody(body, "X"), JSON.stringify(body)).toEqual(viaAtob);
      }
    }
  });

  it("names the block in its errors", () => {
    expect(() => decodePemBody("YW!j", "PRIVATE KEY")).toThrow(
      "The PRIVATE KEY block is not valid Base64.",
    );
    expect(() => decodePemBody("  \n ", "CERTIFICATE")).toThrow(
      "The CERTIFICATE block is empty.",
    );
  });
});
