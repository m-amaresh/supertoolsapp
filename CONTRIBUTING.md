# Contributing to SuperTools

SuperTools is intentionally opinionated. The product is small, but the
standards are not: tools should feel trustworthy, predictable and safe to use
with sensitive data.

## Before You Start

Read the [Agent Guide](docs/agent-guide.md). It applies to people as much as
to agents: the ground rules, the checklist for adding a tool, the tool page
layout and interaction rules, the design system, and the definition of done.
Setup is in [Getting Started](docs/getting-started.md).

The short version:

- Keep tool processing client-side; payloads never leave the browser
- Put logic in `src/lib/` with tests, not in page components
- Use the shared tool scaffold and interaction model; no one-off layouts
- Add and explain limits for expensive operations
- Make no privacy, security or crypto claim the code does not support
- Never use `dangerouslySetInnerHTML` or raw HTML injection
- Update the docs in the same change when behaviour changes
- When adding tools, leave the existing code alone: change only the files in
  the guide's §3.0 and ask before touching the locked core

## Before Opening a Pull Request

```bash
pnpm lint
pnpm test:run
pnpm typecheck
pnpm build
pnpm test:e2e
```

All five must pass. `test:e2e` needs the build from the step before it.

## Pull Requests

Keep descriptions concrete:

- What changed
- Why it changed
- Risks or tradeoffs
- How you validated it

If a change touches privacy, SEO, security or cryptography, call that out
explicitly.

## Security Issues

Do not open public issues for security vulnerabilities. Report them privately
through the repository's security process.
