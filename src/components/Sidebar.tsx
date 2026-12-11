"use client";

import { faTableCellsLarge } from "@fortawesome/free-solid-svg-icons/faTableCellsLarge";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useLayoutEffect, useRef } from "react";
import { ToolIcon } from "@/components/tool/ToolIcon";
import { sidebarToolGroups, slugForCategory } from "@/lib/tools";

/** Below Tailwind's `lg`, the sidebar is an overlay drawer, not a column. */
const DRAWER_QUERY = "(max-width: 1023.98px)";

/**
 * Freeze the page behind the open drawer. `overflow: hidden` alone does not
 * stop touch scrolling in iOS Safari, so the body is pinned with
 * `position: fixed` at its current offset, and the offset is restored when
 * the drawer closes. Without this, a swipe that started on the backdrop
 * scrolled the page underneath, and the drawer's own scroll ran on into it.
 */
function lockPageScroll(): () => void {
  const { body, documentElement: html } = document;
  const scrollY = window.scrollY;
  const href = window.location.href;
  const saved = {
    position: body.style.position,
    top: body.style.top,
    left: body.style.left,
    right: body.style.right,
    width: body.style.width,
    overflow: html.style.overflow,
  };
  body.style.position = "fixed";
  body.style.top = `-${scrollY}px`;
  body.style.left = "0";
  body.style.right = "0";
  body.style.width = "100%";
  html.style.overflow = "hidden";
  return () => {
    body.style.position = saved.position;
    body.style.top = saved.top;
    body.style.left = saved.left;
    body.style.right = saved.right;
    body.style.width = saved.width;
    html.style.overflow = saved.overflow;
    // Navigation owns the destination's scroll position. The saved offset
    // belongs only to the exact URL on which this drawer was opened,
    // including its query and hash.
    if (window.location.href === href) {
      window.scrollTo({ top: scrollY, behavior: "instant" });
    }
  };
}

interface SidebarProps {
  isOpen: boolean;
  /** Closes after a link is followed; the new page takes focus. */
  onClose: () => void;
  /** Closes with Escape or the backdrop; focus returns to the menu button. */
  onDismiss: () => void;
}

export function Sidebar({ isOpen, onClose, onDismiss }: SidebarProps) {
  const pathname = usePathname();
  const asideRef = useRef<HTMLElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onDismiss();
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, onDismiss]);

  // Opening the drawer moves focus into it, onto the current page's link so
  // the user starts where they are. At lg the sidebar is a permanent column
  // and opening is not a thing the user did, so focus stays put.
  useEffect(() => {
    if (!isOpen || !window.matchMedia(DRAWER_QUERY).matches) return;
    const aside = asideRef.current;
    const target =
      aside?.querySelector<HTMLElement>('a[aria-current="page"]') ??
      aside?.querySelector<HTMLElement>("a[href]");
    target?.focus();
  }, [isOpen]);

  // Lock the page only while the drawer overlays it; at lg and up the
  // sidebar is a permanent column and the page must keep scrolling. Release
  // during layout cleanup, before the router restores the destination scroll.
  useLayoutEffect(() => {
    if (!isOpen) return;
    const query = window.matchMedia(DRAWER_QUERY);
    let unlock: (() => void) | null = null;
    const sync = () => {
      if (query.matches && !unlock) unlock = lockPageScroll();
      else if (!query.matches && unlock) {
        unlock();
        unlock = null;
      }
    };
    sync();
    query.addEventListener("change", sync);
    return () => {
      query.removeEventListener("change", sync);
      unlock?.();
    };
  }, [isOpen]);

  return (
    <>
      {isOpen && (
        <button
          type="button"
          className="fixed inset-0 z-40 w-full touch-none border-none bg-black/40 lg:hidden"
          onClick={onDismiss}
          aria-label="Close sidebar"
        />
      )}

      <aside
        ref={asideRef}
        id="sidebar-nav"
        aria-label="Tool navigation"
        className={`fixed bottom-0 left-0 top-14 z-40 w-64 border-r border-border bg-surface transition-transform duration-200 ease-out lg:visible lg:translate-x-0 ${
          isOpen ? "visible translate-x-0" : "invisible -translate-x-full"
        }`}
      >
        <nav
          aria-label="Tools"
          className="h-full overflow-y-auto overscroll-contain px-3 py-4"
        >
          <Link
            href="/"
            onClick={onClose}
            aria-current={pathname === "/" ? "page" : undefined}
            className="relative mb-5 flex min-h-10 items-center gap-3 rounded-md px-3 text-sm font-semibold hover:bg-accent aria-[current=page]:bg-accent aria-[current=page]:before:absolute aria-[current=page]:before:inset-y-2 aria-[current=page]:before:left-0 aria-[current=page]:before:w-[3px] aria-[current=page]:before:rounded-r-full aria-[current=page]:before:bg-foreground"
          >
            <FontAwesomeIcon
              icon={faTableCellsLarge}
              className="size-4"
              aria-hidden="true"
            />
            Tool library
          </Link>
          <div className="space-y-5">
            {sidebarToolGroups.map((category) => (
              <div key={category.name}>
                {/* Not a heading: these caption a navigation list, and as <h3>
                    they put eight entries ahead of the page's <h1> in every
                    screen reader's heading outline. */}
                <div
                  id={`nav-group-${slugForCategory(category.name)}`}
                  className="mb-1 px-3 text-xs font-semibold uppercase tracking-wider text-foreground"
                >
                  {category.name}
                </div>
                {/* Named rather than role="group": that role would replace the
                    native list semantics, losing the item count. */}
                <ul
                  aria-labelledby={`nav-group-${slugForCategory(category.name)}`}
                  className="space-y-0.5"
                >
                  {category.tools.map((tool) => {
                    const isActive = pathname === tool.href;
                    const isAvailable = tool.available;

                    return (
                      <li key={tool.href}>
                        {isAvailable ? (
                          <Link
                            prefetch={false}
                            href={tool.href}
                            onClick={onClose}
                            aria-current={isActive ? "page" : undefined}
                            className={`flex min-h-9 items-center gap-3 rounded-md px-3 py-1.5 text-sm transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background ${
                              isActive
                                ? // The bar carries the state: a tint alone is too
                                  // close to the panel to see (WCAG 1.4.11).
                                  "relative before:absolute before:inset-y-2 before:left-0 before:w-[3px] before:rounded-r-full before:bg-foreground bg-accent font-semibold text-accent-foreground"
                                : "font-medium text-foreground hover:bg-accent"
                            }`}
                          >
                            <span
                              className={
                                isActive ? "opacity-100" : "opacity-90"
                              }
                            >
                              <ToolIcon icon={tool.icon} className="size-4" />
                            </span>
                            {tool.sidebarLabel}
                          </Link>
                        ) : (
                          <span className="flex min-h-9 cursor-not-allowed items-center gap-3 rounded-md px-3 py-1.5 text-sm text-muted-foreground">
                            <span className="opacity-65">
                              <ToolIcon icon={tool.icon} className="size-4" />
                            </span>
                            {tool.sidebarLabel}
                          </span>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))}
          </div>
        </nav>
      </aside>
    </>
  );
}
