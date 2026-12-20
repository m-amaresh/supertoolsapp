import { describe, expect, it, vi } from "vitest";
import { decodeJwt, msUntilExpiryChange } from "./jwt";

const b64url = (value: unknown) =>
  Buffer.from(JSON.stringify(value)).toString("base64url");
const token = (header: unknown, payload: unknown) =>
  `${b64url(header)}.${b64url(payload)}.sig`;

describe("decodeJwt", () => {
  it("decodes header, payload and NumericDate claims", () => {
    const result = decodeJwt(
      `Bearer ${token({ alg: "HS256" }, { sub: "1", iat: 1_700_000_000 })}`,
    );
    expect(result.error).toBeNull();
    expect(result.decoded?.header.alg).toBe("HS256");
    expect(result.issuedAt?.toISOString()).toBe("2023-11-14T22:13:20.000Z");
  });

  it.each([null, [], 42, "text"])(
    "rejects a payload that is %j instead of an object",
    (payload) => {
      const result = decodeJwt(token({ alg: "HS256" }, payload));
      expect(result.decoded).toBeNull();
      expect(result.error).toBe("Failed to decode JWT payload");
    },
  );

  it("rejects a null header", () => {
    const result = decodeJwt(token(null, {}));
    expect(result.decoded).toBeNull();
    expect(result.error).toBe("Failed to decode JWT header");
  });

  it("ignores NumericDate claims a Date cannot represent", () => {
    const result = decodeJwt(token({ alg: "none" }, { exp: 1e20, iat: 1e20 }));
    expect(result.error).toBeNull();
    expect(result.expiresAt).toBeNull();
    expect(result.isExpired).toBeNull();
    expect(result.issuedAt).toBeNull();
  });
});

describe("decodeJwt: display keeps the token's own numbers", () => {
  const raw = (header: string, payload: string) =>
    `${Buffer.from(header).toString("base64url")}.${Buffer.from(payload).toString("base64url")}.sig`;

  it("shows large and precise numbers as written", () => {
    const result = decodeJwt(
      raw('{"alg":"HS256"}', '{"id":9007199254740993,"n":1e400,"a":1.10}'),
    );
    expect(result.error).toBeNull();
    expect(result.decoded?.payloadRaw).toBe(
      '{\n  "id": 9007199254740993,\n  "n": 1e400,\n  "a": 1.10\n}',
    );
  });

  it("still reads typed claims as numbers", () => {
    const result = decodeJwt(raw('{"alg":"none"}', '{"exp":1700000000.0}'));
    expect(result.expiresAt?.toISOString()).toBe("2023-11-14T22:13:20.000Z");
  });
});

describe("decodeJwt: deeply nested claims", () => {
  const deep = (levels: number) =>
    `${"[".repeat(levels)}1${"]".repeat(levels)}`;
  const raw = (header: string, payload: string) =>
    `${Buffer.from(header).toString("base64url")}.${Buffer.from(payload).toString("base64url")}.sig`;

  it("reports a deep payload as an error instead of throwing", () => {
    const token = raw("{}", `{"a":${deep(10_000)}}`);
    expect(token.length).toBeLessThan(30_000);
    const result = decodeJwt(token);
    expect(result.decoded).toBeNull();
    expect(result.error).toBe(
      "Failed to decode JWT payload: nesting exceeds 256 levels.",
    );
  });

  it("reports nesting past 256 levels that does not overflow the stack", () => {
    const result = decodeJwt(raw("{}", `{"a":${deep(300)}}`));
    expect(result.error).toBe(
      "Failed to decode JWT payload: nesting exceeds 256 levels.",
    );
  });

  it("reports a deep header the same way", () => {
    const result = decodeJwt(raw(`{"a":${deep(10_000)}}`, "{}"));
    expect(result.decoded).toBeNull();
    expect(result.error).toBe(
      "Failed to decode JWT header: nesting exceeds 256 levels.",
    );
  });

  it("reports Firefox's stack overflow, an InternalError, the same way", async () => {
    // Firefox throws InternalError ("too much recursion"), not RangeError,
    // when the number-preserving parse recurses too deep; Node cannot, so
    // the parse is made to throw it in a fresh copy of the module.
    class InternalError extends Error {}
    vi.resetModules();
    vi.doMock("./json", async (load) => ({
      ...(await load<typeof import("./json")>()),
      parseJsonPreservingNumbers: () => {
        throw new InternalError("too much recursion");
      },
    }));
    try {
      const fresh = await import("./jwt");
      const result = fresh.decodeJwt(raw("{}", `{"a":${deep(10_000)}}`));
      expect(result.decoded).toBeNull();
      expect(result.error).toBe(
        "Failed to decode JWT header: nesting exceeds 256 levels.",
      );
    } finally {
      vi.doUnmock("./json");
      vi.resetModules();
    }
  });
});

describe("decodeJwt: expiry", () => {
  const at = (exp: number) =>
    `${Buffer.from('{"alg":"none"}').toString("base64url")}.${Buffer.from(JSON.stringify({ exp })).toString("base64url")}.sig`;

  it("treats the expiration instant itself as expired (RFC 7519 §4.1.4)", () => {
    const now = 1_700_000_000_000;
    expect(decodeJwt(at(now / 1000), now).isExpired).toBe(true);
    expect(decodeJwt(at(now / 1000 + 1), now).isExpired).toBe(false);
  });
});

describe("msUntilExpiryChange", () => {
  it("counts down to the expiration instant, and is null after it", () => {
    const expiresAt = new Date(10_000);
    expect(msUntilExpiryChange(expiresAt, 7_500)).toBe(2_500);
    expect(msUntilExpiryChange(expiresAt, 10_000)).toBeNull();
    expect(msUntilExpiryChange(null, 0)).toBeNull();
  });

  it("caps the wait so a timer never overflows", () => {
    expect(msUntilExpiryChange(new Date(8.64e15), 0)).toBe(2_147_483_647);
  });
});
