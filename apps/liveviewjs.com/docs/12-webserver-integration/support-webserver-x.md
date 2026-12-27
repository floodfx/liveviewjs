---
sidebar_position: 3
---

# Integrating Custom Webservers

Because `WebLiveViewHandler` (`liveviewjs/web`) speaks standard Web `Request`, `Response`, and `URL` objects with zero Node-only startup side effects, integrating any HTTP framework (Fastify, Hono, Koa, custom reverse proxies) takes only a few lines:

1. Forward HTTP requests to `handler.handleHttp(webReq)` and fall back to your existing routes when it returns `null`.
2. On WebSocket upgrades targeting `handler.wsPath` (default `"/live/websocket"`), call `handler.verifyUpgradeRequest(webReq)` first and return `403` if non-null.
3. Wrap the upgraded socket in a `WsAdaptor` and pass it to `handler.createWsHandler(adaptor)`.

## Reference Implementations

Browse the built-in adapters in `packages/liveviewjs/src/`:
- `node/serveNode.ts` — Node.js `node:http` + `ws`
- `node/server.ts` — Express + `ws` (`NodeExpressLiveViewServer`)
- `bun/index.ts` — Bun `Bun.serve` native WebSockets
- `workerd/index.ts` — Cloudflare Workers `WebSocketPair` + Durable Objects

If you'd like first-class support for another server or edge runtime, [open an issue](https://github.com/floodfx/liveviewjs/issues) on GitHub.
