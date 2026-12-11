import { describe, expect, it } from "vitest";

import { DRIVABLE, fill, useFilledState } from "./filled-state-setup";

/**
 * Nothing overflows the card at 375px once a tool has a result.
 *
 * One of three files split from the filled-state guards so they can run in
 * parallel. Shared setup and rationale live in filled-state-setup.ts.
 */

describe("filled-state guards (375px fit)", () => {
  const s = useFilledState("mobile");

  // --- nothing overflows the card at 375px ------------------------------
  it.each(DRIVABLE)(
    "$route fits 375px when filled",
    async (f) => {
      await s.page().goto(`${s.baseUrl()}${f.route}`, {
        waitUntil: "networkidle",
      });
      await fill(s.page(), f);

      const overflow = await s.page().evaluate(() => {
        const card = document.querySelector('[data-slot="card"]');
        if (!card) return [];
        const out: string[] = [];
        for (const el of card.querySelectorAll<HTMLElement>("*")) {
          if (el.scrollWidth > el.clientWidth + 1 && el.clientWidth > 0) {
            const cs = getComputedStyle(el);
            // Clipped or scrolled by design: sr-only live regions are a 1px
            // box, `truncate` ellipsises on purpose, and code blocks scroll.
            if (cs.overflowX === "auto" || cs.overflowX === "scroll") continue;
            if (cs.textOverflow === "ellipsis") continue;
            if (el.classList.contains("sr-only")) continue;
            if (el.tagName === "TEXTAREA" || el.tagName === "PRE") continue;
            out.push(
              `${el.tagName.toLowerCase()}.${String(el.className).split(" ")[0]} ` +
                `(${el.scrollWidth} > ${el.clientWidth})`,
            );
          }
        }
        return out;
      });
      expect(overflow, `${f.route}: content wider than its container`).toEqual(
        [],
      );
    },
    45_000,
  );
});
