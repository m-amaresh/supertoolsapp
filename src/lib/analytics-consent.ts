import {
  ANALYTICS_CONSENT_KEY,
  CONSENT_LIFETIME,
  readDecision,
  saveDecision,
} from "./consent-record";

let decision = typeof window === "undefined" ? null : readDecision();
let applied: boolean | undefined;
let expiry: number | undefined;
let unsaved = false;

export function hasAnalyticsConsent(): boolean {
  return (
    !unsaved && decision?.granted === true && readDecision()?.granted === true
  );
}

function applyDecision(
  next: ReturnType<typeof readDecision>,
  explicit = false,
) {
  decision = next;
  const granted = next?.granted === true;
  applied ??= window.consentDefaults?.analytics_storage === "granted";
  if (explicit || applied !== granted) {
    applied = granted;
    window.gtag?.("consent", "update", {
      analytics_storage: granted ? "granted" : "denied",
    });
  }
  if (!granted) clearAnalyticsCookies();
  window.clearTimeout(expiry);
  if (next) {
    // Browser timeouts overflow beyond ~24.8 days.
    const remaining = next.decidedAt + CONSENT_LIFETIME - Date.now();
    expiry = window.setTimeout(reconcile, Math.min(remaining, 2_147_483_647));
  }
}

function reconcile() {
  if (unsaved) return;
  const next = readDecision();
  const changed =
    next?.decidedAt !== decision?.decidedAt ||
    next?.granted !== decision?.granted;
  applyDecision(next, changed);
  if (changed) refreshPreferences();
}

export function watchConsent() {
  function onStorage(event: StorageEvent) {
    if (event.key !== null && event.key !== ANALYTICS_CONSENT_KEY) return;
    try {
      if (event.storageArea !== window.localStorage) return;
    } catch {
      // A blocked read must revoke any active grant.
    }
    const reset = unsaved;
    unsaved = false;
    if (getConsentStatus() === "unsaved") setConsentStatus("ready");
    reconcile();
    if (reset && !decision) refreshPreferences();
  }
  reconcile();
  window.addEventListener("storage", onStorage);
  window.addEventListener("pageshow", reconcile);
  document.addEventListener("visibilitychange", reconcile);
  return () => {
    window.clearTimeout(expiry);
    window.removeEventListener("storage", onStorage);
    window.removeEventListener("pageshow", reconcile);
    document.removeEventListener("visibilitychange", reconcile);
  };
}

// Silktide v2 sends every explicit banner and modal answer through this batch
// method. Adapt the instance after each init so its separate legacy flags can
// neither restore consent nor publish a half-written decision to another tab.
export function connectPreferences() {
  const instance = window.silktideConsentManager?.getInstance();
  if (!instance) throw new Error("Missing consent manager");
  // Discard the unversioned choice without migrating it into a grant.
  try {
    for (const key of [
      "consent.analytics",
      "consent.necessary",
      "hasConsented",
    ]) {
      localStorage.removeItem(`stcm.supertools_consent.${key}`);
    }
  } catch {
    // Blocked storage must not prevent the visitor from opening preferences.
  }
  instance.setHasConsented = () => {};
  instance.getConsentChoice = (id) =>
    id === "necessary" || (decision?.granted ?? null);
  instance.batchUpdateConsents = ({ analytics }) => {
    const saved = saveDecision(analytics === true);
    unsaved = !saved;
    applyDecision(saved, true);
    setConsentStatus(saved ? "ready" : "unsaved");
    return true;
  };
  if (decision || unsaved) instance.removeBanner();
  instance.updateCheckboxState(false);
  enhanceConsentUi();
}

/** Remove GA cookies at the host and parent-domain scopes used by gtag.js. */
function clearAnalyticsCookies(): void {
  let cookies: string;
  try {
    cookies = document.cookie;
  } catch {
    return;
  }
  const names = cookies
    .split(";")
    .map((cookie) => cookie.trim().split("=")[0])
    .filter((name) => name === "_ga" || name.startsWith("_ga_"));
  const parts = window.location.hostname.split(".");
  const domains = ["", ...parts.map((_, i) => parts.slice(i).join("."))];

  for (const name of names) {
    for (const domain of domains) {
      // biome-ignore lint/suspicious/noDocumentCookie: synchronous deletion with explicit domain scopes, including browsers without Cookie Store API
      document.cookie = `${name}=; Max-Age=0; Path=/${domain ? `; Domain=${domain}` : ""}`;
    }
  }
}

/**
 * Silktide traps Tab inside the banner, wrapping from its last control to its
 * first and back. The banner has no backdrop and does not block the page, so
 * that trap only holds keyboard users in it until they answer. Stop the vendor
 * handler (registered on the banner) so Tab keeps native document order.
 * Register on document in the capture phase so this runs first.
 */
export function releaseBannerTabTrap(event: KeyboardEvent): void {
  if (
    event.key === "Tab" &&
    event.target instanceof Element &&
    event.target.closest("#stcm-banner")
  ) {
    event.stopPropagation();
  }
}

/*
 * Silktide's modal has no backdrop here (`backdrop.show: false`), so nothing
 * stops the page behind it being clicked, focused or navigated. Make every
 * other body child inert while it is open, remembering which were inert
 * already. Inert content still takes focus away when clicked, leaving it on
 * <body>, where Silktide's Escape handler (bound to the modal) never hears a
 * key — so focus is also held inside, and Escape is handled document-wide.
 */
