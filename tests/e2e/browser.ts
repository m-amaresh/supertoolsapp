import {
  type Browser,
  type BrowserContext,
  type BrowserContextOptions,
  chromium,
  firefox,
  type LaunchOptions,
  webkit,
} from "playwright-core";

/**
 * The browser engine the e2e suite runs in, chosen with E2E_BROWSER:
 * `chromium` (the default; also Edge, Opera, Brave), `firefox` (Gecko) or
 * `webkit` (Safari, and every browser on iOS). Together they cover almost
 * every visitor. Each is Playwright's own build for the installed
 * playwright-core, installed with `pnpm browsers:install`, as CI does.
 */
export type Engine = "chromium" | "firefox" | "webkit";

const ENGINES: readonly Engine[] = ["chromium", "firefox", "webkit"];

export const ENGINE: Engine = (() => {
  const name = process.env.E2E_BROWSER?.trim().toLowerCase() || "chromium";
  if (!ENGINES.includes(name as Engine)) {
    throw new Error(
      `E2E_BROWSER must be one of ${ENGINES.join(", ")}, not "${name}".`,
    );
  }
  return name as Engine;
})();

export async function launchBrowser(
  options: LaunchOptions = {},
): Promise<Browser> {
  // Chromium runs the full browser in its new headless mode, not the
  // separate headless shell, so it measures what a real visitor's Chrome does.
  const browser = await { chromium, firefox, webkit }[ENGINE].launch({
    ...(ENGINE === "chromium" ? { channel: "chromium" } : {}),
    ...options,
  });
  if (ENGINE === "webkit") servePlainHttp(browser);
  return browser;
}

/**
 * The production CSP says `upgrade-insecure-requests`, right for the HTTPS
 * site. The tests serve `next start` over plain http://localhost. Chromium
 * and Firefox exempt localhost from the upgrade; WebKit does not, so every
 * script would be fetched over https:// from a server that has none, and no
 * page would hydrate. In WebKit only, drop that one directive from the
 * local server's own responses. The match is by origin, not resource type:
 * WebKit reports a worker's script as "xhr", and a worker keeps the policy
 * of its own script. External https responses, and every redirect, reach
 * the browser untouched.
 */
const LOCAL_HTTP = /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?\//;

function servePlainHttp(browser: Browser) {
  const allowHttp = async (context: BrowserContext) => {
    // Under the parallel suite, a WebKit page load now and then takes more
    // than Playwright's 30 s to reach network idle, on whichever page is
    // loading. Give navigation 60 s, matching the test timeout for WebKit.
    context.setDefaultNavigationTimeout(60_000);
    // blob: and data: URLs (file downloads, previews) never match.
    await context.route(LOCAL_HTTP, async (route) => {
      try {
        // A redirect goes back to the browser, which follows it itself.
        const response = await route.fetch({ maxRedirects: 0 });
        const headers = response.headers();
        const csp = headers["content-security-policy"];
        if (csp?.includes("upgrade-insecure-requests")) {
          headers["content-security-policy"] = csp
            .split(";")
            .filter(
              (directive) => directive.trim() !== "upgrade-insecure-requests",
            )
            .join(";");
        }
        await route.fulfill({ response, headers });
      } catch (error) {
        // A page closed while its request was in flight has nothing left to
        // answer; anything else is a real error.
        if (!isClosedError(error)) throw error;
      }
    });
    // Closing stops the route first, so a handler still running cannot
    // fail after its context has gone.
    const close = context.close.bind(context);
    context.close = async (options) => {
      await context.unrouteAll({ behavior: "ignoreErrors" });
      await close(options);
    };
    return context;
  };
  const newContext = browser.newContext.bind(browser);
  browser.newContext = async (contextOptions) =>
    allowHttp(await newContext(contextOptions));
  browser.newPage = async (pageOptions) => {
    const context = await browser.newContext(pageOptions);
    const page = await context.newPage();
    // As with browser.newPage, closing the page closes its context.
    const closePage = page.close.bind(page);
    page.close = async (options) => {
      await closePage(options);
      await context.close();
    };
    return page;
  };
  const closeBrowser = browser.close.bind(browser);
  browser.close = async (options) => {
    await Promise.all(
      browser
        .contexts()
        .map((context) => context.unrouteAll({ behavior: "ignoreErrors" })),
    );
    await closeBrowser(options);
  };
}

function isClosedError(error: unknown): boolean {
  return (
    error instanceof Error &&
    /Target page, context or browser has been closed|Request context disposed/.test(
      error.message,
    )
  );
}

/**
 * Permissions that let a page read and write the clipboard. Each engine
 * names them differently: Firefox needs none and rejects both names, and
 * WebKit knows only `clipboard-read`.
 */
export const CLIPBOARD_PERMISSIONS: string[] = {
  chromium: ["clipboard-read", "clipboard-write"],
  firefox: [],
  webkit: ["clipboard-read"],
}[ENGINE];

/**
 * Context options the current engine accepts. Firefox has no mobile mode
 * (`isMobile` throws there); the viewport, scale and touch still apply.
 */
export function contextOptions<T extends BrowserContextOptions>(options: T): T {
  if (ENGINE !== "firefox" || !("isMobile" in options)) return options;
  const { isMobile: _ignored, ...rest } = options;
  return rest as T;
}
