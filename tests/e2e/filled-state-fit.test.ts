import { describe, expect, it } from "vitest";

import { DRIVABLE, fill, useFilledState } from "./filled-state-setup";

/**
 * Nothing overflows the card at narrow phone widths once a tool has a result.
 *
 * One of three files split from the filled-state guards so they can run in
 * parallel. Shared setup and rationale live in filled-state-setup.ts.
 */

describe("filled-state guards (phone widths)", () => {
  const s = useFilledState("mobile");

  it.each(DRIVABLE)(
    "$name fits narrow phones when filled",
    async (f) => {
      await s.page().setViewportSize({ width: 375, height: 812 });
      await s.page().goto(`${s.baseUrl()}${f.route}`, {
        waitUntil: "networkidle",
      });
      await fill(s.page(), f);

      for (const width of [375, 360, 320]) {
        await s.page().setViewportSize({ width, height: 812 });
        const overflow = await s.page().evaluate(() => {
          // A missing or collapsed card must fail, not pass with nothing
          // to measure.
          const card = document.querySelector('[data-slot="card"]');
          if (!card) return ["no tool card on the page"];
          const box = card.getBoundingClientRect();
          if (box.width === 0 || box.height === 0) {
            return ["the tool card is not visible"];
          }
          const out: string[] = [];
          for (const el of card.querySelectorAll<HTMLElement>("*")) {
            if (el.scrollWidth > el.clientWidth + 1 && el.clientWidth > 0) {
              const cs = getComputedStyle(el);
              // Clipped or scrolled by design: sr-only live regions are a 1px
              // box, `truncate` ellipsises on purpose, and code blocks scroll.
              if (cs.overflowX === "auto" || cs.overflowX === "scroll")
                continue;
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
        expect(
          overflow,
          `${f.name} at ${width}px: content wider than its container`,
        ).toEqual([]);
      }
    },
    45_000,
  );
});
