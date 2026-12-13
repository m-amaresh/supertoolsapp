import { afterEach, expect, it, vi } from "vitest";
import { CONSENT_LIFETIME, CONSENT_VERSION } from "./consent-record";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
});

it("emits only registered tool IDs and checks the saved decision at event time", async () => {
  const gtag = vi.fn();
  const grant = {
    version: CONSENT_VERSION,
    granted: true,
    decidedAt: Date.now(),
  };
  let stored: string | null = JSON.stringify(grant);
  vi.stubGlobal("window", { gtag });
  vi.stubGlobal("localStorage", { getItem: () => stored });
  const { trackTool } = await import("./tool-events");
  trackTool("tool_select", "/tools/data/json?secret=private");
  trackTool("tool_copy", "/tools/private");
  expect(gtag).not.toHaveBeenCalled();
  trackTool("tool_select", "/tools/data/json");
  trackTool("tool_copy", "/tools/ids/uuid");
  expect(gtag.mock.calls).toEqual([
    ["event", "tool_select", { tool_id: "data/json" }],
    ["event", "tool_copy", { tool_id: "ids/uuid" }],
  ]);
  gtag.mockClear();
  for (stored of [
    null,
    "true",
    JSON.stringify({ ...grant, granted: false }),
    JSON.stringify({ ...grant, decidedAt: Date.now() - CONSENT_LIFETIME }),
  ]) {
    trackTool("tool_copy", "/tools/ids/uuid");
  }
  expect(gtag).not.toHaveBeenCalled();
});
