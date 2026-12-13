import Link from "next/link";
import { relatedTools } from "@/lib/related-tools";

interface RelatedToolsProps {
  path: string;
}

// Same-category neighbours first, then featured tools; see relatedTools.
export function RelatedTools({ path }: RelatedToolsProps) {
  const related = relatedTools(path);

  if (related.length === 0) return null;

  return (
    <section className="mt-6" aria-label="Related tools">
      <div className="bg-surface rounded-xl border p-4 sm:p-5">
        <h2 className="text-lg font-semibold tracking-tight text-foreground">
          Related tools
        </h2>
        <ul className="mt-3 grid gap-2 sm:grid-cols-2">
          {related.map((t) => (
            <li key={t.href}>
              <Link
                prefetch={false}
                href={t.href}
                className="block rounded-lg border border-border p-3 transition-colors hover:border-primary/50 hover:bg-foreground/[0.03]"
              >
                <span className="text-sm font-medium text-foreground">
                  {t.name}
                </span>
                <span className="mt-0.5 block text-sm text-muted-foreground">
                  {t.description}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
