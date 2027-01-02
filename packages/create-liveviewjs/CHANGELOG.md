# create-liveviewjs

## 1.1.2

### Patch Changes

- 35448fc7: Close WebSocket connections with non-1000 code `4000` on server heartbeat timeout (falling back to `phx_error` when a custom `WsAdaptor` lacks `close()`) and suppress zombie heartbeat/event replies while closing, preventing silent `reason: "unjoined"` sessions after tab backgrounding. Add configurable `heartbeatTimeoutMs` (disabled by default in `createWasmWorkerHost` to avoid false-positive timeouts when browser and worker timers pause together), add `close?(code, reason)` to `WsAdaptor` implementations (`NodeWsAdaptor`, `BunWebSocketAdaptor`, `WorkerdWebSocketAdaptor`), and recover from iOS Safari `pagehide` → `visibilitychange` disconnects in the `create-liveviewjs` WASM client template.

## 1.1.1

### Patch Changes

- 93e28f9: Include `@types/phoenix` in scaffolded `devDependencies` so `npm run typecheck` passes out of the box across all runtimes, and mark the optional peer dependency `redis` as external in the `--runtime node` esbuild script so `npm run build` succeeds without `redis` installed.

## 1.1.0

### Minor Changes

- a8506f4: Add the browser-native `liveviewjs/wasm` runtime (`createWasmWorkerHost`, `createWasmSocketTransport`, `BroadcastChannelPubSub`, and `renderStaticRoutes`), make the `liveviewjs` core pure Web-Standard zero-Node using `@noble/hashes` and `Uint8Array` binary upload framing, and add `--runtime wasm` scaffolding to `create-liveviewjs`.

## 1.0.1

### Patch Changes

- 4b6ea51: Ship package READMEs for `liveviewjs` and `create-liveviewjs` on npm (with absolute logo/doc links and updated `npx create-liveviewjs` usage).

## 1.0.0

### Major Changes

- f6eb1a4: Release LiveViewJS 1.0.0 with native TSX/JSX templates, unified Web-Standard runtime adapters (`liveviewjs/{web,node,bun,workerd,vite}`), typed routing and cascading layouts, Vite HMR, hardened origins/cookies/WS guards, modernized `create-liveviewjs` CLI, agent-first docs and `AGENTS.md`, and verified differential protocol parity against Phoenix LiveView `1.2.18` (including configured version advertisement and shared-template rendered trees).
