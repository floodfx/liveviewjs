---
sidebar_position: 1
---

import LiveExample from "@site/src/components/LiveExample";
import {
  LiveViewLoopDiagram,
  RuntimeChoiceGrid,
} from "@site/src/components/DocsVisuals";

# Introduction

LiveViewJS is an open-source framework for building real-time, multiplayer apps in TypeScript and TSX across **Node.js**, **Bun**, **Cloudflare Workers**, and **WebAssembly / Web Workers (`liveviewjs/wasm`)**.

Get SPA-level interactivity with **far less client JavaScript and instant HTML first paint**.

## What is a LiveView?

LiveView keeps UI state and event handling on the server (or in a browser Web Worker) and pushes minimal DOM diffs over a persistent connection.

- **Instant first paint:** Full HTML renders on the initial request.
- **One source of truth:** State lives in one place instead of synced client stores.
- **Tiny updates:** Only changed dynamic values cross the wire.
- **Zero API boilerplate:** No separate REST, GraphQL, or client query layer.

<LiveViewLoopDiagram />

<RuntimeChoiceGrid />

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
        <button type="button" phx-click="decrement">
          -
        </button>
        <button type="button" phx-click="increment">
          +
        </button>
      </div>
    );
  },
});
```

Try it live below (running via `liveviewjs/wasm` in your browser, with a **Source** tab to inspect the code):

<LiveExample path="/counter" title="Interactive Counter LiveView" height={390} />

Ready to build? Jump into [Project Setup](../02-quick-starts/project-setup.md) or explore [Packages & Runtimes](runtimes.md).

## Built-In Capabilities

- **One package, four runtimes:** Node.js (`liveviewjs/node`), Bun (`liveviewjs/bun`), Cloudflare Workers & Durable Objects (`liveviewjs/workerd`), and browser Web Workers (`liveviewjs/wasm`).
- **Typed TSX & static hoisting:** Compile-time static extraction via `liveviewjs/vite`.
- **Real-time PubSub:** In-process PubSub, `BroadcastChannel`, Redis, or Durable Objects.
- **Forms, uploads, streams & async:** Zod validation with recovery, chunked uploads, O(1) DOM streams, and `AbortSignal` async assigns.
- **Client interop:** Zero-latency `JS` commands and typed client hooks via `defineHooks`.

## Protocol Compatibility

LiveViewJS speaks the official Phoenix LiveView wire protocol and ships with the official `phoenix_live_view` client JS. See [Protocol & Compatibility](../13-misc/protocol-and-compatibility.md) for the verified matrix.
