---
sidebar_position: 1
---

import { FiveMethodsGrid } from "@site/src/components/DocsVisuals";

# LiveView API

The entire **LiveViewJS** API is five methods. Only `render` is required; add the others as your view needs state, URL params, user events, or background updates.

<FiveMethodsGrid />

:::tip Smallest Valid LiveView
```ts
const helloLiveView = createLiveView({
  render: () => html`Hello World`,
});
```
:::

:::note TypeScript Examples
Examples use TypeScript for strong autocomplete and type checking across context, events, and server info messages.
:::

## Example Counter LiveView

```ts title="counterLiveView.ts"
import { createLiveView, html } from "liveviewjs";

export const counterLiveView = createLiveView<
  { count: number }, // Context / State
  { type: "increment" } | { type: "decrement" } // User Events
>({
  mount(socket) {
    socket.assign({ count: 0 });
  },
  handleEvent(event, socket) {
    const { count } = socket.context;
    switch (event.type) {
      case "increment":
        socket.assign({ count: count + 1 });
        break;
      case "decrement":
        socket.assign({ count: count - 1 });
        break;
    }
  },
  render({ count }) {
    return html`
      <div>
        <h1>Count is: ${count}</h1>
        <button phx-click="decrement">-</button>
        <button phx-click="increment">+</button>
      </div>
    `;
  },
});
```

## Core Helpers

- **`createLiveView<TContext, TEvents, TInfo>(...)`** defines a typed LiveView with full inference inside every lifecycle method.
- **`html` tagged template** (or TSX) automatically escapes dynamic values against XSS and splits templates into static and dynamic parts for minimal diffs.

Explore each method in detail next: `mount`, `render`, `handleEvent`, `handleInfo`, and `handleParams`.
