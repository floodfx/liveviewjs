---
sidebar_position: 8
---

# Async Operations & `AsyncResult`

LiveViewJS provides typed, `AbortSignal`-driven asynchronous operations matching Phoenix LiveView 1.2.18 (`assignAsync`, `startAsync`/`handleAsync`, `cancelAsync`, and declarative `<AsyncResult>` rendering).

## `AsyncResult<T, E>`

An `AsyncResult<T, E>` tracks `{ ok, loading, failed, result }`:

- `AsyncResult.loading(state?)` — creates a loading result (or transitions an existing `ok` result into reloading while preserving `result`).
- `AsyncResult.ok(value)` / `AsyncResult.ok(prev, value)` — marks the result as `ok: true` and stores `value`.
- `AsyncResult.failed(prev, reason)` — clears `loading` and records `failed: reason`.

## Declarative TSX `<AsyncResult>`

```tsx
import { AsyncResult, createLiveView } from "liveviewjs";

export const profileLiveView = createLiveView({
  mount(socket) {
    socket.assignAsync("profile", async (signal) => {
      const res = await fetch("https://api.example.com/profile", { signal });
      return res.json();
    });
  },
  render(ctx) {
    return (
      <AsyncResult
        of={ctx.profile}
        loading={<span>Loading profile...</span>}
        failed={(err) => <span>Error: {String(err)}</span>}>
        {(profile) => <strong>{profile.name}</strong>}
      </AsyncResult>
    );
  },
});
```

## Lifecycle, Cancellation & Disconnect Cleanup

- **Disconnected HTTP SSR**: `socket.assignAsync` sets `AsyncResult.loading()` without spawning background tasks; `socket.startAsync` is a no-op until connected.
- **Connected WebSocket**: `assignAsync` and `startAsync` pass an `AbortSignal` to your task function and push a server `"diff"` when the task settles.
- **Replacement**: starting a new task under the same key or name automatically aborts the previous task's `AbortSignal` and ignores any stale completion.
- **Explicit cancellation**: `socket.cancelAsync(nameOrKey)` aborts the in-flight `AbortController`, suppresses stale completions, and clears `loading` on matching `AsyncResult` assigns.
- **Disconnect cleanup**: closing the WebSocket or leaving the LiveView (`phx_leave`) aborts all in-flight tasks on the LiveView and its stateful `LiveComponent`s.
