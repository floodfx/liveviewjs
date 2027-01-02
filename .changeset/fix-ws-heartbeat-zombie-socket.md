---
"liveviewjs": patch
"create-liveviewjs": patch
---

Close WebSocket connections with non-1000 code `4000` on server heartbeat timeout (falling back to `phx_error` when a custom `WsAdaptor` lacks `close()`) and suppress zombie heartbeat/event replies while closing, preventing silent `reason: "unjoined"` sessions after tab backgrounding. Add configurable `heartbeatTimeoutMs` (disabled by default in `createWasmWorkerHost` to avoid false-positive timeouts when browser and worker timers pause together), add `close?(code, reason)` to `WsAdaptor` implementations (`NodeWsAdaptor`, `BunWebSocketAdaptor`, `WorkerdWebSocketAdaptor`), and recover from iOS Safari `pagehide` → `visibilitychange` disconnects in the `create-liveviewjs` WASM client template.
