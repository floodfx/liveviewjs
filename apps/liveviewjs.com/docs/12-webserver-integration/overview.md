---
sidebar_position: 1
---

# Webserver & Runtime Integration

LiveViewJS separates your application logic from your runtime transport using a single Web Standard handler (`createLiveViewHandler` from `"liveviewjs/web"`). You author your routes, layouts, and LiveViews once, then attach the handler to any supported runtime:

- **Node.js (24+)** — `serveNode` (built-in `node:http` + `ws`) or `NodeExpressLiveViewServer` (Express + `ws`) from `"liveviewjs/node"`.
- **Bun (1.3+)** — `serveBun` and `BunWebSocketAdaptor` from `"liveviewjs/bun"`.
- **Cloudflare Workers & Durable Objects (`workerd`)** — `createWorkerdHandler`, `createWorkerdDurableObjectClass`, and `routeWorkerdToDurableObject` from `"liveviewjs/workerd"`.

## Step 1: Create the Shared Web Handler

```ts
import { createLiveViewHandler } from "liveviewjs/web";
import { router, htmlPageTemplate } from "./app";

export const handler = createLiveViewHandler({
  router,
  htmlPageTemplate,
  signingSecret: process.env.SESSION_SECRET ?? "change-me-in-production",
  allowedOrigins: true, // enforces same-origin WebSocket upgrades when Origin header is present
  cookieOptions: {
    secure: "auto",     // sets Secure automatically on HTTPS / x-forwarded-proto: https
    sameSite: "lax",
  },
  maxWsMessageBytes: 256 * 1024,
});
```

## Step 2: Mount on Your Target Runtime

### Node.js (`liveviewjs/node`)

```ts
import { serveNode } from "liveviewjs/node";
import { handler } from "./handler";

serveNode(handler, {
  port: 3000,
  onFallback(req) {
    // Serve static assets or fall through to custom HTTP routes
    return new Response("Not Found", { status: 404 });
  },
});
```

### Express (`liveviewjs/node`)

```ts
import express from "express";
import { createServer } from "node:http";
import { WebSocketServer } from "ws";
import { NodeExpressLiveViewServer } from "liveviewjs/node";

const app = express();
const liveServer = new NodeExpressLiveViewServer(
  router,
  htmlPageTemplate,
  process.env.SESSION_SECRET ?? "change-me-in-production",
  { title: "My App", suffix: " · LiveViewJS" },
  { allowedOrigins: true }
);

app.use(liveServer.httpMiddleware);

const server = createServer(app);
const wss = new WebSocketServer({ noServer: true });
server.on("upgrade", (req, socket, head) => {
  if (!liveServer.verifyUpgrade(req)) {
    socket.write("HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n");
    socket.destroy();
    return;
  }
  wss.handleUpgrade(req, socket, head, (ws) => liveServer.wsMiddleware(ws));
});
server.listen(3000);
```

### Bun (`liveviewjs/bun`)

```ts
import { serveBun } from "liveviewjs/bun";
import { handler } from "./handler";

serveBun(handler, { port: 3000 });
```

### Cloudflare Workers & Durable Objects (`liveviewjs/workerd`)

Host stateful rooms and shared PubSub inside a Durable Object with `createWorkerdDurableObjectClass` and `routeWorkerdToDurableObject`:

```ts
import {
  createWorkerdDurableObjectClass,
  routeWorkerdToDurableObject,
  type WorkerdDurableObjectNamespace,
} from "liveviewjs/workerd";
import { createAppHandler } from "./handler";

interface Env {
  SESSION_SECRET: string;
  LIVEVIEW_ROOM: WorkerdDurableObjectNamespace;
}

export const LiveViewRoom = createWorkerdDurableObjectClass<Env>(
  (_state, env) => createAppHandler(env?.SESSION_SECRET ?? "dev-secret")
);

export default {
  fetch(req: Request, env: Env) {
    return routeWorkerdToDurableObject(req, env.LIVEVIEW_ROOM, "default");
  },
};
```

## Production Hardening Defaults

Every runtime adapter automatically invokes `handler.verifyUpgradeRequest(req)` before accepting a WebSocket upgrade:

- **Origin verification (`allowedOrigins`)**: defaults to same-origin verification when an `Origin` header is present (returning `403 Forbidden` on mismatch). Also accepts `false`, exact/wildcard allowlists (`["https://app.example.com", "https://*.tenant.example.com"]`), or a custom predicate `(origin, requestUrl) => boolean`. Set `requireOrigin: true` to reject upgrades missing an `Origin` header.
- **Signed cookie hardening (`cookieOptions`)**: `httpOnly: true`, `sameSite: "lax"`, and `secure: "auto"` (enables `Secure` automatically for `https:` requests and `x-forwarded-proto: https`).
- **Payload size guards (`maxWsMessageBytes`)**: enforces a 256 KB default limit on text JSON frames and a 10 MB default limit on binary upload frames before parsing.
