---
sidebar_position: 2
---

import LiveExample from "@site/src/components/LiveExample";

# Client Hooks & Server Interop

Client hooks attach browser JavaScript lifecycle callbacks (`mounted`, `beforeUpdate`, `updated`, `disconnected`, `reconnected`, `destroyed`) to any DOM element with a unique `id` and `phx-hook="HookName"` attribute.

## Defining Typed Hooks with `defineHooks`

Use `defineHooks` from `liveviewjs` to get full TypeScript typing for `this.el`, `this.pushEvent`, `this.pushEventTo`, `this.handleEvent`, and all lifecycle callbacks:

```ts
import { Socket } from "phoenix";
import { LiveSocket } from "phoenix_live_view";
import { defineHooks } from "liveviewjs";

const hooks = defineHooks({
  TelemetryHook: {
    mounted() {
      this.handleEvent<{ note: string }>("server-notify", ({ note }) => {
        console.log("Server pushed:", note);
      });

      this.el.addEventListener("click", () => {
        this.pushEvent("hook-ping", { count: 1 }, (reply) => {
          console.log("Server replied:", reply);
        });
      });
    },
    updated() {},
    disconnected() {},
    reconnected() {},
    destroyed() {},
  },
});

const csrfToken = document
  .querySelector("meta[name='csrf-token']")
  ?.getAttribute("content");
const liveSocket = new LiveSocket("/live", Socket, {
  params: { _csrf_token: csrfToken },
  hooks,
});
liveSocket.connect();
```

## Server ↔ Client Communication (`socket.reply` & `socket.pushEvent`)

LiveViewJS provides bidirectional hook messaging on both `LiveViewSocket` and `LiveComponentSocket`:

- **`socket.reply(payload)`** — attaches a JSON reply payload to the outgoing event response so a client hook's `this.pushEvent(event, data, (reply, ref) => ...)` callback receives the server response directly.
- **`socket.pushEvent({ type, ...payload })`** — emits a server-to-client event delivered to `this.handleEvent(type, (payload) => ...)` on mounted hooks and `window.addEventListener("phx:" + type, ...)`.
- **`phx-update="ignore"`** — tells the client DOM patcher to preserve client-managed DOM subtrees (charts, editors, canvas nodes) across server patches.

```tsx
import { createLiveView } from "liveviewjs";

export const hookLiveView = createLiveView<
  { pings: number },
  { type: "hook-ping"; count: number } | { type: "notify" }
>({
  mount(socket) {
    socket.assign({ pings: 0 });
  },
  handleEvent(event, socket) {
    if (event.type === "hook-ping") {
      socket.assign({ pings: event.count });
      socket.reply({ ack: `pong:${event.count}` });
    } else if (event.type === "notify") {
      socket.pushEvent({ type: "server-notify", note: "hello" });
    }
  },
  render(ctx) {
    return (
      <main>
        <div id="ignored-canvas" phx-update="ignore"></div>
        <div id="hook-el" phx-hook="TelemetryHook">
          Pings: {ctx.pings}
        </div>
        <button type="button" phx-click="notify">
          Notify hook
        </button>
      </main>
    );
  },
});
```

Try bidirectional `pushEvent` replies and server `pushEvent` notifications live below:

<LiveExample path="/hooks" title="Interactive Client Hooks LiveView" height={440} />

## Hook Lifecycle Callbacks

- `mounted` — element has been added to the DOM and the server LiveView has joined.
- `beforeUpdate` — synchronous hook immediately before morphdom patches the element.
- `updated` — element has been patched by the server.
- `disconnected` — LiveView WebSocket disconnected.
- `reconnected` — LiveView WebSocket reconnected and rejoined.
- `destroyed` — element has been removed from the DOM (clean up listeners/timers here).
