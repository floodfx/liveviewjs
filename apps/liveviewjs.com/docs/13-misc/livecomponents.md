---
sidebar_position: 2
---

# Live Components & TSX Composition

LiveViewJS supports both **stateless TSX function components** (`LiveViewFC`) for pure UI composition and **stateful `LiveComponent`s** (`createLiveComponent`) with isolated state, targeted events, batch `preload`, and `sendUpdate` — matching Phoenix LiveView `1.2.18` wire semantics.

## Stateless TSX Function Components (`LiveViewFC`)

Use plain TypeScript function components (`LiveViewFC<Props>`) for reusable markup, slots, and layout primitives. Single-root function components automatically participate in Phoenix LiveView `1.2.x` root change tracking (`r: 1`) and static template pooling (`p`).

```tsx
import { JSXChild, LiveViewFC } from "liveviewjs";

const Panel: LiveViewFC<{ title: string; header?: JSXChild; footer?: JSXChild }> = ({
  title,
  header,
  footer,
  children,
}) => (
  <section class="panel">
    <header class="panel-header">
      <h2>{title}</h2>
      {header}
    </header>
    <div class="panel-body">{children}</div>
    {footer && <footer>{footer}</footer>}
  </section>
);
```

## Stateful `LiveComponent` API

Create a stateful component with `createLiveComponent<TContext, TEvents, TInfos>(...)` and mount it with an `id` via `meta.live_component` (or batch-load sibling instances via `meta.live_components`):

- `preload(assignsList)` (optional) — batch-loads data for sibling instances before `mount` / `update` (solving N+1 queries when used with `meta.live_components`).
- `mount(socket)` (optional) — runs once when a stateful component first mounts (every render for stateless `LiveComponent`s).
- `update(socket, assigns)` (optional) — runs on initial mount, subsequent parent re-renders, and `socket.sendUpdate(...)`. Incoming parent assigns (excluding `id`) are merged into `socket.context` and also passed as the second `assigns` argument.
- `handleEvent(event, socket)` (optional) — handles events targeted at this component via `phx-target={meta.myself}` or a DOM selector.
- `render(context, meta)` (required) — returns a `LiveViewTemplate` (TSX or `html` tagged template literal) with a single root HTML element.

### Lifecycle

- **First load**: `preload => mount => update(socket, assigns) => render`
- **Subsequent parent renders / `sendUpdate`**: `preload => update(socket, assigns) => render`
- **Targeted events (`phx-target={meta.myself}`)**: `handleEvent => render`

### Targeting, Parent Info & `sendUpdate`

```tsx
import { createLiveComponent, createLiveView } from "liveviewjs";

type CardContext = { cardId: string; title: string; clicks: number; note: string };
type CardEvents = { type: "bump" } | { type: "notify" };
type ParentInfo = { type: "card_notified"; cardId: string; clicks: number };

const CounterCard = createLiveComponent<CardContext, CardEvents, ParentInfo>({
  preload(assignsList) {
    return assignsList.map((a) => ({ ...a, note: a.note ?? "ready" }));
  },
  mount(socket) {
    socket.assign({ clicks: 0, note: socket.context.note ?? "ready" });
  },
  update(socket, assigns) {
    if (assigns) socket.assign(assigns);
  },
  handleEvent(event, socket) {
    if (event.type === "bump") {
      socket.assign((ctx) => ({ clicks: ctx.clicks + 1 }));
    } else if (event.type === "notify") {
      socket.sendParentInfo({
        type: "card_notified",
        cardId: socket.context.cardId,
        clicks: socket.context.clicks,
      });
    }
  },
  render(ctx, meta) {
    return (
      <article id={`card-${ctx.cardId}`} class="counter-card">
        <h3>{ctx.title}</h3>
        <output>{ctx.clicks}</output>
        <p>{ctx.note}</p>
        <button type="button" phx-click="bump" phx-target={meta.myself}>
          Bump
        </button>
        <button type="button" phx-click="notify" phx-target={meta.myself}>
          Notify Parent
        </button>
      </article>
    );
  },
});

export const CardsLiveView = createLiveView<{ lastEvent: string }, never, ParentInfo>({
  mount(socket) {
    socket.assign({ lastEvent: "none" });
  },
  async handleInfo(info, socket) {
    if (info.type === "card_notified") {
      const summary = `${info.cardId}:${info.clicks}`;
      socket.assign({ lastEvent: summary });
      // Push updated assigns directly to another mounted stateful component
      await socket.sendUpdate(CounterCard, { id: "beta", note: `synced:${summary}` });
    }
  },
  async render(ctx, meta) {
    const cards = await meta.live_components!(CounterCard, [
      { id: "alpha", cardId: "alpha", title: "Alpha" },
      { id: "beta", cardId: "beta", title: "Beta" },
    ]);
    return (
      <main>
        <p>{ctx.lastEvent}</p>
        <div id="cards">{cards}</div>
      </main>
    );
  },
});
```

### Wire-Protocol Parity (`1.2.18`)

- Stateful `LiveComponent` roots emit `data-phx-component="<cid>"` on disconnected HTTP SSR and `r: 1` inside `c[cid]` on WebSocket joins so Phoenix LiveView `1.2.18` DOM targeting (`phx-target={meta.myself}`) works identically.
- Sibling instances of the same component share static templates via positive (`s: 1`) and negative (`s: -1`) CID references.
- Component teardown (`cids_will_destroy` and `cids_destroyed`) prunes destroyed component state on the server.
