import Link from "next/link";
import { CookiePreferencesButton } from "@/components/CookiePreferencesButton";
import { isAnalyticsConfigured } from "@/lib/analytics";
import { AUTHOR_NAME, AUTHOR_URL, GITHUB_REPO_URL } from "@/lib/site";
import { toolCategories } from "@/lib/tools";

// Rendered as a server component and passed into AppShell as a prop, so the
// site-wide link block stays out of the client bundle.
//
// Every page carries these links: they give the category hubs and the About /
// Privacy pages an inbound link from every route, which is how a crawler
// reaches them without depending on the sidebar.
export function Footer() {
  return (
    <footer className="mt-10 border-t border-border bg-surface">
      <div className="mx-auto w-full max-w-[1440px] px-4 py-8 sm:px-7 xl:px-10">
        <div className="flex flex-col gap-8 lg:flex-row lg:justify-between">
          <div className="max-w-sm">
            <p className="text-sm font-semibold tracking-tight text-foreground">
              SuperTools
            </p>
            <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
              Free developer utilities that run entirely in your browser. Text,
              files, keys, and passwords are processed on your device and are
              never uploaded to a server.
            </p>
          </div>

          <nav aria-label="Tool categories">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Categories
            </h2>
            <ul className="mt-3 grid grid-cols-2 gap-x-8 gap-y-1.5">
              {toolCategories.map((category) => (
                <li key={category.slug}>
                  <Link
                    prefetch={false}
                    href={`/tools/category/${category.slug}`}
                    className="inline-flex min-h-6 items-center text-sm text-muted-foreground transition-colors hover:text-foreground"
                  >
                    {category.name}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>

          <nav aria-label="About this site">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Project
            </h2>
            <ul className="mt-3 space-y-1.5">
              <li>
                <Link
                  prefetch={false}
                  href="/about"
                  className="inline-flex min-h-6 items-center text-sm text-muted-foreground transition-colors hover:text-foreground"
                >
                  About
                </Link>
              </li>
              <li>
                <Link
                  prefetch={false}
                  href="/privacy"
                  className="inline-flex min-h-6 items-center text-sm text-muted-foreground transition-colors hover:text-foreground"
                >
                  Privacy
                </Link>
              </li>
              <li>
                <Link
                  prefetch={false}
                  href="/cookies"
                  className="inline-flex min-h-6 items-center text-left text-sm text-muted-foreground transition-colors hover:text-foreground"
                >
                  Cookies
                </Link>
              </li>
              {isAnalyticsConfigured() && (
                <li>
                  <CookiePreferencesButton />
                </li>
              )}
              <li>
                <a
                  href={GITHUB_REPO_URL}
                  target="_blank"
                  rel="noreferrer noopener"
                  className="inline-flex min-h-6 items-center text-sm text-muted-foreground transition-colors hover:text-foreground"
                >
                  Source on GitHub
                </a>
              </li>
            </ul>
          </nav>
        </div>

        <p className="mt-8 border-t border-border pt-5 text-sm text-muted-foreground">
          © {new Date().getFullYear()} SuperTools. Built by{" "}
          <a
            href={AUTHOR_URL}
            target="_blank"
            rel="noopener"
            className="inline-flex min-h-6 items-center underline-offset-2 transition-colors hover:text-foreground hover:underline"
          >
            {AUTHOR_NAME}
          </a>
          . Every tool runs client-side.
        </p>
      </div>
    </footer>
  );
}
