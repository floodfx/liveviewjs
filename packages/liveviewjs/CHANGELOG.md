# liveviewjs

## 1.3.2

### Patch Changes

- 35448fc7: Close WebSocket connections with non-1000 code `4000` on server heartbeat timeout (falling back to `phx_error` when a custom `WsAdaptor` lacks `close()`) and suppress zombie heartbeat/event replies while closing, preventing silent `reason: "unjoined"` sessions after tab backgrounding. Add configurable `heartbeatTimeoutMs` (disabled by default in `createWasmWorkerHost` to avoid false-positive timeouts when browser and worker timers pause together), add `close?(code, reason)` to `WsAdaptor` implementations (`NodeWsAdaptor`, `BunWebSocketAdaptor`, `WorkerdWebSocketAdaptor`), and recover from iOS Safari `pagehide` → `visibilitychange` disconnects in the `create-liveviewjs` WASM client template.

## 1.3.1

### Patch Changes

- 9936896a: Use cookie's current `parseCookie` and `stringifySetCookie` APIs so the web adapter remains compatible with cookie 2.x while retaining support for cookie 1.x.

## 1.3.0

### Minor Changes

- 4922d2d: Add `npx liveviewjs` (`list`, `info`, `add`) CLI binary (`bin.liveviewjs -> ./dist/cli.mjs`), 19 copy-into-project Core UI components (`--core`: `button`, `badge`, `card`, `alert`, `label`, `input`, `checkbox`, `radio-group`, `textarea`, `select`, `dialog`, `sheet`, `tabs`, `accordion`, `dropdown-menu`, `switch`, `table`, `avatar`, `skeleton`), and 16 AI & Agent UI components (`--ai`: `conversation`, `message`, `prompt-input`, `suggestion`, `trace`, `code-block`, `reasoning`, `tool`, `confirmation`, `plan`, `queue`, `sources`, `context`, `checkpoint`, `artifact`, `shimmer`), plus `cn.ts`, Tailwind v4 `theme.css`, and the standard HTML `label` attribute on `HTMLAttributes`. Clarify the CLI `theme.css` next-step message to specify Tailwind v4 stylesheet import.

## 1.2.0

### Minor Changes

- 77911b2: Add zero-dependency `liveviewjs/test` in-memory test harness (`mountTestLiveView` + CSS selector matcher), full Phoenix LiveView `1.2.18` keyed comprehension move (`k`/`kc`/`km`) diffing, `socket.streamAsync()`, typed `<Select>`/`<Textarea>`/`<Checkbox>` TSX form helpers, reproducible `npm run bench` suite, and deterministic async diff-run canonicalization in the compatibility recorder.

### Patch Changes

- c0bdd54: Remove dead pre-`WsHandler` v0.2 socket code, modularize `WsHandler` with typed `WsSocketHost`, enforce zero-Node core purity, fix 4 `fast-check`-discovered diff/comprehension bugs and 4 `WsHandler` concurrency/leak/error-boundary bugs, add nested stateful `LiveComponent` and component-scoped upload support, and expand differential Phoenix `1.2.18` verification to 20 scenarios across Node, Bun, and Cloudflare `workerd`.

## 1.1.0

### Minor Changes

- a8506f4: Add the browser-native `liveviewjs/wasm` runtime (`createWasmWorkerHost`, `createWasmSocketTransport`, `BroadcastChannelPubSub`, and `renderStaticRoutes`), make the `liveviewjs` core pure Web-Standard zero-Node using `@noble/hashes` and `Uint8Array` binary upload framing, and add `--runtime wasm` scaffolding to `create-liveviewjs`.

## 1.0.1

### Patch Changes

- 4b6ea51: Ship package READMEs for `liveviewjs` and `create-liveviewjs` on npm (with absolute logo/doc links and updated `npx create-liveviewjs` usage).

## 1.0.0

### Major Changes

- f6eb1a4: Release LiveViewJS 1.0.0 with native TSX/JSX templates, unified Web-Standard runtime adapters (`liveviewjs/{web,node,bun,workerd,vite}`), typed routing and cascading layouts, Vite HMR, hardened origins/cookies/WS guards, modernized `create-liveviewjs` CLI, agent-first docs and `AGENTS.md`, and verified differential protocol parity against Phoenix LiveView `1.2.18` (including configured version advertisement and shared-template rendered trees).

## 0.10.4

### Patch Changes

- 87b658d: Detect closed sockets and handle more gracefully

## 0.10.3

### Patch Changes

- 4673b8d: Run npm install for deno client-side javascript

## 0.10.2

### Patch Changes

- 10fefe0: Fix package bin, main, types, and files for gen package

## 0.10.1

### Patch Changes

