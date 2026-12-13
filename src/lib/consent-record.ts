export const ANALYTICS_CONSENT_KEY = "supertools.analytics";
export const CONSENT_VERSION = 1;
export const RENEWAL_DAYS = 180;
export const CONSENT_LIFETIME = RENEWAL_DAYS * 86_400_000;

interface Decision {
  version: number;
  granted: boolean;
  decidedAt: number;
}

// The bootstrap in analytics.ts enforces the same checks before hydration.
export function readDecision(): Decision | null {
  try {
    const raw = localStorage.getItem(ANALYTICS_CONSENT_KEY);
    if (!raw) return null;
    const value = JSON.parse(raw);
    const age = Date.now() - value.decidedAt;
    return value.version === CONSENT_VERSION &&
      typeof value.granted === "boolean" &&
      Number.isSafeInteger(value.decidedAt) &&
      age >= 0 &&
      age < CONSENT_LIFETIME
      ? value
      : null;
  } catch {
    return null;
  }
}

export function saveDecision(granted: boolean): Decision | null {
  const decision = { version: CONSENT_VERSION, granted, decidedAt: Date.now() };
  const raw = JSON.stringify(decision);
  try {
    localStorage.setItem(ANALYTICS_CONSENT_KEY, raw);
    if (localStorage.getItem(ANALYTICS_CONSENT_KEY) === raw) return decision;
  } catch {
    // Some browsers throw, others silently ignore the write.
  }
  if (!granted) {
    // A full quota may still allow removing an earlier grant.
    try {
      localStorage.removeItem(ANALYTICS_CONSENT_KEY);
    } catch {
      // Keep this tab denied even if storage becomes readable again.
    }
  }
  return null;
}
