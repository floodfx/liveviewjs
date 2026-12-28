---
sidebar_position: 7
---

import LiveExample from "@site/src/components/LiveExample";

# LiveView Streams

Streams let you render and update large lists in the browser without keeping the list in server memory. After every render cycle, LiveViewJS automatically prunes pending `inserts` and `deletes` from the server-side stream while Phoenix LiveView's `phx-update="stream"` client runtime patches the DOM in place.

## Defining and Mutating Streams

Use the stream methods on `LiveViewSocket` (or `LiveComponentSocket`):

- `socket.streamConfigure(name, { domId })` — optional custom DOM ID generator (must be called before the first `socket.stream(name, ...)` call). Default DOM IDs are `` `${name}-${item.id}` ``.
- `socket.stream(name, items, options?)` — initializes or appends/prepends items. Supports `{ at, limit, reset, domId, updateOnly }`.
- `socket.streamInsert(name, item, options?)` — inserts a single item or updates an existing DOM node in place (`{ at, limit, updateOnly }`).
- `socket.streamDelete(name, item)` — removes an item by computing its DOM ID.
- `socket.streamDeleteByDomId(name, domId)` — removes an item directly by DOM ID without fetching the original record.

## Rendering Streams in TSX

Render a stream inside a container with `id="..."` and `phx-update="stream"`, iterating `meta.streams.<name>`:

```tsx
import { createLiveView } from "liveviewjs";

interface Item {
  id: number;
  label: string;
}

export const feedLiveView = createLiveView({
  mount(socket) {
    socket.stream<Item>("items", [
      { id: 1, label: "Alpha" },
      { id: 2, label: "Beta" },
    ]);
  },
  handleEvent(event, socket) {
    if (event.type === "prepend") {
      socket.streamInsert(
        "items",
        { id: 3, label: "Gamma" },
        { at: 0, limit: 20 }
      );
    } else if (event.type === "delete") {
      socket.streamDeleteByDomId("items", event.dom_id);
    } else if (event.type === "reset") {
      socket.stream("items", [{ id: 10, label: "Fresh" }], { reset: true });
    }
  },
  render(_ctx, meta) {
    return (
      <ul id="items" phx-update="stream">
        {meta.streams.items.map(([domId, item]: [string, Item]) => (
          <li id={domId}>{item.label}</li>
        ))}
      </ul>
    );
  },
});
```

Try prepending, deleting, and resetting stream items live below:

<LiveExample path="/streams" title="Interactive Streams LiveView" height={460} />

## Rendering & Memory Pruning

- **Disconnected HTTP SSR**: renders all initial items inside `<ul id="items" phx-update="stream">` with their computed `id` attributes.
- **Connected WebSocket**: pushes only the newly inserted, updated, or deleted stream entries (or a reset directive) on each render cycle without retaining the full collection on the server.
- **Unchanged renders**: when a render does not mutate a stream, nothing is sent over the wire for that stream slot.
- **Post-render pruning**: after each render, server-side `inserts`, `deletes`, and `reset` flags are cleared automatically so server memory stays bounded.
