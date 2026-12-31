import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { CREDIT_GROUPS, PAUL_MILLER_CREDITS } from "./credits";

const credits = [
  ...PAUL_MILLER_CREDITS,
  ...CREDIT_GROUPS.flatMap((group) => group.credits),
];

describe("credits", () => {
  it("thanks every runtime dependency once, and nothing that is gone", () => {
    const { dependencies } = JSON.parse(
      readFileSync(join(import.meta.dirname, "../../package.json"), "utf8"),
    ) as { dependencies: Record<string, string> };
    const credited = credits.flatMap((credit) => credit.packages ?? []);
    expect(credited.toSorted()).toEqual(Object.keys(dependencies).toSorted());
  });

  it("links over https, with unique names and no version numbers", () => {
    expect(new Set(credits.map((c) => c.name)).size).toBe(credits.length);
    for (const { name, url, use } of credits) {
      expect(url, name).toMatch(/^https:\/\//);
      expect(`${name} ${use}`, name).not.toMatch(/\bv?\d+\.\d+/);
    }
  });
});
