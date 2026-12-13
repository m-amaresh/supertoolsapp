# SuperTools Documentation

SuperTools is a browser-first suite of developer tools. The focus is not "as
many tools as possible" but "tools people can trust with real work": fast,
private, consistent, honest about limits, and accessible.

## Which Doc to Read

| Doc                                           | Read it for                                                                  |
| --------------------------------------------- | ---------------------------------------------------------------------------- |
| [Agent Guide](agent-guide.md)                 | **Start here** for any change: rules, new-tool checklist, definition of done |
| [Getting Started](getting-started.md)         | Setup, commands, stack, environment variables, CI                            |
| [Architecture](architecture.md)               | Why: core decisions, the six tool UI rules, the PDF/WASM design              |
| [Technical Reference](technical-reference.md) | Hooks API, SEO and indexing details, testing strategy                        |
| [Privacy](privacy.md)                         | What stays in the browser, storage, consent and GA4 launch checks            |
| [Tool Catalog](tool-catalog.md)               | Route inventory, product direction, non-goals                                |

## Ground Rules for the Docs

- Each fact lives in one place; other pages link to it rather than repeat it.
- The Agent Guide says **what** to do; Architecture and the Technical
  Reference say **why**. They must agree.
- If the docs and the code disagree, fix the mismatch in the same change
  rather than working around it.
