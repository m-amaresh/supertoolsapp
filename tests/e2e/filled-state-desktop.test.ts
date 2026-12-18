import { describe, expect, it } from "vitest";

import {
  chooseMode,
  DRIVABLE,
  fill,
  useFilledState,
} from "./filled-state-setup";

/**
 * Desktop guards on a filled tool: one Copy per region, a second result is
 * announced, and manual tools move focus to their result.
 *
 * One of three files split from the filled-state guards so they can run in
 * parallel. Shared setup and rationale live in filled-state-setup.ts.
 */

describe("filled-state guards (desktop)", () => {
  const s = useFilledState("desktop");

  // --- one Copy per copyable region -------------------------------------
  it.each(DRIVABLE)(
    "$name renders no duplicate Copy button",
    async (f) => {
      await s.page().goto(`${s.baseUrl()}${f.route}`, {
        waitUntil: "networkidle",
      });
      await fill(s.page(), f);

      const labels = await s.page().evaluate(() =>
        [...document.querySelectorAll('[data-slot="card"] button')]
          .filter((b) => /^(Copy|Copied)$/.test(b.textContent?.trim() ?? ""))
          .map((b) => {
            // Identify the region a Copy belongs to by its row, so two Copies
            // for two different outputs stay legal. A field header keeps its
            // actions in their own wrapper, so its row is the whole header,
            // label included.
            const row =
              b.closest('[data-slot="field-header"]') ?? b.parentElement;
            return (row?.textContent ?? "").replace(/\s+/g, " ").trim();
          }),
      );
      const dupes = labels.filter((l, i) => labels.indexOf(l) !== i);
      expect(dupes, `${f.name}: duplicate Copy in the same row`).toEqual([]);
    },
    45_000,
  );

  // --- a second, different result is announced --------------------------
  it.each(DRIVABLE.filter((f) => f.refill && !f.action))(
    "$name announces a second, different result",
    async (f) => {
      await s.page().goto(`${s.baseUrl()}${f.route}`, {
        waitUntil: "networkidle",
      });
      const target = f.selector ?? "textarea, input[type=text]";
      await chooseMode(s.page(), f);
      for (const pre of f.prefill ?? []) {
        await s.page().locator(pre.selector).fill(pre.value);
      }

      await s
        .page()
        .locator(target)
        .first()
        .fill(f.fill ?? "");
      await s.page().waitForTimeout(900);
      await s.page().evaluate(() => {
        const region = document.querySelector("[aria-live]");
        // biome-ignore lint/suspicious/noExplicitAny: test-only bridge
        (window as any).__mutations = 0;
        if (!region) return;
        new MutationObserver(() => {
          // biome-ignore lint/suspicious/noExplicitAny: test-only bridge
          (window as any).__mutations++;
        }).observe(region, {
          childList: true,
          characterData: true,
          subtree: true,
        });
      });

      await s
        .page()
        .locator(target)
        .first()
        .fill(f.refill ?? "");
      await s.page().waitForTimeout(1100);

      const mutations = await s.page().evaluate(
        // biome-ignore lint/suspicious/noExplicitAny: test-only bridge
        () => (window as any).__mutations as number,
      );
      expect(
        mutations,
        `${f.name}: the live region did not change for a different result, ` +
          `so a screen reader announces nothing. Pass a change token to useAnnouncement.`,
      ).toBeGreaterThan(0);
    },
    45_000,
  );

  // --- manual tools move focus to their result --------------------------
  it.each(DRIVABLE.filter((f) => f.action))(
    "$name moves focus to the result after $action",
    async (f) => {
      await s.page().goto(`${s.baseUrl()}${f.route}`, {
        waitUntil: "networkidle",
      });
      // Must drive the tool to a real result first: clicking the action on an
      // empty tool only produces an error, and there is nothing to focus.
      await fill(s.page(), f);
      await s.page().waitForTimeout(400);

      // Asserting merely "not a button" would pass on <body>, which is what
      // focus falls back to when nothing is focused at all.
      const focused = await s.page().evaluate(() => {
        const a = document.activeElement as HTMLElement | null;
        if (!a || a === document.body)
          return { tag: "body", inCard: false, name: "" };
        return {
          tag: a.tagName.toLowerCase(),
          inCard: Boolean(a.closest('[data-slot="card"]')),
          name: (a.getAttribute("aria-label") ?? a.textContent ?? "").trim(),
        };
      });
      if (f.focusTarget) {
        // The result is hidden until revealed: focus belongs on the one
        // button that reveals it, and on no other.
        expect(
          focused,
          `${f.name}: focus must land on "${f.focusTarget}" in the card`,
        ).toEqual({ tag: "button", inCard: true, name: f.focusTarget });
        return;
      }
      expect(
        focused,
        `${f.name}: focus must land on the result inside the card, not stay on ` +
          `the button and not fall back to <body>`,
      ).toEqual({ tag: focused.tag, inCard: true, name: focused.name });
      expect(focused.tag, `${f.name}: focus stayed on the action`).not.toBe(
        "button",
      );
    },
    45_000,
  );
  // --- status alerts keep their distance from the tool body ------------
  it.each(DRIVABLE)(
    "$name keeps a gap between its status alerts and the tool body",
    async (f) => {
      await s.page().goto(`${s.baseUrl()}${f.route}`, {
        waitUntil: "networkidle",
      });
      await fill(s.page(), f);

      // The space between the status stack and the first field, label or
      // button below it. ToolBody's padding provides it for every tool; it
      // once vanished whenever an alert showed, so the alert touched the
      // run button (UUID, Password, Lorem, ML-KEM). Most tools show no
      // alert once filled, so a stand-in alert is added for the measurement
      // and removed again: the layout rule, not the tool, is under test.
      const gap = await s.page().evaluate(() => {
        const stack = document.querySelector<HTMLElement>(
          '[data-slot="card"] [data-slot="tool-status-stack"]',
        );
        if (!stack) return null;
        let standIn: HTMLElement | null = null;
        if (stack.getBoundingClientRect().height === 0) {
          standIn = document.createElement("div");
          standIn.style.height = "40px";
          stack.append(standIn);
        }
        const bottom = stack.getBoundingClientRect().bottom;
        let top = Number.POSITIVE_INFINITY;
        for (
          let sibling = stack.nextElementSibling;
          sibling;
          sibling = sibling.nextElementSibling
        ) {
          for (const el of sibling.querySelectorAll<HTMLElement>(
            'button, textarea, input, select, label, p, [role=radio], [data-slot="field-header"]',
          )) {
            const rect = el.getBoundingClientRect();
            if (rect.height > 1) top = Math.min(top, rect.top);
          }
        }
        standIn?.remove();
        return Number.isFinite(top) ? top - bottom : null;
      });
      expect(gap, `${f.name}: no status stack above a tool body`).not.toBe(
        null,
      );
      expect(
        gap,
        `${f.name}: a status alert sits ${gap}px from the tool body`,
      ).toBeGreaterThanOrEqual(12);
    },
    45_000,
  );
});
