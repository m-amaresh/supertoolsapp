import { describe, expect, it } from "vitest";

import { DRIVABLE, fill, useFilledState } from "./filled-state-setup";

/**
 * Every interactive target in a filled tool clears 24px at 375px.
 *
 * One of three files split from the filled-state guards so they can run in
 * parallel. Shared setup and rationale live in filled-state-setup.ts.
 */

describe("filled-state guards (24px targets)", () => {
  const s = useFilledState("mobile");

  // --- every interactive target clears 24px -----------------------------
  it.each(DRIVABLE)(
    "$name has no target under 24px",
    async (f) => {
      await s.page().goto(`${s.baseUrl()}${f.route}`, {
        waitUntil: "networkidle",
      });
      await fill(s.page(), f);

      const result = await s.page().evaluate(() => {
        // Deliberately includes tabIndex=-1: excluding it is what hid the hash
        // tooltip badges, which were 34x16 and keyboard-unreachable.
        // Bare <label> is excluded: it is a convenience target beside a
        // control that is itself large enough. tooltip triggers are included
        // explicitly, because excluding tabIndex=-1 is what hid the 34x16
        // hash badges from the original probe.
        const sel =
          'button,a[href],input,select,textarea,[role=radio],[role=button],[data-slot="tooltip-trigger"]';
        const card = document.querySelector('[data-slot="card"]');
        if (!card) return { small: ["no tool card on the page"], checked: 0 };
        const out: string[] = [];
        let checked = 0;
        // :is() scopes every selector in the list to the card; a plain
        // comma list would scope only the first.
        for (const el of document.querySelectorAll<HTMLElement>(
          `[data-slot="card"] :is(${sel})`,
        )) {
          const b = el.getBoundingClientRect();
          if (b.width === 0 || b.height === 0) continue;
          checked++;
          const pb = getComputedStyle(el, "::before");
          let w = b.width;
          let h = b.height;
          if (
            pb.content &&
            pb.content !== "none" &&
            pb.position === "absolute"
          ) {
            w = Math.max(w, Number.parseFloat(pb.width) || 0);
            h = Math.max(h, Number.parseFloat(pb.height) || 0);
          }
          if (w < 24 || h < 24) {
            out.push(
              `${Math.round(w)}x${Math.round(h)} ${el.tagName.toLowerCase()} ` +
                `"${(el.textContent || el.getAttribute("aria-label") || "").trim().slice(0, 24)}"`,
            );
          }
        }
        return { small: out, checked };
      });
      expect(
        result.checked,
        `${f.name}: no visible target in the tool card to measure`,
      ).toBeGreaterThan(0);
      expect(
        result.small,
        `${f.name}: targets under 24x24 (WCAG 2.5.8)`,
      ).toEqual([]);
    },
    45_000,
  );

  it("/thanks has no link under 24px", async () => {
    await s.page().goto(`${s.baseUrl()}/thanks`, { waitUntil: "networkidle" });
    const links = await s
      .page()
      .locator("article a[href]")
      .evaluateAll((all) =>
        all.map((link) => {
          const { width, height } = link.getBoundingClientRect();
          return { name: link.textContent, width, height };
        }),
      );
    expect(links.length).toBeGreaterThan(20);
    expect(links.filter((l) => l.width < 24 || l.height < 24)).toEqual([]);
  });
});
