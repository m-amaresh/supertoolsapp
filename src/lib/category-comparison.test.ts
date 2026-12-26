import { describe, expect, it } from "vitest";
import { categoryComparison } from "./category-comparison";
import { crc32FromBytes } from "./crc32";
import { generateAllHashesFromBytes } from "./hash";
import { type SidebarToolCategory, toolCategories } from "./tools";
import { generateUuid } from "./uuid";

/** A table's rows, keyed by their first cell. */
function rows(category: SidebarToolCategory, table = 0) {
  return Object.fromEntries(
    categoryComparison(category).tables[table].rows.map(([name, ...cells]) => [
      name,
      cells,
    ]),
  );
}

describe("categoryComparison", () => {
  it.each(toolCategories.map((c) => c.name))("is complete for %s", (name) => {
    const { heading, intro, tables, note } = categoryComparison(name);
    for (const copy of [heading, intro, note]) {
      expect(copy.trim()).not.toBe("");
    }
    expect(tables.length).toBeGreaterThan(0);
    // Titles are React keys, and captions tell the tables apart.
    expect(new Set(tables.map((t) => t.title)).size).toBe(tables.length);
    expect(new Set(tables.map((t) => t.caption)).size).toBe(tables.length);
    for (const { columns, rows } of tables) {
      expect(new Set(columns.map((c) => c.label)).size).toBe(columns.length);
      expect(new Set(rows.map((r) => r[0])).size).toBe(rows.length);
      for (const row of rows) {
        expect(row).toHaveLength(columns.length);
        for (const cell of row) expect(cell).not.toMatch(/^$|NaN|undefined/);
      }
    }
  });

  it("gives the generators' lengths and random bits", () => {
    const table = rows("Generators");
    expect(table["UUID v4"].slice(0, 2)).toEqual(["36 characters", "122"]);
    expect(generateUuid()).toHaveLength(36);
    expect(table["UUID v7"].slice(0, 2)).toEqual(["36 characters", "74"]);
    expect(table["Nano ID"].slice(0, 2)).toEqual(["21 characters", "126"]);
    expect(table.Passphrase.slice(0, 2)).toEqual(["6 words", "77"]);
    expect(Number(table.Password[1])).toBeGreaterThan(110);
  });

  it("gives each encoding's size for 32 bytes", () => {
    const table = rows("Encode / Decode");
    expect(Object.values(table).map((cells) => cells[1])).toEqual([
      "64",
      "56",
      "44",
      "44",
      "43",
    ]);
  });

  it("gives the hash sizes the tools produce", async () => {
    const bytes = new TextEncoder().encode("abc");
    const digests: Record<string, string> = {
      CRC32: (crc32FromBytes(bytes) >>> 0).toString(16).padStart(8, "0"),
      ...(await generateAllHashesFromBytes(bytes)),
    };
    const table = rows("Crypto");
    expect(Object.keys(table)).toEqual(Object.keys(digests));
    for (const [name, digest] of Object.entries(digests)) {
      expect(table[name].slice(0, 2), name).toEqual([
        String(digest.length * 4),
        String(digest.length),
      ]);
    }
  });

  it("gives subnet sizes, /31 and /32 included", () => {
    const table = rows("Network");
    expect(table["/8"].slice(0, 3)).toEqual([
      "255.0.0.0",
      "16,777,216",
      "16,777,214",
    ]);
    expect(table["/24"].slice(0, 3)).toEqual(["255.255.255.0", "256", "254"]);
    expect(table["/31"].slice(1, 3)).toEqual(["2", "2"]);
    expect(table["/32"].slice(1, 3)).toEqual(["1", "1"]);
  });

  it("gives PDF image quality and page sizes in pixels", () => {
    expect(rows("PDF").Balanced[0]).toContain("quality 75");
    expect(rows("PDF").Strong[0]).toContain("quality 50");
    const images = rows("PDF", 1);
    expect(images["72 DPI"].slice(0, 2)).toEqual(["595 × 841", "612 × 792"]);
    expect(images["300 DPI"].slice(0, 2)).toEqual([
      "2,480 × 3,507",
      "2,550 × 3,300",
    ]);
  });

  it("writes one name and one moment in each style", () => {
    expect(Object.values(rows("Text")).map((cells) => cells[0])).toEqual([
      "userAccountId",
      "UserAccountId",
      "user_account_id",
      "user-account-id",
      "USER_ACCOUNT_ID",
      "User Account Id",
    ]);
    expect(Object.values(rows("Time")).map((cells) => cells[0])).toEqual([
      "1767259800",
      "1767259800000",
      "2026-01-01T09:30:00.000Z",
      "Thu, 01 Jan 2026 09:30:00 GMT",
    ]);
  });
});
