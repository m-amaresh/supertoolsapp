import type { Metadata } from "next";
import { inlineLink } from "@/components/ui/inline-link";
import { CREDIT_GROUPS, type Credit, PAUL_MILLER_CREDITS } from "@/lib/credits";
import { createPageMetadata } from "@/lib/metadata";
import { getSiteUrl } from "@/lib/site";

const DESCRIPTION =
  "The open source libraries behind SuperTools, what each one does here, and a thank you to the people who write and maintain them.";

export const metadata: Metadata = createPageMetadata({
  title: "Thanks: The Open Source Behind SuperTools | SuperTools",
  description: DESCRIPTION,
  path: "/thanks",
  socialTitle: "Thanks: The Open Source Behind SuperTools",
  socialDescription: DESCRIPTION,
});

function CreditList({ credits }: { credits: Credit[] }) {
  return (
    <ul className="mt-4 divide-y divide-border">
      {credits.map((credit) => (
        <li key={credit.name} className="py-3 first:pt-0 last:pb-0">
          <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
            <p className="text-base text-muted-foreground">
              <a
                href={credit.url}
                target="_blank"
                rel="noreferrer noopener"
                className={`${inlineLink} inline-block min-w-6 font-medium`}
              >
                {credit.name}
              </a>
              {credit.by && ` by ${credit.by}`}
            </p>
            <p className="text-sm text-muted-foreground">{credit.license}</p>
          </div>
          <p className="mt-1 max-w-prose text-base leading-relaxed text-muted-foreground">
            {credit.use}
          </p>
        </li>
      ))}
    </ul>
  );
}

export default function ThanksPage() {
  const siteUrl = getSiteUrl();

  const schema = {
    "@context": "https://schema.org",
    "@type": "WebPage",
    name: "Thanks",
    url: `${siteUrl}/thanks`,
    description: DESCRIPTION,
    isPartOf: {
      "@type": "WebSite",
      name: "SuperTools",
      url: siteUrl,
    },
  };

  return (
    <div>
      <script type="application/ld+json">{JSON.stringify(schema)}</script>

      <article className="mx-auto w-full max-w-3xl">
        <header className="mb-6">
          <h1 className="text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
            Thanks
          </h1>
          <p className="mt-2 text-base leading-relaxed text-muted-foreground">
            SuperTools stands on work that other people wrote, tested and gave
            away. This page says who they are and what their work does here. To
            all of them: thank you.
          </p>
        </header>

        <div className="space-y-5">
          <section
            aria-labelledby="paul-miller"
            className="bg-surface rounded-xl border p-5 sm:p-6"
          >
            <h2
              id="paul-miller"
              className="text-lg font-semibold tracking-tight text-foreground"
            >
              Paul Miller&apos;s cryptography
            </h2>
            <p className="mt-2 max-w-prose text-base leading-relaxed text-muted-foreground">
              A special thank you to{" "}
              <a
                href="https://paulmillr.com"
                target="_blank"
                rel="noreferrer noopener"
                className={`${inlineLink} inline-block`}
              >
                Paul Miller
              </a>
              , whose{" "}
              <a
                href="https://paulmillr.com/noble/"
                target="_blank"
                rel="noreferrer noopener"
                className={`${inlineLink} inline-block`}
              >
                noble and scure libraries
              </a>{" "}
              are small, readable and carefully tested. Most of the cryptography
              on this site runs on them.
            </p>
            <CreditList credits={PAUL_MILLER_CREDITS} />
            <p className="mt-4 max-w-prose text-sm leading-relaxed text-muted-foreground">
              Cure53 audited noble-hashes and scure-base in 2021–22 and
              noble-curves in 2024; all three have changed since.
              noble-post-quantum has been audited only by its own authors, and
              the tools that use it say so.
            </p>
          </section>

          {CREDIT_GROUPS.map((group) => (
            <section
              key={group.id}
              aria-labelledby={group.id}
              className="bg-surface rounded-xl border p-5 sm:p-6"
            >
              <h2
                id={group.id}
                className="text-lg font-semibold tracking-tight text-foreground"
              >
                {group.title}
              </h2>
              <CreditList credits={group.credits} />
            </section>
          ))}
        </div>

        <p className="mt-6 max-w-prose text-base leading-relaxed text-muted-foreground">
          These projects bring in many smaller ones, too many to name here.
          Thank you to their authors as well.
        </p>
      </article>
    </div>
  );
}
