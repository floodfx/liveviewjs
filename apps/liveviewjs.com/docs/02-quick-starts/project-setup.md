---
sidebar_position: 1
---

# Project Setup

Create a new TypeScript & TSX LiveViewJS app targeting **Node.js**, **Bun**, or **Cloudflare Workers** in one command using `create-liveviewjs`:

```bash
npx create-liveviewjs my-app --runtime node
cd my-app
npm install
npm run start
```

Target Bun or Cloudflare Workers directly with `--runtime`:

```bash
npx create-liveviewjs my-app --runtime bun
npx create-liveviewjs my-app --runtime workerd
```

## Project Layout

Every scaffolded project uses the single `liveviewjs` package with TSX configured via `jsxImportSource: "liveviewjs"`:

```text
my-app/
├── AGENTS.md                 # Conventions & guardrails for AI coding agents
├── build.mjs                 # Bundles browser client + TSX server with liveViewEsbuildPlugin
├── tsconfig.json             # TypeScript JSX configured with jsxImportSource: "liveviewjs"
└── app/
    ├── client.ts             # Browser LiveSocket bootstrap
    ├── handler.ts            # Runtime-neutral createLiveViewHandler + createModuleMapRouter
    ├── server.ts             # Runtime entrypoint (serveNode / serveBun) or worker.ts (workerd)
    └── routes/
        ├── _layout.tsx       # Root cascading layout
        ├── index.tsx         # Interactive home LiveView
        └── about.tsx         # Secondary route with <Link navigate>
```

## Manual Setup in an Existing Project

Install `liveviewjs` and the browser client dependencies:

```bash
npm install liveviewjs phoenix phoenix_html phoenix_live_view ws
npm install -D esbuild typescript @types/node
```

Enable LiveViewJS TSX in `tsconfig.json`:

```json
{
  "compilerOptions": {
    "jsx": "react-jsx",
    "jsxImportSource": "liveviewjs",
    "strict": true
  }
}
```

Next, follow [Build Your First LiveView](build-first-liveview.md).
