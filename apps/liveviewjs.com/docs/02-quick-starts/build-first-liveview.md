---
sidebar_position: 2
---

# Build Your First LiveView

Let's build a typed, interactive counter LiveView in `app/routes/index.tsx`.

## 1. Define Context, Events, and Render

```tsx
import { createLiveView } from "liveviewjs";

type CounterContext = {
  count: number;
};

type CounterEvents =
  | { type: "increment" }
  | { type: "decrement" }
  | { type: "reset" };

export const indexLiveView = createLiveView<CounterContext, CounterEvents>({
  mount(socket) {
    socket.assign({ count: 0 });
  },
  handleEvent(event, socket) {
    if (event.type === "increment") {
      socket.assign({ count: socket.context.count + 1 });
    } else if (event.type === "decrement") {
      socket.assign({ count: socket.context.count - 1 });
    } else if (event.type === "reset") {
      socket.assign({ count: 0 });
    }
  },
  render(ctx) {
    return (
      <section>
        <h1>Counter</h1>
        <p>
          Current count: <strong id="count">{ctx.count}</strong>
        </p>
        <div>
          <button type="button" phx-click="decrement">
            -1
          </button>
          <button type="button" phx-click="increment">
            +1
          </button>
          <button type="button" phx-click="reset">
            Reset
          </button>
        </div>
      </section>
    );
  },
});

export default indexLiveView;
```

## 2. Register the Route and Layout

Wire `app/routes/` into a cross-runtime module router inside `app/handler.ts`:

```ts
import { createModuleMapRouter, html, safe } from "liveviewjs";
import { createLiveViewHandler } from "liveviewjs/web";
import * as rootLayout from "./routes/_layout";
import * as indexRoute from "./routes/index";

export const router = createModuleMapRouter({
  "_layout.tsx": rootLayout,
  "index.tsx": indexRoute,
});

export const handler = createLiveViewHandler({
  router,
  signingSecret: process.env.SESSION_SECRET ?? "dev-secret",
  htmlPageTemplate: (title, csrf, content) => html`<!DOCTYPE html>
    <html lang="en">
      <head>
        <meta charset="utf-8" />
        <meta name="csrf-token" content="${csrf}" />
        <title>${title.title}</title>
        <script
          defer
          phx-track-static
          type="module"
          src="/assets/client.js"
        ></script>
      </head>
      <body>
        ${safe(content)}
      </body>
    </html>`,
});
```

## 3. Serve on Your Target Runtime

Run `npm run start` and open `http://127.0.0.1:3000`. Click the buttons and watch minimal DOM updates flow over WebSockets with zero client state code.

Continue to [Expand Your LiveView](expand-liveview.md) to add forms, live navigation, and async data.
