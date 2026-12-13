"use client";

import { faChevronDown } from "@fortawesome/free-solid-svg-icons/faChevronDown";
import { faMagnifyingGlass } from "@fortawesome/free-solid-svg-icons/faMagnifyingGlass";
import { faXmark } from "@fortawesome/free-solid-svg-icons/faXmark";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useRef, useState } from "react";
import { ToolDirectoryItem } from "@/components/tool/ToolDirectoryItem";
import { ToolAction } from "@/components/tool/ToolFields";
import { trackTool } from "@/lib/tool-events";
import { searchTools } from "@/lib/tool-search";
import { toolCategories, homeTools as tools } from "@/lib/tools";

const shortcuts = [
  "/tools/data/json",
  "/tools/encode/base64",
  "/tools/ids/uuid",
];
const quickTools = shortcuts.flatMap((href) =>
  tools.filter((tool) => tool.href === href),
);

const categoryNames = new Set<string>(toolCategories.map((item) => item.name));

/** A category the select can show, or "" for all. */
function readCategory(value: string | null): string {
  return value && categoryNames.has(value) ? value : "";
}

/**
 * The library, with its search held in the URL so Back from a tool returns to
 * the same results. The page is prerendered, so the URL is only known in the
 * browser: the unfiltered library is the fallback, which keeps the full tool
 * list in the static HTML.
 */
export function ToolDirectory() {
  return (
    <Suspense fallback={<Directory urlQuery="" urlCategory="" />}>
      <DirectoryFromUrl />
    </Suspense>
  );
}

function DirectoryFromUrl() {
  const params = useSearchParams();
  return (
    <Directory
      urlQuery={params.get("q") ?? ""}
      urlCategory={readCategory(params.get("category"))}
      syncUrl
    />
  );
}

interface DirectoryProps {
  urlQuery: string;
  urlCategory: string;
  /** Write the search back to the URL. Off for the prerendered fallback. */
  syncUrl?: boolean;
}

function Directory({ urlQuery, urlCategory, syncUrl = false }: DirectoryProps) {
  const router = useRouter();
  const [query, setQuery] = useState(urlQuery);
  const [category, setCategory] = useState(urlCategory);
  const search = useRef<HTMLInputElement>(null);
  // URLs this component wrote itself. Their echo through useSearchParams can
  // arrive after the user has typed further, so it must not be read back.
  const written = useRef(new Set<string>());
  const [seenUrl, setSeenUrl] = useState(`${urlQuery}\u0000${urlCategory}`);
  const matches = searchTools(
    category
      ? tools.filter((tool) => tool.sidebarCategory === category)
      : tools,
    query,
  );
  const filtered = Boolean(query.trim() || category);

  // Follow URL changes the page did not make: the logo link to a bare "/",
  // or Back and Forward between two searches.
  const urlKey = `${urlQuery}\u0000${urlCategory}`;
  if (urlKey !== seenUrl) {
    setSeenUrl(urlKey);
    if (written.current.has(urlKey)) {
      written.current.delete(urlKey);
    } else {
      setQuery(urlQuery);
      setCategory(urlCategory);
    }
  }

  // Keep the URL in step without adding a history entry per keystroke. An
  // unknown category was already dropped by readCategory, so this also
  // removes it from the address bar.
  useEffect(() => {
    if (!syncUrl) return;
    const params = new URLSearchParams();
    if (query) params.set("q", query);
    if (category) params.set("category", category);
    const qs = params.toString();
    const url = `${window.location.pathname}${qs ? `?${qs}` : ""}`;
    if (url !== `${window.location.pathname}${window.location.search}`) {
      // Only a write that changes what the page reads comes back as an echo.
      const key = `${query}\u0000${category}`;
      if (key !== urlKey) written.current.add(key);
      window.history.replaceState(window.history.state, "", url);
    }
  }, [query, category, syncUrl, urlKey]);

  function clearFilters() {
    setQuery("");
    setCategory("");
    search.current?.focus();
  }

  return (
    <div>
      <header className="mb-6">
        <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">
          Tool library
        </h1>
        <p className="mt-2 text-base leading-relaxed text-muted-foreground">
          {tools.length} developer tools. Your text and files stay in your
          browser.
        </p>
      </header>

      <search
        aria-label="Tool directory"
        className="mb-8 flex flex-col gap-2 sm:flex-row"
      >
        <label className="flex min-h-12 min-w-0 flex-1 items-center gap-3 rounded-lg border border-input bg-surface px-4 text-muted-foreground focus-within:border-ring focus-within:ring-1 focus-within:ring-ring">
          <FontAwesomeIcon
            icon={faMagnifyingGlass}
            className="size-4"
            aria-hidden="true"
          />
          <span className="sr-only">Search tools</span>
          <input
            ref={search}
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => {
              // With one result left, Enter is the obvious next step.
              if (event.key === "Enter" && matches.length === 1) {
                trackTool("tool_select", matches[0].href);
                router.push(matches[0].href);
              }
            }}
            aria-describedby="directory-search-hint"
            placeholder="Search tools by name or task"
            className="min-h-11 min-w-0 flex-1 bg-transparent text-base text-foreground placeholder:text-muted-foreground focus-visible:outline-none"
          />
        </label>
        <div className="relative flex sm:w-48">
          <select
            aria-label="Filter by category"
            value={category}
            onChange={(event) => setCategory(event.target.value)}
            className="min-h-11 w-full appearance-none rounded-lg border border-input bg-surface py-2 pr-10 pl-4 text-sm font-medium forced-colors:appearance-auto"
          >
            <option value="">All categories</option>
            {toolCategories.map((item) => (
              <option key={item.slug} value={item.name}>
                {item.name}
              </option>
            ))}
          </select>
          <FontAwesomeIcon
            icon={faChevronDown}
            aria-hidden="true"
            className="pointer-events-none absolute top-1/2 right-4 size-3 -translate-y-1/2 text-muted-foreground forced-colors:hidden"
          />
        </div>
      </search>

      {!filtered && (
        <section
          id="popular-tools"
          aria-labelledby="quick-heading"
          className="mb-8"
        >
          <h2
            id="quick-heading"
            className="mb-3 text-xl font-semibold tracking-tight"
          >
            Quick access
          </h2>
          <div className="grid gap-2 sm:grid-cols-3 sm:gap-3">
            {quickTools.map((tool) => (
              <ToolDirectoryItem key={tool.href} tool={tool} featured />
            ))}
          </div>
        </section>
      )}

      <section id="all-tools" aria-labelledby="directory-heading">
        <div className="mb-3 flex min-h-9 flex-wrap items-center gap-3">
          <h2
            id="directory-heading"
            className="text-xl font-semibold tracking-tight"
          >
            {filtered ? "Search results" : "All tools"}
          </h2>
          <span
            id="directory-search-hint"
            role="status"
            className="text-sm text-muted-foreground"
          >
            {matches.length} {matches.length === 1 ? "tool" : "tools"}
            {matches.length === 1 && query.trim() && " · press Enter to open"}
          </span>
          {filtered && (
            <ToolAction
              icon={faXmark}
              onClick={clearFilters}
              className="ml-auto"
            >
              Clear filters
            </ToolAction>
          )}
        </div>
        {matches.length ? (
          <ul className="directory-list">
            {matches.map((tool) => (
              <li key={tool.href}>
                <ToolDirectoryItem tool={tool} />
              </li>
            ))}
          </ul>
        ) : (
          <p className="rounded-lg border border-border bg-surface p-6 text-muted-foreground">
            No tools match your search. Try another name or category.
          </p>
        )}
      </section>
    </div>
  );
}
