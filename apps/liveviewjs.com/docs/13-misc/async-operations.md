---
sidebar_position: 8
---

import LiveExample from "@site/src/components/LiveExample";

# Async Operations & `AsyncResult`

LiveViewJS provides typed, `AbortSignal`-driven asynchronous operations (`assignAsync`, colocated typed `startAsync`, `cancelAsync`, and declarative `<AsyncResult>` rendering).

## Quick Start: `assignAsync` & Declarative `<AsyncResult>`

Calling `socket.assignAsync("profile", fn)` inside `mount` immediately initializes `ctx.profile` to a loading state on disconnected HTTP SSR without spawning background work, and runs the async task once connected over WebSocket.

```tsx
import { AsyncResult, createLiveView } from "liveviewjs";

interface Profile {
  name: string;
  role: string;
}

export const profileLiveView = createLiveView<
  { profile: AsyncResult<Profile> },
  { type: "refresh" }
>({
  mount(socket) {
    socket.assignAsync("profile", async (signal) => {
      const res = await fetch("https://api.example.com/profile", { signal });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return (await res.json()) as Profile;
    });
  },
  handleEvent(event, socket) {
    if (event.type === "refresh") {
      // Without { reset: true }, the previous profile stays visible while reloading
      socket.assignAsync("profile", async (signal) => {
        const res = await fetch("https://api.example.com/profile", { signal });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return (await res.json()) as Profile;
      });
    }
  },
  render(ctx) {
    return (
      <section>
        <AsyncResult
          of={ctx.profile}
          loading={<span>Loading profile...</span>}
          failed={(err) => <span>Error: {err}</span>}>
          {(profile, { reloading }) => (
            <p aria-busy={reloading}>
              <strong>{profile.name}</strong> — {profile.role}
              {reloading ? " (Refreshing...)" : ""}
            </p>
          )}
        </AsyncResult>
        <button type="button" phx-click="refresh">
          Refresh
        </button>
      </section>
    );
  },
});
```

Try `assignAsync`, `startAsync`, and cancellation live below:

<LiveExample path="/async" title="Interactive Async Operations LiveView" height={440} />

## Plain-Data Discriminated Union: `AsyncResult<T, E>`

`AsyncResult<T, E>` is a 100% plain-data, `structuredClone`-safe discriminated union over `status`:

| `status` | `ok` | `reloading` | `error` | `result` | Meaning |
| --- | --- | --- | --- | --- | --- |
| `"idle"` | `false` | `false` | `null` | `undefined` | Not yet started (`AsyncResult.idle<T>()`) |
| `"loading"` | `false` | `false` | `null` | `undefined` | Initial load in flight (`AsyncResult.loading()`) |
| `"ok"` | `true` | `false` | `null` | `T` | Resolved value (`AsyncResult.ok(value)`) |
| `"reloading"` | `true` | `true` | `null` | `T` | Reload in flight with prior `result` preserved (`AsyncResult.loading(prev)`) |
| `"failed"` | `false` \| `true` | `false` | `string` | `undefined` \| `T` | Failed initial load or failed reload (`AsyncResult.failed(reason)` / `AsyncResult.failed(prev, reason)`) |

- **Compile-time narrowing**: checking `res.ok`, `res.status === "reloading"`, or `res.status === "failed"` narrows `res.result: T` and `res.error: string` automatically.
- **Clean error text & `structuredClone` safety**: `error` is always a formatted `string` (extracting `.message` from `Error` instances instead of `"Error: ..."`), and `failed` is normalized via `toCloneableFailure` so non-cloneable errors (such as errors carrying closure properties) never throw `DataCloneError` inside `socket.context`.
- **Companion helpers**: `AsyncResult.idle()`, `AsyncResult.loading(prev?, state?)`, `AsyncResult.ok(prev?, value)`, `AsyncResult.failed(prev?, reason)`, and `AsyncResult.cancel(prev)`.

## `<AsyncResult>` Reload & Failure Semantics

`<AsyncResult>` supports `idle`, `loading`, `reloading`, `failed`, and `children` render props with predictable reload/error precedence:

1. **Failed (`status === "failed"`)**: if `failed` is provided, it renders `failed(error, rawReason, staleValue)` — surfacing reload failures immediately rather than silently hiding them behind stale data. If `failed` is omitted and a stale `ok` value exists, it falls back to `children(value, { reloading: false, error, failed })`.
2. **Reloading (`reloading === true`)**: if `reloading` is provided, it renders `reloading(value, loadingState)`; otherwise it renders `children(value, { reloading: true, error: null, failed: null })` so you can keep showing existing data with an inline indicator.
3. **Loaded (`ok === true`)**: renders `children(value, { reloading: false, error: null, failed: null })`.
4. **Initial loading (`status === "loading"`)**: renders `loading(state)`.
5. **Idle (`status === "idle"`)**: renders `idle()`.

## Background Tasks: Colocated `startAsync` & `cancelAsync`

For imperative background jobs that do not map 1:1 to a single `AsyncResult` assign, use the typed 3-argument `socket.startAsync(name, taskFn, onSettle)` so the completion handler stays colocated with the task and receives a strongly typed `AsyncOutcome<T>`:

```tsx
socket.assign({ auditStatus: "running" });
socket.startAsync(
  "audit",
  async (signal) => {
    const res = await fetch("https://api.example.com/audit", { signal });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return (await res.json()) as { score: number };
  },
  (outcome, socket) => {
    if (outcome.ok) {
      socket.assign({ auditStatus: `complete:${outcome.result.score}` });
    } else {
      socket.assign({ auditStatus: `failed:${outcome.error}` });
    }
  }
);

// Cancel the in-flight task at any time
socket.cancelAsync("audit");
```

The 2-argument form `socket.startAsync(name, taskFn)` paired with a top-level `handleAsync(name, outcome, socket)` callback remains fully supported on both `LiveView` and stateful `LiveComponent` for Phoenix LiveView callback parity.

## Lifecycle, Cancellation & Disconnect Cleanup

- **Disconnected HTTP SSR**: `socket.assignAsync` sets `AsyncResult.loading()` without spawning background tasks; `socket.startAsync` is a no-op until connected.
- **Connected WebSocket**: `assignAsync` and `startAsync` pass an `AbortSignal` to your task function and push a server `"diff"` when the task settles.
- **Replacement**: starting a new task under the same key or name automatically aborts the previous task's `AbortSignal` and suppresses any stale completion.
- **Explicit cancellation**: `socket.cancelAsync(nameOrKey)` aborts the in-flight `AbortController`, suppresses stale completions, and transitions matching `AsyncResult` assigns via `AsyncResult.cancel(...)` (`"loading" -> "idle"`, `"reloading" -> "ok"`).
- **Disconnect cleanup**: closing the WebSocket or leaving the LiveView (`phx_leave`) aborts all in-flight tasks on the LiveView and its stateful `LiveComponent`s.
