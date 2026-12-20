import type { Metadata } from "next";
import Link from "next/link";
import { CookiePreferencesButton } from "@/components/CookiePreferencesButton";
import { inlineLink } from "@/components/ui/inline-link";
import { isAnalyticsConfigured } from "@/lib/analytics";
import { RENEWAL_DAYS } from "@/lib/consent-record";
import { createPageMetadata } from "@/lib/metadata";
import { getSiteUrl } from "@/lib/site";

export const metadata: Metadata = createPageMetadata({
  title: "Privacy — What SuperTools Does With Your Data | SuperTools",
  description:
    "SuperTools processes your text, files, keys, and passwords entirely in your browser. Here is exactly what that means, what is collected, and what is not.",
  path: "/privacy",
  socialTitle: "Privacy — What SuperTools Does With Your Data",
  socialDescription:
    "SuperTools processes your text, files, keys, and passwords entirely in your browser. Here is exactly what that means.",
});

export default function PrivacyPage() {
  const siteUrl = getSiteUrl();

  const schema = {
    "@context": "https://schema.org",
    "@type": "WebPage",
    name: "Privacy",
    url: `${siteUrl}/privacy`,
    description:
      "How SuperTools handles the data you put into its tools: processed locally in the browser, never uploaded.",
    isPartOf: {
      "@type": "WebSite",
      name: "SuperTools",
      url: siteUrl,
    },
  };

  return (
    <div>
      <script type="application/ld+json">{JSON.stringify(schema)}</script>

      <article className="w-full max-w-3xl">
        <header className="mb-6">
          <h1 className="text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
            Privacy
          </h1>
          <p className="mt-2 text-base leading-relaxed text-muted-foreground">
            Privacy is how these tools are built, not a promise bolted on
            afterwards. This page explains it in concrete terms, including the
            limits.
          </p>
        </header>
        <nav
          aria-label="On this page"
          className="mb-5 flex flex-wrap gap-x-5 gap-y-2 text-sm print:hidden"
        >
          <a className={inlineLink} href="#analytics">
            Analytics
          </a>
          <a className={inlineLink} href="#pdf">
            PDF passwords
          </a>
          <a className={inlineLink} href="#storage">
            Browser storage
          </a>
          <a className={inlineLink} href="#verify">
            Verification
          </a>
        </nav>

        <div className="bg-surface space-y-5 rounded-xl border p-5 sm:p-6">
          <section>
            <h2 className="text-lg font-semibold tracking-tight text-foreground">
              The core promise
            </h2>
            <p className="mt-2 max-w-prose text-base leading-relaxed text-muted-foreground">
              The content you put into a tool is processed by code running in
              your browser. It is not sent to a backend service in order to make
              the tool work. That covers pasted text, uploaded files, JSON, YAML
              and CSV input, tokens, ciphertext, passphrases, generated
              passwords and UUIDs, and PDF files together with the passwords
              used to unlock them.
            </p>
          </section>

          <section>
            <h2 className="text-lg font-semibold tracking-tight text-foreground">
              What the promise does not mean
            </h2>
            <p className="mt-2 max-w-prose text-base leading-relaxed text-muted-foreground">
              It does not mean the page makes no network requests at all. Like
              any website, this one serves HTML, JavaScript, CSS, fonts, and
              images, and your browser fetches them from the server. The
              boundary that matters is between serving the application and
              processing your payload — the first happens over the network, the
              second does not.
            </p>
            <p className="mt-2 max-w-prose text-base leading-relaxed text-muted-foreground">
              One tool is different by design. DNS Lookup asks a DNS server,
              which a web page can only do over the network: when you select
              Look up, your browser sends the domain and record type straight to
              the public resolver you choose (Cloudflare or Google), which also
              sees your IP address. Nothing is sent while you type, and the
              SuperTools server never sees the lookup.
            </p>
          </section>

          <section id="analytics">
            <h2 className="text-lg font-semibold tracking-tight text-foreground">
              Analytics
            </h2>
            <p className="mt-2 max-w-prose text-base leading-relaxed text-muted-foreground">
              Vercel Analytics and Speed Insights record page views and
              performance timings without cookies. Web Analytics uses a
              temporary hash derived from the request to distinguish visitors.
              Directory searches appear in the address bar and browser history,
              and, like any address, are sent to this site with the page
              requests that follow. Tool input never is. Avoid entering private
              data in the directory search. These services run independently of
              your Google Analytics cookie preference. Tool input is not
              included in these measurements.
            </p>
            {isAnalyticsConfigured() && (
              <>
                <p className="mt-2 max-w-prose text-base leading-relaxed text-muted-foreground">
                  Google Analytics loads before you answer the banner. Before
                  you allow analytics cookies, and when you decline, it sends
                  limited page-view and engagement measurements without reading
                  or writing analytics cookies. Requests can include page URLs,
                  referrers, browser information and temporary values. Google
                  receives your IP address when your browser connects.
                </p>
                <p className="mt-2 max-w-prose text-base leading-relaxed text-muted-foreground">
                  Allowing analytics cookies lets Google recognise returning
                  visits and connect activity across pages. Google can set _ga
                  and _ga_ followed by the measurement stream ID. These cookies
                  normally expire after two years, subject to browser limits and
                  Google settings. Advertising features are disabled. With
                  consent we also count tool selections and successful copies by
                  tool ID. We never include clipboard contents in these events.
                </p>
                <p className="mt-2 max-w-prose text-base leading-relaxed text-muted-foreground">
                  You can turn Analytics cookies off and save using Cookie
                  preferences below or in the footer. This updates consent in
                  other open tabs on this origin and removes existing GA cookies
                  for this site. Cookieless Google and Vercel measurement
                  continues. It does not reload the page or delete previously
                  collected data.
                </p>
                <div className="mt-2">
                  <CookiePreferencesButton />
                </div>
                <p className="mt-2 max-w-prose text-base leading-relaxed text-muted-foreground">
                  Analytics does not receive what you put into a tool. Tool
                  input is processed in your browser. Every tool also works if
                  Google's script is blocked.
                </p>
              </>
            )}
            <p className="mt-2 max-w-prose text-base leading-relaxed text-muted-foreground">
              <Link href="/cookies" className={inlineLink}>
                About cookie preferences
              </Link>
            </p>
          </section>

          <section id="pdf">
            <h2 className="text-lg font-semibold tracking-tight text-foreground">
              The PDF password remover
            </h2>
            <p className="mt-2 max-w-prose text-base leading-relaxed text-muted-foreground">
              This one is worth calling out, because it is the category where
              hosted tools most often claim privacy they do not deliver. Most
              online PDF unlockers upload the document <em>and its password</em>{" "}
              to a server.
            </p>
            <ul className="mt-3 list-inside list-disc space-y-1.5 max-w-prose text-base leading-relaxed text-muted-foreground">
              <li>
                Neither the PDF nor the password is ever sent over the network.
              </li>
              <li>
                The file is read in the page, handed to a Web Worker, and
                decrypted there by a WebAssembly build of qpdf.
              </li>
              <li>
                The worker is created per attempt and terminated as soon as it
                answers, releasing the memory holding your file.
              </li>
              <li>
                The result is a blob URL that is revoked when you clear the tool
                or leave the page.
              </li>
              <li>
                The qpdf engine is served from this origin, so no CDN sits in
                the path.
              </li>
            </ul>
            <p className="mt-3 max-w-prose text-base leading-relaxed text-muted-foreground">
              Your browser may need a connection to fetch the worker and qpdf
              when you start a new operation.
            </p>
          </section>

          <section id="storage">
            <h2 className="text-lg font-semibold tracking-tight text-foreground">
              Browser storage
            </h2>
            <p className="mt-2 max-w-prose text-base leading-relaxed text-muted-foreground">
              Stored state is kept minimal: your light or dark theme preference,
              {isAnalyticsConfigured()
                ? " your cookie choice, the browser's ordinary cache of the site's assets, and — only if you accept analytics — Google Analytics' own cookies."
                : " plus the browser's ordinary cache of the site's assets."}{" "}
              Tool input is not persisted between visits.
            </p>
            {isAnalyticsConfigured() && (
              <p className="mt-2 max-w-prose text-base leading-relaxed text-muted-foreground">
                We store your latest choice, its date and the consent version in
                localStorage under supertools.analytics. Silktide also saves an
                essential storage flag. We ask again after {RENEWAL_DAYS} days
                for either choice, when the version changes or when you clear
                site data. Visiting again does not extend the period. If saving
                fails, cookies stay off in this tab and an earlier choice may
                return on reload. Clear site data to remove it. Google receives
                your consent state.
              </p>
            )}
          </section>

          <section id="verify">
            <h2 className="text-lg font-semibold tracking-tight text-foreground">
              Verifying any of this
            </h2>
            <p className="mt-2 max-w-prose text-base leading-relaxed text-muted-foreground">
              You do not have to take it on trust. Open your browser's network
              panel and use any tool — you will see no request carrying your
              input. The source is public, and the site sends a strict Content
              Security Policy that confines network access to this origin
              {isAnalyticsConfigured()
                ? " and, where analytics is enabled, to Google's measurement endpoints — nothing else"
                : ""}
              . See the{" "}
              <Link href="/about" className={inlineLink}>
                about page
              </Link>{" "}
              for the project background.
            </p>
          </section>
        </div>
      </article>
    </div>
  );
}
