---
sidebar_position: 9
---

# Pub/Sub with `handleInfo`

Pub/Sub decouples producers and consumers so multiple connected LiveViews (or background jobs) can push live updates directly into `handleInfo`, which automatically renders and pushes an unsolicited `diff` over the WebSocket.

## Example Real-Time Counter (TSX)

```tsx title="realtimeCounterLiveView.tsx"
import { createLiveView, SingleProcessPubSub } from "liveviewjs";

let count = 0;
const pubSub = new SingleProcessPubSub();

export const rtCounterLiveView = createLiveView<
  { count: number },
  { type: "increment" } | { type: "decrement" } | { type: "leave" },
  { type: "counter"; count: number }
>({
  async mount(socket) {
    socket.assign({ count });
    if (socket.connected) {
      await socket.subscribe("counter");
    }
  },
  async handleEvent(event, socket) {
    if (event.type === "increment") {
      await pubSub.broadcast("counter", {
        type: "counter",
        count: socket.context.count + 1,
      });
    } else if (event.type === "decrement") {
      await pubSub.broadcast("counter", {
        type: "counter",
        count: socket.context.count - 1,
      });
    } else if (event.type === "leave") {
      await socket.unsubscribe("counter");
    }
  },
  handleInfo(info, socket) {
    count = info.count;
    socket.assign({ count });
  },
  render(ctx) {
    return (
      <div>
        <h1>Count is: {ctx.count}</h1>
        <button phx-click="decrement">-</button>
        <button phx-click="increment">+</button>
        <button phx-click="leave">Unsubscribe</button>
      </div>
    );
  },
});
```

## Local `sendInfo` vs Cross-Client `PubSub.broadcast`

- Use `socket.sendInfo(info)` to schedule an asynchronous message delivered only to the current LiveView's `handleInfo`.
- Use `pubSub.broadcast(topic, payload)` to fan out messages to every LiveView currently subscribed to `topic` across the process (or across instances when using `BroadcastChannelPubSub`, `RedisPubSub`, or `createDistributedPubSub`).
- Subscriptions are idempotent per socket+topic, can be stopped at any time with `socket.unsubscribe(topic)`, and are automatically cleaned up on disconnect.

See the [Pub/Sub Overview](/docs/real-time-multi-player-pub-sub/overview) for distributed adapter options.
