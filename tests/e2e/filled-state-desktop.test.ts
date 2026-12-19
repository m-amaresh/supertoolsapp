import { describe, expect, it } from "vitest";

import {
  chooseMode,
  DRIVABLE,
  fill,
  useFilledState,
} from "./filled-state-setup";

/**
 * Desktop guards on a filled tool: one Copy per region, and a second result
 * is announced. Focus after a manual run and status-alert spacing are in
 * filled-state-desktop-results.test.ts, so the two run in parallel.
 * Shared setup and rationale live in filled-state-setup.ts.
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
});
