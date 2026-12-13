import { hasAnalyticsConsent } from "./analytics-consent";
import { toolDefinitions } from "./tools";

// Never accept event parameters, search text or clipboard contents from callers.
export function trackTool(event: "tool_select" | "tool_copy", path: string) {
  if (!window.gtag || !hasAnalyticsConsent()) return;
  const tool = toolDefinitions.find((t) => t.available && t.href === path);
  if (tool)
    window.gtag("event", event, { tool_id: tool.href.slice("/tools/".length) });
}