const inertedByModal: Element[] = [];
let isolated = false;

const preferencesModal = () => document.getElementById("stcm-modal");
const inModal = (target: EventTarget | null) =>
  target instanceof Node && Boolean(preferencesModal()?.contains(target));

/** A press outside the dialog must not move focus out of it. */
function holdFocus(event: MouseEvent): void {
  if (!inModal(event.target)) event.preventDefault();
}

/** Escape from anywhere; inside the dialog Silktide already handles it. */
function closeOnEscape(event: KeyboardEvent): void {
  if (event.key !== "Escape" || inModal(event.target)) return;
  window.silktideConsentManager?.getInstance()?.toggleModal(false);
}

/** Safety net for any other way focus leaves, e.g. a scripted blur. */
function reclaimFocus(event: FocusEvent): void {
  if (!inModal(event.target) || inModal(event.relatedTarget)) return;
  queueMicrotask(() => {
    // Not while the window itself is losing focus, or once closed.
    if (!isolated || !document.hasFocus() || inModal(document.activeElement))
      return;
    preferencesModal()
      ?.querySelector<HTMLElement>(".stcm-modal-close")
      ?.focus();
  });
}

let opener: HTMLElement | null = null;

export function isolatePreferences(): void {
  releasePreferences();
  const wrapper = document.getElementById("stcm-wrapper");
  for (const child of Array.from(document.body.children)) {
    if (child === wrapper || child.hasAttribute("inert")) continue;
    if (child.tagName === "SCRIPT" || child.tagName === "NOSCRIPT") continue;
    child.setAttribute("inert", "");
    inertedByModal.push(child);
  }
  document.addEventListener("mousedown", holdFocus, true);
  document.addEventListener("keydown", closeOnEscape, true);
  document.addEventListener("focusout", reclaimFocus, true);
  isolated = true;
}

function releasePreferences(): void {
  isolated = false;
  document.removeEventListener("mousedown", holdFocus, true);
  document.removeEventListener("keydown", closeOnEscape, true);
  document.removeEventListener("focusout", reclaimFocus, true);
  for (const child of inertedByModal.splice(0)) child.removeAttribute("inert");
}

export function onPreferencesClosed(): void {
  if (!isolated) return;
  releasePreferences();
  const target = opener;
  opener = null;
  queueMicrotask(() => {
    refreshPreferences();
    if (target?.isConnected) target.focus();
    else
      document
        .querySelector<HTMLElement>("#stcm-banner .stcm-preferences-button")
        ?.focus();
  });
}

export function openConsentPreferences(target: HTMLElement): void {
  opener = target;
  window.silktideConsentManager?.getInstance()?.toggleModal(true);
}

/**
 * Fill the accessibility gaps in Silktide's generated markup. It rebuilds its
 * DOM on every `init`/`update`, so this runs after each of them.
 */
function enhanceConsentUi(): void {
  const banner = document.getElementById("stcm-banner");
  if (banner) {
    banner.setAttribute("role", "region");
    banner.setAttribute("aria-label", "Cookie consent");
  }

  const modal = document.getElementById("stcm-modal");
  if (!modal) return;
  modal.setAttribute("role", "dialog");
  modal.setAttribute("aria-modal", "true");
  const title = modal.querySelector("header h1");
  if (title) {
    title.id = "stcm-modal-title";
    modal.setAttribute("aria-labelledby", title.id);
  }
  // Silktide labels this only from a config key that would also rename the
  // banner's preferences button; otherwise it is an unnamed SVG button.
  modal
    .querySelector(".stcm-modal-close")
    ?.setAttribute("aria-label", "Close cookie preferences");

  // Each toggle's <label> holds only aria-hidden decoration, so name the
  // checkbox from its fieldset legend and describe it with the description.
  for (const fieldset of Array.from(
    modal.querySelectorAll("#stcm-form fieldset"),
  )) {
    const input = fieldset.querySelector('input[type="checkbox"]');
    if (!input?.id) continue;
    const legend = fieldset.querySelector("legend");
    if (legend) {
      legend.id = `${input.id}-label`;
      input.setAttribute("aria-labelledby", legend.id);
    }
    const description = fieldset.querySelector(".stcm-consent-description");
    if (description) {
      description.id = `${input.id}-description`;
      input.setAttribute("aria-describedby", description.id);
    }
  }
}

function refreshPreferences() {
  const instance = window.silktideConsentManager?.getInstance();
  if (!instance) return;
  instance.updateCheckboxState(false);
  if (decision || unsaved) instance.removeBanner();
  else if (!isolated && !document.getElementById("stcm-banner")) {
    window.silktideConsentManager?.update({});
    connectPreferences();
  }
}

export type ConsentStatus = "loading" | "ready" | "unavailable" | "unsaved";
let consentStatus: ConsentStatus = "loading";
const statusListeners = new Set<() => void>();
export const getConsentStatus = () => consentStatus;
export const getServerConsentStatus = (): ConsentStatus => "loading";
export function subscribeConsentStatus(listener: () => void): () => void {
  statusListeners.add(listener);
  return () => {
    statusListeners.delete(listener);
  };
}
export function setConsentStatus(status: ConsentStatus): void {
  consentStatus = status;
  for (const listener of statusListeners) listener();
}
