---
sidebar_position: 3
---

# Packages & Runtimes

LiveViewJS is published as a single unified TypeScript package (`liveviewjs`) with dedicated subpath exports for Web Standard runtimes and servers: **Node.js (24+)**, **Bun (1.3+)**, and **Cloudflare Workers (`workerd`)**.

## Supported Runtimes

The core server engine, TSX renderer, and Web Standard handler (`liveviewjs/web`) avoid Node-only startup side effects so the exact same LiveViews run identically across:

- **Node.js (24+)** — Use `serveNode` (wrapping `node:http` + `ws`) or `NodeExpressLiveViewServer` (Express + `ws`) from `liveviewjs/node`, with `createFileSystemRouter` for disk route discovery and optional `RedisPubSub` for multi-process PubSub.
- **Bun (1.3+)** — Use `serveBun` and `BunWebSocketAdaptor` from `liveviewjs/bun` backed by native `Bun.serve` WebSockets.
- **Cloudflare Workers (`workerd`)** — Use `createWorkerdHandler`, `createWorkerdDurableObjectClass`, and `routeWorkerdToDurableObject` from `liveviewjs/workerd` backed by `WebSocketPair` and WebCrypto HMAC sessions (`liveviewjs/web`).

See [Protocol & Compatibility](../13-misc/protocol-and-compatibility.md) for the live CI-verified runtime matrix.

## Unified `liveviewjs` Subpath Exports

Install a single package:

```bash
npm install liveviewjs
```

| Import path | Purpose |
| --- | --- |
| `liveviewjs` | Core LiveView API (`createLiveView`, `createLiveComponent`, `createModuleMapRouter`, `defineRoute`, `JS`, `AsyncResult`, `Form`, `Input`, `ErrorTag`, `Link`, `LiveFileInput`, `defineHooks`, PubSub, `html`, `safe`) |
| `liveviewjs/jsx-runtime` | Automatic TypeScript JSX/TSX runtime (`jsxImportSource: "liveviewjs"`) |
| `liveviewjs/jsx-dev-runtime` | Development JSX runtime entrypoint |
| `liveviewjs/web` | Runtime-neutral `createLiveViewHandler`, `WebLiveViewHandler`, `isOriginAllowed`, WebCrypto `WebHmacSerDe`, `MemoryFileSystemAdaptor`, signed cookies, and `staticChanged` |
| `liveviewjs/node` | `serveNode`, `NodeExpressLiveViewServer`, `createFileSystemRouter`, `createFileSystemRouterAsync`, `NodeJwtSerDe`, `NodeFileSystemAdaptor`, and lazy-loaded `RedisPubSub` |
| `liveviewjs/bun` | `serveBun` and `BunWebSocketAdaptor` for `Bun.serve` |
| `liveviewjs/workerd` | `createWorkerdHandler`, `createWorkerdDurableObjectClass`, `routeWorkerdToDurableObject`, and `WorkerdWebSocketAdaptor` |
| `liveviewjs/vite` | Compile-time static-hoisting TSX plugins (`liveViewVitePlugin`, `liveViewPlugin`, `liveViewEsbuildPlugin`, `createHotReloadLiveViewProxy`) |

## Quick Runtime Examples

### Web Standard Handler (`liveviewjs/web`)

```ts
import { createLiveViewHandler } from "liveviewjs/web";

export const handler = createLiveViewHandler({
  router,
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

### Cloudflare Workers & Durable Objects (`liveviewjs/workerd`)

```ts
import {
  createWorkerdDurableObjectClass,
  routeWorkerdToDurableObject,
  type WorkerdDurableObjectNamespace,
} from "liveviewjs/workerd";
import { handler } from "./handler";

export const LiveViewRoom = createWorkerdDurableObjectClass(() => handler);

export default {
  fetch(req: Request, env: { LIVEVIEW_ROOM: WorkerdDurableObjectNamespace }) {
    return routeWorkerdToDurableObject(req, env.LIVEVIEW_ROOM, "default");
  },
};
```

## Scaffolding (`create-liveviewjs`)

Scaffold a ready-to-run TypeScript & TSX project for Node.js, Bun, or Cloudflare Workers:

```bash
npx create-liveviewjs my-app --runtime node
npx create-liveviewjs my-app --runtime bun
npx create-liveviewjs my-app --runtime workerd
```
