---
sidebar_position: 4
---

# Run the Examples

The LiveViewJS repository includes a runnable **TSX Examples Gallery** (`apps/examples`) demonstrating 13 interactive capabilities in one server:

- Counter & internal `sendInfo`
- Checklist
- Stateful & stateless `LiveComponent`s
- Zod form validation & reconnect recovery
- Live navigation (`<Link patch>`, `<Link navigate>`, flash banners)
- O(1) server-memory streams
- Async assigns & `<AsyncResult>`
- Client `JS` commands
- Strongly typed `defineHooks` client interop
- Chunked & external file uploads (`<LiveFileInput>`, `<LiveImgPreview>`)
- Real-time multi-client PubSub
- Tracked static asset change detection (`staticChanged`)
- Typed routing & cascading `_layout.tsx`

## Clone and Launch the Gallery

```bash
git clone https://github.com/floodfx/liveviewjs.git
cd liveviewjs
npm ci
npm run dist
npm --prefix apps/examples run start
```

Open `http://127.0.0.1:4000` in your browser to explore all 13 interactive TSX demos.

## Build & Run the Static WASM Gallery

You can also build the entire 13-example gallery as a zero-server static site powered by `liveviewjs/wasm` (with `@sqlite.org/sqlite-wasm` for uploads and `BroadcastChannelPubSub` for cross-tab PubSub):

```bash
npm --prefix apps/examples run build:wasm
```

This generates pre-rendered static HTML routes plus `client-wasm.js`, `worker-wasm.js`, and `sqlite3.wasm` under `apps/examples/dist-wasm/`. You can also browse the hosted WASM gallery directly at [`/examples/`](pathname:///examples/).

## Run Automated Browser & WASM Smoke Tests

You can verify both the Node server gallery and the static WASM gallery end-to-end in headless Chromium with:

```bash
npm --prefix apps/examples run test:browser
npm --prefix apps/examples run test:wasm
```
