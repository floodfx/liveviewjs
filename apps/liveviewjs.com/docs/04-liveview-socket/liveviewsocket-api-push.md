---
sidebar_position: 3
---

# LiveViewSocket API — Push & Live Navigation

LiveViewJS implements Phoenix LiveView `1.2.18` live navigation (`<Link patch>`, `<Link navigate>`, `pushPatch`, `pushNavigate`, `redirect`), page title updates (`pageTitle`), and signed flash transfer across live navigation.

## Navigation & Push Methods

| Method | Description |
| --- | --- |
| `pushEvent(pushEvent)` | Pushes a custom event (`phx:<type>`) from the server to client hooks or `window` listeners. |
| `pushPatch(path, params?, replaceHistory?)` | Updates the browser URL in-place, runs `handleParams`, pushes `live_patch`, and sends a minimal diff without remounting the LiveView. |
| `pushNavigate(path, params?, replaceHistory?)` | Navigates to another LiveView over the existing WebSocket connection (`live_redirect`), transferring active flash via a signed token. `pushRedirect` is an alias for `pushNavigate`. |
| `redirect(to)` (on `WsLiveViewSocket`) | Performs a full HTTP redirect on the browser (`{ redirect: { to } }`). |
| `pageTitle(title)` | Updates `<title>` on both disconnected HTTP SSR and connected WebSocket diffs (`{ t }`). |

## TSX `<Link>` Component

Import `<Link>` from `"liveviewjs"` to render Phoenix LiveView `1.2.18` navigation links:

```tsx
import { Link } from "liveviewjs";

<nav>
  <Link patch="/items?tab=details">Patch current LiveView</Link>
  <Link navigate="/settings" replace>Navigate to another LiveView</Link>
  <Link href="https://liveviewjs.com">Standard HTTP link</Link>
</nav>
```

## Server-Initiated Patch & Navigation

```tsx
async handleEvent(event, socket) {
  if (event.type === "save") {
    await socket.putFlash("info", "Saved");
    await socket.pushPatch("/items", new URLSearchParams({ tab: "saved" }));
  } else if (event.type === "done") {
    await socket.putFlash("info", "Moved");
    await socket.pushNavigate("/summary");
  }
}
```

- Client-initiated `live_patch` (`<Link patch>` or browser back/forward `popstate`) clears active flash, updates `socket.url`, invokes `handleParams`, and replies with only the changed diff and title (`t`).
- Server-initiated `pushNavigate` serializes any active flash messages with your configured `SerDe` into `live_redirect.flash`, which the destination LiveView automatically deserializes on `phx_join` into `meta.flash` and `socket.flash`.
