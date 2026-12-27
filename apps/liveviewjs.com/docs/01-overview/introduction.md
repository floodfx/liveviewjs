---
sidebar_position: 1
---

import LiveExample from "@site/src/components/LiveExample";

# Introduction

LiveViewJS is an open-source framework for building real-time, multiplayer LiveView apps in TypeScript and TSX for **Node.js**, **Bun**, **Cloudflare Workers**, and **WebAssembly / Web Workers (`liveviewjs/wasm`)**.

The LiveView approach lets you build applications with rich interactive user experiences like React or Vue, **with far less client-side complexity and far faster first paint**.

## What is a LiveView?

The LiveView pattern, [as popularized in Elixir's Phoenix framework](https://hexdocs.pm/phoenix_live_view/Phoenix.LiveView.html), keeps UI state and event handling on the server (or inside a dedicated browser Web Worker via `liveviewjs/wasm`) and pushes minimal DOM diffs over a persistent socket connection.

Benefits include:
- Extremely fast, SEO-friendly HTML first paint
- Centralized state that stays simple as your app grows
- Tiny incremental updates over WebSockets or in-browser `MessagePort` channels
- No need to build or maintain separate REST/GraphQL APIs or client state stores

Choosing between server runtimes and `liveviewjs/wasm`:
- **Server runtimes (`liveviewjs/node`, `liveviewjs/bun`, `liveviewjs/workerd`)** are ideal when your app needs private secrets, database access, or shared multi-user server authority over the network (with automatic reconnection and form recovery for brief drops).
- **Client-side WASM runtime (`liveviewjs/wasm`)** runs the exact same LiveViewJS engine completely inside a browser Web Worker (optionally paired with WASM SQLite for local persistence)—enabling static sites, offline-first tools, and zero-server interactive playgrounds like the live demos embedded throughout these docs.

## Example "Counter" LiveView

Here is a typed TSX counter in **LiveViewJS**:

```tsx
import { createLiveView } from "liveviewjs";

export const counterLiveView = createLiveView<
  { count: number },
  { type: "increment" } | { type: "decrement" }
>({
  mount(socket) {
    socket.assign({ count: 0 });
  },
  handleEvent(event, socket) {
    const { count } = socket.context;
    if (event.type === "increment") {
      socket.assign({ count: count + 1 });
    } else if (event.type === "decrement") {
      socket.assign({ count: count - 1 });
    }
  },
  render(ctx) {
    return (
      <div>
        <h1>Count is: {ctx.count}</h1>
        <button type="button" phx-click="decrement">-</button>
        <button type="button" phx-click="increment">+</button>
      </div>
    );
  },
});
```

Try the interactive Counter LiveView right here (powered by `liveviewjs/wasm` in your browser, with a **TSX Source** tab to inspect the full code):

<LiveExample path="/counter" title="Interactive Counter LiveView" height={420} />

Even though it uses familiar TSX syntax, every render executes inside the LiveView engine:
- The initial HTML request (or pre-rendered static page) returns full HTML immediately
- The browser automatically upgrades to a persistent WebSocket (or `MessagePort` Worker channel)
- `phx-click` events travel to the LiveView handler and invoke `handleEvent`
- LiveViewJS diffs only the changed dynamic values and patches the DOM in place

Ready to try it? Jump into [Project Setup](../02-quick-starts/project-setup.md) or explore [Packages & Runtimes](runtimes.md).

## Built-In Capabilities

- **Single package across runtimes**: Run the same LiveViews on Node.js (`liveviewjs/node`), Bun (`liveviewjs/bun`), Cloudflare Workers & Durable Objects (`liveviewjs/workerd`), and zero-server browser Web Workers (`liveviewjs/wasm`).
- **Typed TSX & static hoisting**: First-class TypeScript JSX (`jsxImportSource: "liveviewjs"`) with compile-time static extraction via `liveviewjs/vite`.
- **Real-time PubSub**: Broadcast updates across connected clients using in-process PubSub, `BroadcastChannel`, Redis, or Durable Objects.
- **Forms, uploads, streams, and async**: Built-in Zod form validation and recovery, chunked/external file uploads, O(1) memory DOM streams, and `AbortSignal`-driven async assigns.
- **Client interoperability**: Instant DOM transitions with `JS` commands and strongly typed client hooks via `defineHooks`.

## LiveViewJS and Phoenix LiveView

LiveViewJS brings the LiveView programming model and battle-tested browser client interoperability to TypeScript and JavaScript ecosystems across Node.js, Bun, Cloudflare Workers, and WASM. For protocol compatibility details and the verified capability matrix, see [Protocol & Compatibility](../13-misc/protocol-and-compatibility.md).
