---
sidebar_position: 6
---

# Flash Messages

LiveViewJS exposes active flash messages via `meta.flash` in `render(ctx, meta)` and `socket.flash` in lifecycle callbacks (`mount`, `handleParams`, `handleEvent`, `handleInfo`).

## Setting and Clearing Flash

- `await socket.putFlash("info", "Saved")` — sets a flash message on the current LiveView.
- `await socket.clearFlash("info")` (or `await socket.clearFlash()` to clear all keys) — clears flash from the server.
- `<button phx-click="lv:clear-flash" phx-value-key="info">Dismiss</button>` — clears a flash key directly from the client.
- Client-initiated `live_patch` clears active flash automatically (matching Phoenix LiveView `1.2.18`).
- `socket.pushNavigate(...)` transfers active flash across LiveViews over the same WebSocket using a signed `flash` token verified by `SerDe`.
