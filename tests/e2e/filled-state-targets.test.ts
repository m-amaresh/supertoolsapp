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
    "$route has no target under 24px",
    async (f) => {
      await s.page().goto(`${s.baseUrl()}${f.route}`, {
        waitUntil: "networkidle",
      });
      await fill(s.page(), f);

      const small = await s.page().evaluate(() => {
        // Deliberately includes tabIndex=-1: excluding it is what hid the hash
        // tooltip badges, which were 34x16 and keyboard-unreachable.
        // Bare <label> is excluded: it is a convenience target beside a
        // control that is itself large enough. tooltip triggers are included
        // explicitly, because excluding tabIndex=-1 is what hid the 34x16
        // hash badges from the original probe.
        const sel =
          'button,a[href],input,select,textarea,[role=radio],[role=button],[data-slot="tooltip-trigger"]';
        const out: string[] = [];
        for (const el of document.querySelectorAll<HTMLElement>(
          `[data-slot="card"] ${sel}`,
        )) {
          const b = el.getBoundingClientRect();
          if (b.width === 0 || b.height === 0) continue;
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
        return out;
      });
      expect(small, `${f.route}: targets under 24x24 (WCAG 2.5.8)`).toEqual([]);
    },
    45_000,
  );
});
