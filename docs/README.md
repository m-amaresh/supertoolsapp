# SuperTools Documentation

This is the index: which doc answers which question. SuperTools is a
browser-first suite of developer tools built to be trusted with real work:
fast, private, consistent, honest about limits and accessible.

## Which Doc to Read

| Doc                                           | Read it for                                                                      |
| --------------------------------------------- | -------------------------------------------------------------------------------- |
| [Agent Guide](agent-guide.md)                 | **Start here** for any change: the rules, new-tool checklist, definition of done |
| [Getting Started](getting-started.md)         | Setup, commands, stack, environment variables, deployment, CI                    |
| [Architecture](architecture.md)               | Why: core decisions, the seven tool UI rules, the PDF and WebAssembly design     |
| [Technical Reference](technical-reference.md) | Shared hooks API, SEO mechanics, testing strategy                                |
| [Privacy](privacy.md)                         | What stays in the browser, storage, consent and GA4 launch checks                |
| [Tool Catalog](tool-catalog.md)               | Route inventory, product direction, non-goals                                    |
| [Contributing](../CONTRIBUTING.md)            | What a pull request needs                                                        |

## Ground Rules for the Docs

- Each fact lives in one place; other pages link to it rather than repeat it.
- The Agent Guide says **what** to do; Architecture and the Technical
  Reference say **why** and **how it works**. They must agree.
- If the docs and the code disagree, fix the mismatch in the same change
  rather than working around it.
