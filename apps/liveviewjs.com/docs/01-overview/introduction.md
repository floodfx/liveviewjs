---
sidebar_position: 1
---

# Introduction

LiveViewJS is an open-source TypeScript and TSX framework for building real-time, server-rendered web applications on **Node.js**, **Bun**, and **Cloudflare Workers**.

The LiveView approach lets you build applications with rich interactive user experiences like React or Vue, **with far less client-side complexity and far faster first paint**.

## What is a LiveView?

The LiveView pattern, [as popularized in Elixir's Phoenix framework](https://hexdocs.pm/phoenix_live_view/Phoenix.LiveView.html), keeps UI state and event handling on the server and pushes minimal DOM diffs over a persistent WebSocket connection.

Benefits include:
- Extremely fast, SEO-friendly HTML first paint
- Server-authoritative state that stays simple as your app grows
- Tiny incremental updates over WebSockets
- No need to build or maintain separate REST/GraphQL APIs or client state stores

Trade-offs:
- Requires a server runtime (not suited for pure static sites)
- Requires network connectivity for live interactions (with automatic reconnection and form recovery for brief drops)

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

And here is what that LiveView looks like in a browser:
![LiveView Counter Example Screen Recording](/img/screenshots/liveviewjs_counter_liveview_rec.gif)

Even though it uses familiar TSX syntax, every render executes on the server:
- The initial HTTP request returns full server-rendered HTML
- The browser automatically upgrades to a persistent WebSocket connection
- `phx-click` events travel to the server and invoke `handleEvent`
- LiveViewJS diffs only the changed dynamic values and patches the DOM in place

Ready to try it? Jump into [Project Setup](../02-quick-starts/project-setup.md) or explore [Packages & Runtimes](runtimes.md).

## Built-In Capabilities

- **Single package across runtimes**: Run the same LiveViews on Node.js (`liveviewjs/node`), Bun (`liveviewjs/bun`), and Cloudflare Workers & Durable Objects (`liveviewjs/workerd`).
- **Typed TSX & static hoisting**: First-class TypeScript JSX (`jsxImportSource: "liveviewjs"`) with compile-time static extraction via `liveviewjs/vite`.
- **Real-time PubSub**: Broadcast updates across connected clients using in-process PubSub, `BroadcastChannel`, Redis, or Durable Objects.
- **Forms, uploads, streams, and async**: Built-in Zod form validation and recovery, chunked/external file uploads, O(1) memory DOM streams, and `AbortSignal`-driven async assigns.
- **Client interoperability**: Instant DOM transitions with `JS` commands and strongly typed client hooks via `defineHooks`.

## LiveViewJS and Phoenix LiveView

LiveViewJS brings the LiveView programming model and battle-tested browser client interoperability to TypeScript and JavaScript ecosystems across Node.js, Bun, and Cloudflare Workers. For protocol compatibility details and the verified capability matrix, see [Protocol & Compatibility](../13-misc/protocol-and-compatibility.md).
