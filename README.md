# SuperTools

<p align="center">
  <a href="https://github.com/m-amaresh/supertoolsapp/actions/workflows/ci.yml">
    <img src="https://img.shields.io/github/actions/workflow/status/m-amaresh/supertoolsapp/ci.yml?style=for-the-badge&label=CI&logo=github" />
  </a>
  <a href="https://www.supertoolsapp.com">
    <img src="https://img.shields.io/badge/Vercel-deployed-000000?style=for-the-badge&logo=vercel&logoColor=white" />
  </a>
  <br/>
  <img src="https://img.shields.io/badge/node-26.15.1-339933?style=for-the-badge&logo=node.js&logoColor=white" />
  <img src="https://img.shields.io/badge/Next.js-16.x.x-black?style=for-the-badge&logo=next.js&logoColor=white" />
</p>

A fast, privacy-first suite of developer utilities that run entirely in your browser. Tool inputs and files stay on your device.

- **61 tools** across generators, encoding, crypto, post-quantum crypto, PDF, data, text, network and time — see the [Tool Catalog](docs/tool-catalog.md)
- **Client-side processing** — text, files, tokens and secrets are transformed locally, never sent to a server ([how](docs/privacy.md))
- **One consistent UI** — every tool follows the same layout and interaction rules

## Quick Start

Requires Node.js `26.15.1` and pnpm `12.30.1`.

```bash
pnpm install
pnpm dev        # http://localhost:3100
```

Commands, environment variables and CI are in [Getting Started](docs/getting-started.md).

## Documentation

Start with the [documentation index](docs/README.md). Anyone changing the code
reads the [Agent Guide](docs/agent-guide.md) first; pull requests follow
[CONTRIBUTING.md](CONTRIBUTING.md).

## Author

Built and maintained by [Amaresh Mohapatra](https://www.amaresh.me).
