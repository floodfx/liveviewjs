# Protocol & Compatibility Reference

This page is the single source of truth on liveviewjs.com for the pinned Phoenix LiveView compatibility baseline, verified cross-runtime matrix, and capability parity ledger.

## Pinned Baseline

- **LiveViewJS release**: `1.3.0`
- **Target Phoenix LiveView**: `1.2.18` (pinned browser client `phoenix_live_view@1.2.18`)
- **Target Phoenix**: `1.8.15`
- **Last reviewed**: `2026-12-27`
- **Capability ledger summary**: **12 supported**, **5 partial** (17 total)

## Verified Runtime Matrix

| Runtime | Pinned Version(s) | Adapter Subpath |
| --- | --- | --- |
| Node.js | 24 | `liveviewjs/node` (`serveNode`, `NodeExpressLiveViewServer`) |
| Bun | 1.3.11 | `liveviewjs/bun` (`serveBun`, `BunWebSocketAdaptor`) |
| Cloudflare Workers (`workerd`) | 1.20261223.1 | `liveviewjs/workerd` (`createWorkerdHandler`, `createWorkerdDurableObjectClass`) |
| Browser Web Worker / WASM | Chromium (ES2022 Web Worker + `MessageChannel`) | `liveviewjs/wasm` (`createWasmWorkerHost`, `createWasmSocketTransport`, `BroadcastChannelPubSub`, `renderStaticRoutes`) |

Every scenario in `compatibility/scenarios.json` is differentially verified against the live Phoenix `1.2.18` Elixir oracle in headless Chromium across Node.js, Bun, and Cloudflare `workerd` with zero console, page, socket, or protocol errors. In addition, `liveviewjs/wasm` runs the exact same LiveViewJS engine inside a browser Web Worker for static sites, offline-first apps, and zero-server interactive playgrounds (verified across all 13 examples in Playwright Chromium).

## Capability Parity Ledger

| Capability ID | Area | Capability | Status | Evidence Categories | Known Gaps |
| --- | --- | --- | --- | --- | --- |
| `assets.static-change-tracking` | Deployment | [Tracked static assets and static_changed behavior](https://hexdocs.pm/phoenix_live_view/1.2.18/Phoenix.LiveView.html#static_changed?/1) | **supported** | 8/8 | — |
| `async.operations` | Async | [Async assigns, tasks, streams, and cancellation](https://hexdocs.pm/phoenix_live_view/1.2.18/Phoenix.LiveView.html#module-async-operations) | **supported** | 8/8 | — |
| `client.hooks` | Client | [Client hooks and DOM patch interoperability](https://hexdocs.pm/phoenix_live_view/1.2.18/js-interop.html) | **supported** | 8/8 | — |
| `client.js-commands` | Client | [Phoenix LiveView JS command parity](https://hexdocs.pm/phoenix_live_view/1.2.18/Phoenix.LiveView.JS.html) | **supported** | 8/8 | — |
| `collections.streams` | Collections | [Streams and stream DOM semantics](https://hexdocs.pm/phoenix_live_view/1.2.18/Phoenix.LiveView.html#module-streams) | **partial** | 8/8 | Add component-scoped stream browser fixtures |
| `components.stateful-and-stateless` | Components | [Stateful and stateless component composition](https://hexdocs.pm/phoenix_live_view/1.2.18/Phoenix.LiveComponent.html) | **supported** | 8/8 | — |
| `developer-experience.typed-api` | Developer Experience | [Idiomatic, strongly typed TypeScript and JavaScript APIs](https://hexdocs.pm/phoenix_live_view/1.2.18/Phoenix.LiveView.html) | **partial** | 8/8 | Eliminate remaining public any-based types in legacy socket and component APIs |
| `forms.validation-and-recovery` | Forms | [Forms, validation, recovery, debounce, and throttle](https://hexdocs.pm/phoenix_live_view/1.2.18/form-bindings.html) | **partial** | 8/8 | Add differential browser scenario for phx-trigger-action expected-unload submission |
| `lifecycle.callbacks` | Lifecycle | [Mount, params, events, messages, connected state, and termination](https://hexdocs.pm/phoenix_live_view/1.2.18/Phoenix.LiveView.html#module-life-cycle) | **supported** | 8/8 | — |
| `messaging.pubsub` | Messaging | [Server messages, PubSub, and distribution boundaries](https://hexdocs.pm/phoenix_live_view/1.2.18/Phoenix.LiveView.html#c:handle_info/2) | **supported** | 8/8 | — |
| `navigation.patch-and-redirect` | Navigation | [Patch, redirect, flash, title, history, and reconnect behavior](https://hexdocs.pm/phoenix_live_view/1.2.18/live-navigation.html) | **partial** | 8/8 | Add differential cross-layout HTTP redirect fallback scenario |
| `protocol.client-interoperability` | Protocol | [Protocol and browser-client interoperability](https://hexdocs.pm/phoenix_live_view/1.2.18/Phoenix.LiveView.html) | **supported** | 8/8 | — |
| `rendering.diff-and-statics` | Rendering | [Diff rendering, comprehensions, and template statics](https://hexdocs.pm/phoenix_live_view/1.2.18/Phoenix.LiveView.Engine.html) | **supported** | 8/8 | — |
| `routing.typed-params-and-layouts` | Routing | [Typed route params, layouts, and cross-runtime discovery](https://hexdocs.pm/phoenix_live_view/1.2.18/Phoenix.LiveView.Router.html) | **supported** | 8/8 | — |
| `runtime.adapters` | Runtime | [Production adapters for Node, Bun, and Cloudflare workerd](https://hexdocs.pm/phoenix_live_view/1.2.18/Phoenix.LiveView.Socket.html) | **supported** | 8/8 | — |
| `testing.browser-and-runtime` | Testing | [Black-box browser and cross-runtime verification](https://hexdocs.pm/phoenix_live_view/1.2.18/Phoenix.LiveViewTest.html) | **partial** | 8/8 | Expand browser matrix to Firefox and WebKit beyond Chromium |
| `uploads.lifecycle` | Uploads | [Upload selection, progress, cancellation, and consumption](https://hexdocs.pm/phoenix_live_view/1.2.18/uploads.html) | **supported** | 8/8 | — |
