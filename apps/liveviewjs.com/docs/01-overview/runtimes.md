---
sidebar_position: 3
---

# Packages & Runtimes

LiveViewJS is published as a single unified TypeScript package (`liveviewjs`) with dedicated subpath exports for Web Standard runtimes and servers: **Node 24+**, **Bun 1.3+**, and **Cloudflare `workerd`**.

## Supported Runtimes

The core server engine, JSX/TSX renderer, and Web Standard handler (`liveviewjs/web`) avoid Node-only startup side effects so the exact same LiveViews run identically across:

- **Node.js (24+)** — Use `serveNode` (wrapping `node:http` + `ws`) or `NodeExpressLiveViewServer` (Express + `ws`) from `liveviewjs/node`, with optional `RedisPubSub` for multi-process PubSub.
- **Bun (1.3+)** — Use `serveBun` and `BunWebSocketAdaptor` from `liveviewjs/bun` backed by `Bun.serve` native WebSockets.
- **Cloudflare `workerd` / Workers** — Use `createWorkerdHandler` and `WorkerdWebSocketAdaptor` from `liveviewjs/workerd` backed by `WebSocketPair` and WebCrypto HMAC sessions (`liveviewjs/web`).

Every runtime is verified differentially against the pinned **Phoenix LiveView 1.2.18** browser client and Elixir oracle in CI.

## Unified `liveviewjs` Subpath Exports

Install a single package:

```bash
npm install liveviewjs
```

| Import path | Purpose |
| --- | --- |
| `liveviewjs` | Core LiveView API (`createLiveView`, `createLiveComponent`, `html`, `JS`, changesets, PubSub, router, diff engine) |
| `liveviewjs/jsx-runtime` | Automatic TypeScript JSX/TSX runtime (`jsxImportSource: "liveviewjs"`) |
| `liveviewjs/jsx-dev-runtime` | Development JSX runtime entrypoint |
| `liveviewjs/web` | Runtime-neutral `createLiveViewHandler`, `WebLiveViewHandler`, WebCrypto `WebHmacSerDe`, signed cookies, and `WebRequestAdaptor` |
| `liveviewjs/node` | `serveNode`, `NodeExpressLiveViewServer`, `NodeJwtSerDe`, `NodeWsAdaptor`, `NodeFileSystemAdaptor`, and lazy-loaded `RedisPubSub` |
| `liveviewjs/bun` | `serveBun` and `BunWebSocketAdaptor` for `Bun.serve` |
| `liveviewjs/workerd` | `createWorkerdHandler` and `WorkerdWebSocketAdaptor` for Cloudflare Workers / `workerd` |
| `liveviewjs/vite` | Compile-time static-hoisting TSX plugins (`liveViewVitePlugin`, `liveViewEsbuildPlugin`, `compileTsxToLiveView`) |

## Quick Runtime Examples

### Web Standard Handler (`liveviewjs/web`)

```ts
import { createLiveViewHandler } from "liveviewjs/web";

export const handler = createLiveViewHandler({
  router: { "/": myLiveView },
  htmlPageTemplate: pageTemplate,
  signingSecret: process.env.SESSION_SECRET ?? "change-me",
});
```

### Node.js (`liveviewjs/node`)

```ts
import { serveNode } from "liveviewjs/node";
import { handler } from "./handler";

serveNode(handler, { port: 3000 });
```

### Bun (`liveviewjs/bun`)

```ts
import { serveBun } from "liveviewjs/bun";
import { handler } from "./handler";

serveBun(handler, { port: 3000 });
```

### Cloudflare `workerd` (`liveviewjs/workerd`)

```ts
import { createWorkerdHandler } from "liveviewjs/workerd";
import { handler } from "./handler";

export default createWorkerdHandler(handler);
```

## Scaffolding (`create-liveviewjs`)

To scaffold a starter LiveViewJS project, use the CLI package `create-liveviewjs`:

```bash
npx create-liveviewjs
```
