# Agent instructions

**Before adding a tool, refactoring, or changing any UI, read [docs/agent-guide.md](docs/agent-guide.md) and follow it.** It is the binding rulebook for this site: architecture, the tool page layout and interaction rules, the design system, SEO and privacy wiring, tests, and the definition of done. A tool's logic is its own; everything else follows the guide. If the guide and the code disagree, fix both in the same change rather than working around it.

**The existing code is locked.** When adding tools, change only the files listed in the guide's §3.0 and focus on the new tool and its tests. Do not refactor, restyle or "fix" other tools or the shared core along the way; if a new tool seems to need a core change, stop and ask the owner. `src/lib/tool-conformance.test.ts` and `src/lib/source-conventions.test.ts` enforce the guide: fix the code, never the check.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
