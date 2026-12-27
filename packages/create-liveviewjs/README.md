# create-liveviewjs

*Real-time, multiplayer LiveView apps in TypeScript & TSX for Node.js, Bun, and Cloudflare Workers.*

Scaffold a modern, single-package `liveviewjs` application in seconds:

```bash
npx create-liveviewjs my-app --runtime node
cd my-app
npm install
npm run start
```

## Runtime & CLI Options

Target Node.js, Bun, or Cloudflare Workers (`workerd`), or skip dependency installation with `--no-install`:

```bash
npx create-liveviewjs my-app --runtime node
npx create-liveviewjs my-app --runtime bun
npx create-liveviewjs my-app --runtime workerd
npx create-liveviewjs my-app --runtime node --no-install
```

## What Gets Scaffolded

- Typed `createLiveView` TSX routes (`app/routes/index.tsx`, `app/routes/about.tsx`) with cascading `app/routes/_layout.tsx`
- Unified Web-Standard handler (`app/handler.ts`) and runtime-tailored server entrypoint (`liveviewjs/node`, `liveviewjs/bun`, or `liveviewjs/workerd`)
- Pinned browser client (`phoenix_live_view@1.2.18`) bundled via `esbuild` with `liveViewEsbuildPlugin()`
- Project-level `AGENTS.md` referencing `node_modules/liveviewjs/AGENTS.md` for coding agents

## Learn More

- Documentation: [liveviewjs.com](https://www.liveviewjs.com)
- Source & issues: [github.com/floodfx/liveviewjs](https://github.com/floodfx/liveviewjs)
