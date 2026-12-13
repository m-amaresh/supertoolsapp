/**
 * Ambient types for the vendored Silktide Consent Manager v2.0
 * (`public/consent/silktide-consent-manager.js`). The library ships no types,
 * so only the surface this site actually uses is declared here.
 */

interface SilktideConsentType {
  /** Also the localStorage suffix: `stcm.<namespace>.consent.<id>`. */
  id: string;
  label: string;
  description: string;
  /** Cannot be switched off, and is granted on first load. */
  required?: boolean;
  defaultValue?: boolean;
}

interface SilktideConfig {
  namespace?: string;
  consentTypes: SilktideConsentType[];
  prompt?: {
    position?: "center" | "bottomLeft" | "bottomCenter" | "bottomRight";
  };
  icon?: { position?: "bottomLeft" | "bottomRight" };
  backdrop?: { show?: boolean };
  autoShow?: boolean;
  eventName?: string;
  debug?: boolean;
  /** In v2.0.1, "wizard" only stops the banner focusing Accept when built. */
  mode?: "wizard";
  onPreferencesOpen?: () => void;
  /** Fires on every `toggleModal(false)`, even when the dialog was not open. */
  onPreferencesClose?: () => void;
  text?: {
    prompt?: {
      description?: string;
      acceptAllButtonText?: string;
      acceptAllButtonAccessibleLabel?: string;
      rejectNonEssentialButtonText?: string;
      rejectNonEssentialButtonAccessibleLabel?: string;
      preferencesButtonText?: string;
      preferencesButtonAccessibleLabel?: string;
    };
    preferences?: {
      title?: string;
      description?: string;
      saveButtonText?: string;
      saveButtonAccessibleLabel?: string;
      creditLinkText?: string;
      creditLinkAccessibleLabel?: string;
    };
  };
}

interface SilktideInstance {
  setHasConsented(): void;
  getConsentChoice(id: string): boolean | null;
  batchUpdateConsents(states: { analytics: boolean }): boolean;
  /** Opens or closes the preferences modal. */
  toggleModal(show: boolean): void;
  updateCheckboxState(save: boolean): void;
  removeBanner(): void;
}

type AnalyticsPage = { page_location: string; page_referrer: string };

interface Window {
  consentDefaults?: { analytics_storage: string };
  gtag?: (
    ...args:
      | ["consent", "update", { analytics_storage: "granted" | "denied" }]
      | ["event", "tool_select" | "tool_copy", { tool_id: string }]
      | ["set", AnalyticsPage]
      | ["event", "page_view", AnalyticsPage]
  ) => void;
  silktideConsentManager?: {
    init(config: SilktideConfig): void;
    update(config: Partial<SilktideConfig>): void;
    resetConsent(): void;
    getInstance(): SilktideInstance | null;
  };
}
