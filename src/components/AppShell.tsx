"use client";

import { usePathname } from "next/navigation";
import { useTheme } from "next-themes";
import { useEffect, useState, useSyncExternalStore } from "react";
import { Header } from "./Header";
import { Sidebar } from "./Sidebar";

/** Below Tailwind's `lg`, the sidebar is an overlay drawer, not a column. */
const DRAWER_QUERY = "(max-width: 1023.98px)";

function subscribeToDrawerQuery(onChange: () => void) {
  const query = window.matchMedia(DRAWER_QUERY);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

function useIsDrawerLayout() {
  return useSyncExternalStore(
    subscribeToDrawerQuery,
    () => window.matchMedia(DRAWER_QUERY).matches,
    () => false,
  );
}

interface AppShellProps {
  children: React.ReactNode;
  /**
   * Passed in from the root layout rather than imported here, so the footer is
   * server-rendered and its link list stays out of this client component's
   * bundle.
   */
  footer?: React.ReactNode;
}

export function AppShell({ children, footer }: AppShellProps) {
  const pathname = usePathname();
  const [sidebar, setSidebar] = useState({ pathname, open: false });
  // Reset during render so the old drawer never commits on a new route.
  // Keeping the reset in state also prevents Back from reopening it later.
  if (sidebar.pathname !== pathname) {
    setSidebar({ pathname, open: false });
  }
  const sidebarOpen = sidebar.pathname === pathname && sidebar.open;
  const setSidebarOpen = (open: boolean) => setSidebar({ pathname, open });
  // While the drawer covers the page, the page and footer leave the tab
  // order, so Tab cannot walk from the last drawer link into content the
  // user cannot see. The header stays live: it is visible above the drawer,
  // and its menu button closes it.
  const isDrawerLayout = useIsDrawerLayout();
  const overlay = sidebarOpen && isDrawerLayout;
  // Escape and the backdrop return focus to the button that opened the
  // drawer. Following a link does not: the new page takes focus instead.
  const dismissSidebar = () => {
    setSidebarOpen(false);
    document.getElementById("sidebar-toggle")?.focus();
  };
  // Wait until mount before reading the resolved theme.
  const [mounted, setMounted] = useState(false);
  const { setTheme, resolvedTheme } = useTheme();

  useEffect(() => {
    setMounted(true);
  }, []);

  const themeMode =
    mounted && resolvedTheme === "dark" ? "dark" : mounted ? "light" : "light";
  const isDarkMode = mounted ? resolvedTheme === "dark" : false;

  const cycleThemeMode = () => {
    setTheme(themeMode === "dark" ? "light" : "dark");
  };

  return (
    <div className="relative min-h-screen overflow-x-clip bg-shell-bg">
      <a
        href="#main-content"
        className="fixed left-3 top-2 z-[60] -translate-y-[180%] rounded-lg border border-border-strong bg-surface px-3 py-2 text-sm font-semibold text-foreground shadow-lg transition-transform duration-150 focus:translate-y-0"
      >
        Skip to main content
      </a>

      <Header
        onMenuClick={() => setSidebarOpen(!sidebarOpen)}
        isSidebarOpen={sidebarOpen}
        mounted={mounted}
        themeMode={themeMode}
        isDarkMode={isDarkMode}
        onThemeToggle={cycleThemeMode}
      />
      <Sidebar
        isOpen={sidebarOpen}
        onClose={() => setSidebarOpen(false)}
        onDismiss={dismissSidebar}
      />

      <main id="main-content" className="pt-14 lg:pl-64" inert={overlay}>
        <div className="mx-auto min-h-[calc(100vh-3.5rem)] w-full max-w-[1440px] px-4 py-5 sm:px-7 sm:py-7 xl:px-10 xl:py-9">
          {children}
        </div>
      </main>
      {footer ? (
        <div className="lg:pl-64" inert={overlay}>
          {footer}
        </div>
      ) : null}
    </div>
  );
}
