import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/**
 * The privacy promise is "tool input never leaves the browser". Directory
 * searches are the exception: they sit in the address (?q=) and reach this
 * site with the requests that follow. Both the public privacy page and
 * docs/privacy.md must keep saying so, or the promise reads wider than it is.
 */
const read = (path: string) => readFileSync(path, "utf8").replace(/\s+/g, " ");

describe("privacy copy discloses where directory searches go", () => {
  it("the privacy page says searches reach this site and tool input never does", () => {
    const page = read("src/app/privacy/page.tsx");
    expect(page).toMatch(/Directory searches appear in the address bar/);
    expect(page).toMatch(/are sent to this site with the page requests/);
    expect(page).toMatch(/Tool input never is\./);
  });

  it("docs/privacy.md says the same", () => {
    const doc = read("docs/privacy.md");
    expect(doc).toMatch(/directory search on the home page is not tool input/);
    expect(doc).toMatch(/reaches this site with the page requests that follow/);
  });
});
