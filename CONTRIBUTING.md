# Contributing to SuperTools

What a change needs before it is merged. Tools should feel trustworthy,
predictable and safe to use with sensitive data.

## Before You Start

Read the [Agent Guide](docs/agent-guide.md). It applies to people as much as
to agents. Setup is in [Getting Started](docs/getting-started.md).

The short version:

- Keep tool processing client-side; payloads never leave the browser
- Put logic in `src/lib/` with tests, not in page components
- Use the shared tool scaffold and interaction model; no one-off layouts
- Add and explain limits for expensive operations
- Make no privacy, security or crypto claim the code does not support
- Never use `dangerouslySetInnerHTML` or raw HTML injection
- Update the docs in the same change when behaviour changes
- When adding tools, change only the files in the guide's §3.1 and ask
  before touching the locked core

## Before Opening a Pull Request

Run the checks in [Getting Started](docs/getting-started.md#required-validation),
and the browser tests the change affects
([Agent Guide §3.10](docs/agent-guide.md#310-validate)).

## Pull Requests

Keep descriptions concrete: what changed, why, the risks or tradeoffs, and
how you validated it. Call out any change that touches privacy, SEO, security
or cryptography.

## Security Issues

Do not open public issues for security vulnerabilities. Report them privately
through the repository's security process.
