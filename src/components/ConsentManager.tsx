"use client";

import Script from "next/script";
import { useCallback, useEffect } from "react";
import {
  connectPreferences,
  getConsentStatus,
  isolatePreferences,
  onPreferencesClosed,
  releaseBannerTabTrap,
  setConsentStatus,
  watchConsent,
} from "@/lib/analytics-consent";
import { RENEWAL_DAYS } from "@/lib/consent-record";

/*
 * Silktide Consent Manager v2.0, vendored into `public/consent/` rather than
 * pulled from a CDN, so the banner needs only the site's own origin in CSP and
 * makes no third-party request before the visitor has chosen. To update,
 * replace both files from https://github.com/silktide/consent-manager.
 */
const SCRIPT_SRC = "/consent/silktide-consent-manager.js";
const STYLESHEET_HREF = "/consent/silktide-consent-manager.css";

export function ConsentManager() {
  useEffect(() => {
    const stop = watchConsent();
    const timeout = window.setTimeout(() => {
      if (getConsentStatus() === "loading") setConsentStatus("unavailable");
    }, 10000);
    // Capture on document runs before the vendor's listeners on its elements.
    document.addEventListener("keydown", releaseBannerTabTrap, true);
    return () => {
      stop();
      window.clearTimeout(timeout);
      document.removeEventListener("keydown", releaseBannerTabTrap, true);
    };
  }, []);
  const init = useCallback(() => {
    if (!window.silktideConsentManager) {
      setConsentStatus("unavailable");
      return;
    }
    try {
      window.silktideConsentManager.init({
        namespace: "supertools_ui",
        consentTypes: [
          {
            id: "necessary",
            label: "Essential",
            description:
              "Remembers your theme and privacy preferences in this browser.",
            required: true,
          },
          {
            id: "analytics",
            label: "Analytics cookies",
            description:
              "Allow Google Analytics cookies to recognise returning visits and understand journeys between pages. Without these cookies, Google still receives limited page-view and engagement measurements.",
            defaultValue: false,
          },
        ],
        prompt: { position: "bottomRight" },
        backdrop: { show: false },
        // Silktide's only use of `mode` is to skip focusing Accept as the
        // banner is built. The banner blocks nothing, so taking focus on load
        // would start keyboard users in the page corner instead of at the top.
        mode: "wizard",
        onPreferencesOpen: isolatePreferences,
        onPreferencesClose: onPreferencesClosed,
        text: {
          prompt: {
            description:
              '<strong>Help improve SuperTools</strong><p>Allow Google Analytics cookies to recognise return visits? Google and Vercel still measure limited activity without cookies if you decline. <a href="/privacy">Privacy policy</a></p>',
            acceptAllButtonText: "Accept",
            acceptAllButtonAccessibleLabel: "Accept analytics cookies",
            rejectNonEssentialButtonAccessibleLabel:
              "Decline analytics cookies",
            rejectNonEssentialButtonText: "Decline",
            preferencesButtonText: "Manage preferences",
          },
          preferences: {
            title: "Cookie preferences",
            description: `Analytics cookies are off until you allow them. Google’s limited cookieless measurement and Vercel measurement continue whatever you choose. This browser remembers your choice for ${RENEWAL_DAYS} days. You can change it any time in the footer.`,
            saveButtonText: "Save preferences",
            saveButtonAccessibleLabel: "Save cookie preferences",
            creditLinkText: "Consent manager by Silktide",
          },
        },
      });
      connectPreferences();
      setConsentStatus("ready");
    } catch {
      setConsentStatus("unavailable");
    }
  }, []);

  return (
    <>
      {/* `precedence` is what gets React to hoist this into <head>. */}
      <link rel="stylesheet" href={STYLESHEET_HREF} precedence="default" />
      <Script
        id="silktide-consent"
        strategy="afterInteractive"
        src={SCRIPT_SRC}
        onReady={init}
        onError={() => setConsentStatus("unavailable")}
      />
    </>
  );
}
