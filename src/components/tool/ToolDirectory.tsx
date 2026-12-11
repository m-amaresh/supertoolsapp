"use client";

import { faMagnifyingGlass } from "@fortawesome/free-solid-svg-icons/faMagnifyingGlass";
import { faXmark } from "@fortawesome/free-solid-svg-icons/faXmark";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { ToolDirectoryItem } from "@/components/tool/ToolDirectoryItem";
import { ToolAction } from "@/components/tool/ToolFields";
import { searchTools } from "@/lib/tool-search";
import { homeTools, toolCategories } from "@/lib/tools";

const tools = homeTools
  .filter((tool) => tool.available)
  .sort((a, b) => a.name.localeCompare(b.name, "en", { numeric: true }));
const shortcuts = [
  "/tools/data/json",
  "/tools/encode/base64",
  "/tools/ids/uuid",
];
const quickTools = shortcuts.flatMap((href) =>
  tools.filter((tool) => tool.href === href),
);

export function ToolDirectory() {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("");
  const search = useRef<HTMLInputElement>(null);
  const restored = useRef(false);
  const matches = searchTools(
    category
      ? tools.filter((tool) => tool.sidebarCategory === category)
      : tools,
    query,
  );
  const filtered = Boolean(query.trim() || category);

  // The search lives in the URL, so Back from a tool returns to the same
  // results instead of an empty library. Read once on mount (the page is
  // static, so the server cannot), then keep the URL in step without adding
  // a history entry per keystroke.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    setQuery(params.get("q") ?? "");
    setCategory(params.get("category") ?? "");
    restored.current = true;
  }, []);

  useEffect(() => {
    if (!restored.current) return;
    const params = new URLSearchParams();
    if (query) params.set("q", query);
    if (category) params.set("category", category);
    const search = params.toString();
    const url = `${window.location.pathname}${search ? `?${search}` : ""}`;
    if (url !== `${window.location.pathname}${window.location.search}`) {
      window.history.replaceState(window.history.state, "", url);
    }
  }, [query, category]);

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
                router.push(matches[0].href);
              }
            }}
            aria-describedby="directory-search-hint"
            placeholder="Search tools by name or task"
            className="min-h-11 min-w-0 flex-1 bg-transparent text-base text-foreground placeholder:text-muted-foreground focus-visible:outline-none"
          />
        </label>
        <select
          aria-label="Filter by category"
          value={category}
          onChange={(event) => setCategory(event.target.value)}
          className="directory-select min-h-11 rounded-lg border border-input bg-surface py-2 pl-4 pr-10 text-sm font-medium sm:w-48"
        >
          <option value="">All categories</option>
          {toolCategories.map((item) => (
            <option key={item.slug} value={item.name}>
              {item.name}
            </option>
          ))}
        </select>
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
