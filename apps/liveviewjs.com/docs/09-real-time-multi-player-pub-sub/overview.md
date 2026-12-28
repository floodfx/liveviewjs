---
sidebar_position: 1
---

import LiveExample from "@site/src/components/LiveExample";

# Overview

LiveViewJS natively supports real-time, multi-player user experiences via runtime-neutral Pub/Sub primitives (`socket.subscribe`, `socket.unsubscribe`, `socket.sendInfo`, and `PubSub.broadcast`) that work across Node, Bun, and Cloudflare Workers (`workerd`).

## Built-in PubSub Implementations

**LiveViewJS** ships with four Pub/Sub options:

- `SingleProcessPubSub` — pure Web-Standard in-memory Pub/Sub (zero Node `events` dependency). Defaults to a shared process-wide bus; pass `{ isolated: true }` for isolated instances in tests or multi-tenant apps.
- `BroadcastChannelPubSub` — Web-Standard `BroadcastChannel`-backed Pub/Sub (exported from `liveviewjs` and `liveviewjs/web`), with graceful fallback to local in-memory fan-out when `BroadcastChannel` is unavailable.
- `createDistributedPubSub(adapter)` — runtime-neutral distributed adapter contract (`PubSubAdapter`) with automatic per-topic reference counting (opens a remote subscription on `0 -> 1` local subscribers and closes it on `1 -> 0`), ideal for Redis, NATS, Postgres `LISTEN/NOTIFY`, or Cloudflare Durable Objects.
- `RedisPubSub` (from `liveviewjs/node`) — Redis-backed Pub/Sub with lazy `redis` loading, clean subscriber connection shutdown on `unsubscribe`, and `close()`.

## Subscribing and Unsubscribing

Subscribe to topics in `mount` (only when `socket.connected` is `true` so HTTP-only renders do not register listeners) and unsubscribe dynamically at any time via `socket.unsubscribe(topic)`:

```tsx
export const roomLiveView = createLiveView<
  { subscribed: boolean; messages: string[] },
  { type: "leave" } | { type: "send-self" },
  { type: "room_msg"; text: string }
>({
  async mount(socket) {
    if (socket.connected) {
      await socket.subscribe("room:lobby");
    }
    socket.assign({ subscribed: socket.connected, messages: [] });
  },
  async handleEvent(event, socket) {
    if (event.type === "leave") {
      await socket.unsubscribe("room:lobby");
      socket.assign({ subscribed: false });
    } else if (event.type === "send-self") {
      socket.sendInfo({ type: "room_msg", text: "local ping" });
    }
  },
  handleInfo(info, socket) {
    socket.assign({ messages: [...socket.context.messages, info.text] });
  },
  render(ctx) {
    return (
      <div>
        <p>{ctx.subscribed ? "Connected to lobby" : "Left lobby"}</p>
        <ul>
          {ctx.messages.map((m) => (
            <li>{m}</li>
          ))}
        </ul>
      </div>
    );
  },
});
```

`socket.subscribe(topic)` is idempotent per socket+topic, and all active subscriptions are automatically unsubscribed when the WebSocket disconnects.

Try subscribing, sending self messages, and broadcasting below (use **Open standalone ↗** in two browser tabs to see real-time cross-tab delivery via `BroadcastChannelPubSub`):

<LiveExample path="/pubsub" title="Interactive PubSub LiveView" height={460} />

## Broadcasting and Custom Distributed Adapters

Broadcast from any LiveView or backend service using `pubSub.broadcast(topic, data)`:

```ts
await pubSub.broadcast("room:lobby", {
  type: "room_msg",
  text: "Hello everyone",
});
```

To plug in any distributed broker, implement `PubSubAdapter` and wrap it with `createDistributedPubSub`:

```ts
import { createDistributedPubSub, PubSubAdapter } from "liveviewjs";

const adapter: PubSubAdapter = {
  async publish(topic, serialized) {
    await broker.publish(topic, serialized);
  },
  async subscribe(topic, onMessage) {
    const sub = await broker.subscribe(topic, onMessage);
    return () => sub.close();
  },
};

export const pubSub = createDistributedPubSub(adapter);
```
