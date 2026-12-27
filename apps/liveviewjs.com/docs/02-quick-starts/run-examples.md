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

## Run Automated Browser Smoke Tests

You can verify the gallery end-to-end in headless Chromium with:

```bash
npm --prefix apps/examples run test:browser
```