- 2fd427a: Revamp gen package and add deno project generator

## 0.10.0

### Minor Changes

- 921e914: Initial LiveViewJS code gen infrastructure and nodejs project generator

## 0.9.1

### Patch Changes

- 2920d49: Refactor LiveViewServer interface and NodeJS / Deno boilerplate

## 0.9.0

### Minor Changes

- 5689b18: Complete refactoring by adding support for LiveComponents

## 0.8.2

### Patch Changes

- fb4fbaa: Event value can be a non-object, so fix that and add debug hook while we are at it.

## 0.8.1

### Patch Changes

- 0985538: Fix live_patch early return bug and add option onError server config

## 0.8.0

### Minor Changes

- 1068f78: ## Summary
  Largely refactored LiveViewManager and WsMessageRouter into a simpler and better architected WsHandler along with related changes and documentation.

  ## Changes

  Fix refactor update

  Lots of documentation improvements

  More cleanup

  - stop heartbeat on leave
  - add url to LiveSocket
  - reimplement liveNav
  - add liveNav example

  Add support for pushEvents

  - add example in dashboard / nodejs client code to listen for pushEvent

  Add pubSub to config and cleanup

  - make pubSub interface required in WsHandlerConfig
  - update Deno and Node servers with pubSub
  - keep track of pubSub subscriptions through socket
  - unsubscribe to pubSub when liveview closed
  - mark wsHandler as closed and ignore subsequent messages

  Redirect every event through handleMsg

  - add active/queue to attempt to prevent race conditions

  Remove socket.repeat

  Move over live_patch messages

  Refactor upload config and options

  Refactor over upload handler logic

  Bring in handleInfo implementation

  - add PhxReply.diff for handleInfo reply
  - update dashboard example to use setInterval instead of socket.repeat

  Refactor phx event messages

  - add EventPayload type to Phx
  - add diffReply to PhxReply
  - put handleEvent in wsEventHandler
  - ignore LiveComponents for now

  Start refactoring process

  - create Phx Msg and Reply protocol package
  - create WsHandler class to replace LiveViewManager
  - revamp WsAdaptor interface and implementations for Deno and Node
  - start refactor of LiveViewServerAdaptor for Deno and Node

## 0.7.5

### Patch Changes

- 08e4e41: Fix unsubscribe bug with undefined subscriber

## 0.7.4

### Patch Changes

- 6318d39: Fix bug where handleInfo was not being awaited

## 0.7.3

### Patch Changes

- c6f6985: Support Node16+ (add polyfills for fetch and structuredClone)

## 0.7.2

### Patch Changes

- a927c16: Support path params in route
  - Core: Support path params in routes for HTTP and WS
  - Examples: Add "helloNameLiveView" example
  - Express / Deno: Update server integration to use `matchRoute` helper

## 0.7.1

### Patch Changes

- 2385ba3: Fix deepDiff bug where old vs new parts key length is different

## 0.7.0

### Minor Changes

- 9137425: Some renaming and minor API changes

## 0.6.0

### Minor Changes

- bb45657: Upload file support

  - Move minimum supported node version to 18+ (necessary for global `fetch` support)
  - Add support for uploading files to LiveViewJS (and saving to filesystem)
  - New methods to LiveSocket: `allowUpload`, `cancelUpload`, `uploadedEntries`, and `consumeUploadedEntries`
  - Support LiveView protocol messages for uploads: `allow_upload`, `progress`, `phx_join` (upload topic "lvu:")
  - Support phx binary messages for uploads (including serialization/de-serialization)
  - `live_img_preview` and `live_file_input` tags
  - Updated `WsMessageRouter` to require `FileSystemAdaptor` abstraction
  - `photos` example LiveView

  Related updates

  - Experimental `InMemoryChangesetDB` for examples
  - Support render for arrays of non-HtmlSafeString objects (helps debugging)
  - Add `FileSystemAdaptor` to abstract away filesystem across Deno and NodeJS
  - Refactor `SerDe` interface to allow type for serialized data
  - Refactor `LiveViewChangeset` to look for `_target` hints and only show error(s) for `_target` field if present
  - Change `AnyLiveEvent` values to be `any` (expect dev to use zod to parse)
  - Add basic mime and file extension library (using "mime-db" json file)
  - Add `xkcd` example LiveView
  - Revamp Turborepo usage incluing adding consistent package.json scripts and better config
  - Tons of other small improvements and bug fixes

## 0.5.1

### Patch Changes

- 9aa6310: Document JS Commands and minor refactoring

## 0.5.0

### Minor Changes

- b1fa3a7: Add JS Commands to LiveViewJS

## 0.4.4

### Patch Changes

- 9caae42: New patch to test release
- d756d13: add test skip for locally dependent test
