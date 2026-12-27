---
sidebar_position: 9
---

# Static Change Tracking (`staticChanged` & `connectParams`)

When deploying a new version of your application, browsers with open LiveView tabs may reconnect to a new server deployment while still holding older JavaScript or CSS bundles in memory. **LiveViewJS** implements Phoenix LiveView `1.2.18`'s `[phx-track-static]` contract via `staticManifest`, `staticChanged(socket)` / `socket.staticChanged`, and `getConnectParams(socket)` / `socket.connectParams`.

## 1. Mark Tracked Assets in Your Page Template

Add the `phx-track-static` attribute to your `<link>` and `<script>` tags:

```html
<head>
  <link rel="stylesheet" phx-track-static href="/assets/app-9f8e7d.css" />
  <script defer phx-track-static type="text/javascript" src="/assets/app-1a2b3c.js"></script>
</head>
```

On WebSocket join and reconnect, `phoenix_live_view` automatically scans `[phx-track-static]` elements and sends their URLs in `params._track_static`.

## 2. Configure `staticManifest` on Your Server

Pass a static manifest object (or a dynamic function returning the latest manifest) mapping logical non-digested asset paths to their latest digested paths:

```ts
// Node (Express)
const liveServer = new NodeExpressLiveViewServer(routes, pageTemplate, signingSecret, titleOptions, {
  staticManifest: {
    "assets/app.js": "assets/app-1a2b3c.js",
    "assets/app.css": "assets/app-9f8e7d.css",
  },
});

// Web / Bun / Cloudflare workerd
const handler = createLiveViewHandler({
  router: routes,
  htmlPageTemplate: pageTemplate,
  signingSecret,
  staticManifest: () => loadLatestAssetManifest(),
});
```

Matching follows Phoenix `1.2.18` `static_changed?/2` semantics:

- Any `?query` string (e.g. `?vsn=d`) is stripped from each client URL.
- Every tracked client URL must end with either a non-digested key or its latest digested value in `staticManifest`.
- If any tracked asset does not match, `socket.staticChanged` (`staticChanged(socket)`) is `true`.

## 3. Prompt Users to Reload in Your LiveView

```tsx
import { createLiveView, getConnectParams, staticChanged } from "liveviewjs";

export const appLiveView = createLiveView<{ stale: boolean; mounts: number }>({
  mount(socket) {
    const connectParams = getConnectParams(socket);
    socket.assign({
      stale: staticChanged(socket),
      mounts: Number(connectParams?._mounts ?? 0),
    });
  },
  render(ctx) {
    return (
      <main>
        {ctx.stale ? (
          <div role="alert">
            A new release is available. Please refresh the page.
          </div>
        ) : null}
      </main>
    );
  },
});
```

During disconnected HTTP renders, `staticChanged(socket)` is always `false` and `getConnectParams(socket)` is always `null`.
