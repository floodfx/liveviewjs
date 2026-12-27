---
sidebar_position: 2
---

# Web Handler & Server Adaptors

LiveViewJS exposes two complementary integration layers:

1. **`WebLiveViewHandler` (`liveviewjs/web`)** — the recommended Web Standard `Request`/`Response` + `WsAdaptor` foundation used by `serveNode`, `serveBun`, and `createWorkerdHandler`.
2. **`LiveViewServerAdaptor` (`liveviewjs`)** — middleware-oriented adaptor implemented by `NodeExpressLiveViewServer` (`liveviewjs/node`) for existing Express applications.

## Using `WebLiveViewHandler` Directly

`createLiveViewHandler(options)` returns a `WebLiveViewHandler` with four core methods:

- `handler.handleHttp(req: Request): Promise<Response | null>` — matches LiveView routes (including cascading layouts and redirects), returns `null` when no route matches so your server can fall through to static assets or other endpoints.
- `handler.fetch(req: Request): Promise<Response>` — Web Standard `fetch` entrypoint returning `404` for unmatched paths.
- `handler.verifyUpgradeRequest(req: Request): Response | null` — checks the WebSocket upgrade `Origin` header against `allowedOrigins` / `requireOrigin`, returning a `403 Forbidden` response when disallowed.
- `handler.createWsHandler(adaptor: WsAdaptor): WsHandler` — attaches a runtime WebSocket connection (`NodeWsAdaptor`, `BunWebSocketAdaptor`, `WorkerdWebSocketAdaptor`, or a custom `WsAdaptor`) to the LiveView session engine.

## Custom WebSocket Adaptor (`WsAdaptor`)

To integrate a custom server framework, implement the 4-method `WsAdaptor` interface:

```ts
import type { WsAdaptor, WsCloseListener, WsMsgListener } from "liveviewjs";

export class CustomWsAdaptor implements WsAdaptor {
  send(message: string, errorHandler?: (err: unknown) => void): void {
    // send text frame over your runtime WebSocket
  }
  subscribeToMessages(msgListener: WsMsgListener): void {
    // invoke msgListener(Buffer.from(data), isBinary) for incoming frames
  }
  subscribeToClose(closeListener: WsCloseListener): void {
    // invoke closeListener() on socket close
  }
  isClosed(): boolean {
    return false;
  }
}
```
