import type { Metadata } from "next";
import Link from "next/link";
import { CookiePreferencesButton } from "@/components/CookiePreferencesButton";
import { inlineLink } from "@/components/ui/inline-link";
import { isAnalyticsConfigured } from "@/lib/analytics";
import { RENEWAL_DAYS } from "@/lib/consent-record";
import { createPageMetadata } from "@/lib/metadata";

export const metadata: Metadata = createPageMetadata({
  title: "Cookie preferences | SuperTools",
  description:
    "Manage Google Analytics cookies and learn what measurement continues when you decline.",
  path: "/cookies",
  noindex: true,
});

export default function CookiesPage() {
  return (
    <div>
      <article className="w-full max-w-3xl">
        <header className="mb-6">
          <h1 className="text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
            Cookie preferences
          </h1>
          <p className="mt-2 text-base leading-relaxed text-muted-foreground">
            Choose how this site measures your visits. You can change your mind
            at any time.
          </p>
        </header>
        <div className="bg-surface space-y-5 rounded-xl border p-5 max-w-prose text-base leading-relaxed text-muted-foreground sm:p-6">
          <p>
            Vercel measures page views and loading performance without cookies.
            This measurement continues whatever you choose here.
          </p>
          {isAnalyticsConfigured() ? (
            <>
              <p>
                Google Analytics receives limited page-view and engagement
                measurements without analytics cookies before you choose and
                when you decline. Allowing analytics cookies helps recognise
                returning visits and understand journeys between pages. With
                permission we count tool selections and successful copies by
                tool ID, without the copied data. Advertising is disabled.
              </p>
              <p>
                Open preferences, change the Analytics cookies option, then
                save. Declining removes existing Google Analytics cookies for
                this site. Limited cookieless measurement continues. Your saved
                choice applies to other open tabs on this site and future visits
                in this browser for {RENEWAL_DAYS} days. If the purposes change,
                we ask again. Changing your choice does not reload the page or
                delete data already collected.
              </p>
              <p>
                Your tool input is processed in your browser and is never
                included in analytics.
              </p>
              <div>
                <CookiePreferencesButton className="rounded-md border border-border px-4 py-2" />
              </div>
            </>
          ) : (
            <p>
              Google Analytics is not enabled on this deployment. There are no
              optional analytics cookies to manage.
            </p>
          )}
          <p>
            <Link href="/privacy" className={inlineLink}>
              Read the privacy policy
            </Link>
          </p>
        </div>
      </article>
    </div>
  );
}
