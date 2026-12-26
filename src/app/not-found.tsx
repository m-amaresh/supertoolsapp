import { faCompass } from "@fortawesome/free-solid-svg-icons/faCompass";
import { faHouse } from "@fortawesome/free-solid-svg-icons/faHouse";
import { faMagnifyingGlass } from "@fortawesome/free-solid-svg-icons/faMagnifyingGlass";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import type { Metadata } from "next";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { homeSocialMetadata } from "@/lib/metadata";

export const metadata: Metadata = {
  title: "Page Not Found - SuperTools",
  robots: { index: false, follow: false },
  // Don't inherit the root layout's canonical ("/") on missing routes.
  alternates: { canonical: null },
  // Name the card itself, or the root `opengraph-image` file's hashed URL
  // outranks the layout's versioned one here.
  ...homeSocialMetadata,
};

export default function NotFound() {
  return (
    // The screen's height less the header and the shell's own padding.
    <div className="flex min-h-[calc(100svh-8rem)] items-center justify-center">
      <div className="w-full max-w-xl">
        <section className="bg-surface rounded-xl border p-6 text-center sm:p-10">
          <div className="flex items-center justify-center gap-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            <FontAwesomeIcon
              icon={faMagnifyingGlass}
              className="h-3.5 w-3.5"
              aria-hidden="true"
            />
            Page Not Found
          </div>

          <h1 className="mt-3 text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
            This route does not exist
          </h1>
          <p className="mt-2 text-base leading-relaxed text-muted-foreground">
            The link may be outdated, mistyped, or moved. Return to the tool
            gallery to continue.
          </p>

          <div className="mt-6 flex flex-wrap items-center justify-center gap-2">
            <Button asChild>
              <Link href="/">
                <FontAwesomeIcon
                  icon={faHouse}
                  className="h-3.5 w-3.5"
                  aria-hidden="true"
                />
                Back to Home
              </Link>
            </Button>
            <Button variant="outline" asChild>
              <Link href="/#all-tools">
                <FontAwesomeIcon
                  icon={faCompass}
                  className="h-3.5 w-3.5"
                  aria-hidden="true"
                />
                Browse Tools
              </Link>
            </Button>
          </div>
        </section>
      </div>
    </div>
  );
}
