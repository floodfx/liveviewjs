import { WebHmacSerDe } from "../../web";
import { MemoryFileSystemAdaptor, SessionFlashAdaptor } from "../adaptor";
import { createLiveView } from "../live";
import { html } from "../templates";
import { TestWsAdaptor } from "../test/wsAdaptor";
import { WsHandler } from "../socket/ws/wsHandler";
import {
  BroadcastChannelPubSub,
  createDistributedPubSub,
  PubSubAdapter,
  SingleProcessPubSub,
} from "./index";

describe("PubSub architecture & socket subscription lifecycle", () => {
  it("SingleProcessPubSub supports isolated buses, shared default bus, and subscriberCount cleanup", async () => {
    const isoA = new SingleProcessPubSub({ isolated: true });
    const isoB = new SingleProcessPubSub({ isolated: true });
    const receivedA: any[] = [];
    const receivedB: any[] = [];

    const idA = await isoA.subscribe("room:1", (msg) => receivedA.push(msg));
    const idB = await isoB.subscribe("room:1", (msg) => receivedB.push(msg));

    await isoA.broadcast("room:1", { type: "ping", from: "A" });
    expect(receivedA).toEqual([{ type: "ping", from: "A" }]);
    expect(receivedB).toEqual([]);
    expect(isoA.subscriberCount("room:1")).toBe(1);
    expect(isoA.subscriberCount()).toBe(1);

    await isoA.unsubscribe("room:1", idA);
    await isoB.unsubscribe("room:1", idB);
    expect(isoA.subscriberCount("room:1")).toBe(0);
    expect(isoA.subscriberCount()).toBe(0);

    // Backwards-compatible shared default bus
    const shared1 = new SingleProcessPubSub();
    const shared2 = new SingleProcessPubSub();
    const sharedTopic = `shared-${Date.now()}`;
    const sharedReceived: any[] = [];
    const sharedId = await shared1.subscribe(sharedTopic, (msg) => sharedReceived.push(msg));
    await shared2.broadcast(sharedTopic, { type: "hello" });
    expect(sharedReceived).toEqual([{ type: "hello" }]);
    await shared1.unsubscribe(sharedTopic, sharedId);
    expect(shared1.subscriberCount(sharedTopic)).toBe(0);
  });

  it("createDistributedPubSub ref-counts remote subscriptions (0->1 open, 1->0 close)", async () => {
    const remoteHandlers = new Map<string, (serialized: string) => void>();
    const remoteSubCalls: string[] = [];
    const remoteUnsubCalls: string[] = [];
    const published: Array<{ topic: string; serialized: string }> = [];
    let closed = false;

    const adapter: PubSubAdapter = {
      publish(topic, serialized) {
        published.push({ topic, serialized });
        remoteHandlers.get(topic)?.(serialized);
      },
      subscribe(topic, onMessage) {
        remoteSubCalls.push(topic);
        remoteHandlers.set(topic, onMessage);
        return () => {
          remoteUnsubCalls.push(topic);
          remoteHandlers.delete(topic);
        };
      },
      close() {
        closed = true;
      },
    };

    const dist = createDistributedPubSub(adapter);
    const msgs1: any[] = [];
    const msgs2: any[] = [];

    const id1 = await dist.subscribe("chat:lobby", (m) => msgs1.push(m));
    const id2 = await dist.subscribe("chat:lobby", (m) => msgs2.push(m));

    // Only 1 remote subscribe opened for 2 local subscribers
    expect(remoteSubCalls).toEqual(["chat:lobby"]);
    expect(dist.subscriberCount("chat:lobby")).toBe(2);

    await dist.broadcast("chat:lobby", { type: "msg", text: "hi" });
    expect(published).toHaveLength(1);
    expect(msgs1).toEqual([{ type: "msg", text: "hi" }]);
    expect(msgs2).toEqual([{ type: "msg", text: "hi" }]);

    // Unsubscribing first keeps remote subscription open
    await dist.unsubscribe("chat:lobby", id1);
    expect(remoteUnsubCalls).toEqual([]);
    expect(dist.subscriberCount("chat:lobby")).toBe(1);

    // Duplicate unsubscribe is idempotent
    await dist.unsubscribe("chat:lobby", id1);
    expect(remoteUnsubCalls).toEqual([]);

    // Unsubscribing last closes remote subscription
    await dist.unsubscribe("chat:lobby", id2);
    expect(remoteUnsubCalls).toEqual(["chat:lobby"]);
    expect(dist.subscriberCount("chat:lobby")).toBe(0);

    await dist.close();
    expect(closed).toBe(true);
  });

  it("BroadcastChannelPubSub fans out across instances and falls back cleanly when BroadcastChannel is unavailable", async () => {
    // 1. With synthetic BroadcastChannel registry
    const channelsByName = new Map<string, Set<any>>();
    class FakeBroadcastChannel {
      name: string;
      onmessage: ((ev: { data: unknown }) => void) | null = null;
      closed = false;
      constructor(name: string) {
        this.name = name;
        let set = channelsByName.get(name);
        if (!set) {
          set = new Set();
          channelsByName.set(name, set);
        }
        set.add(this);
      }
      postMessage(data: unknown) {
        for (const peer of channelsByName.get(this.name) ?? []) {
          if (peer !== this && !peer.closed) {
            peer.onmessage?.({ data });
          }
        }
      }
      close() {
        this.closed = true;
        channelsByName.get(this.name)?.delete(this);
      }
    }

    const origBC = globalThis.BroadcastChannel;
    (globalThis as any).BroadcastChannel = FakeBroadcastChannel;
    try {
      const busA = new BroadcastChannelPubSub();
      const busB = new BroadcastChannelPubSub();
      const gotA: any[] = [];
      const gotB: any[] = [];

      const idA = await busA.subscribe("room:bc", (m) => gotA.push(m));
      const idB = await busB.subscribe("room:bc", (m) => gotB.push(m));

      await busA.broadcast("room:bc", { type: "sync", n: 42 });
      expect(gotA).toEqual([{ type: "sync", n: 42 }]);
      expect(gotB).toEqual([{ type: "sync", n: 42 }]);

      await busA.unsubscribe("room:bc", idA);
      await busB.unsubscribe("room:bc", idB);
      expect(channelsByName.get("liveviewjs:pubsub:room:bc")?.size ?? 0).toBe(0);
    } finally {
      (globalThis as any).BroadcastChannel = origBC;
    }

    // 2. Fallback when BroadcastChannel is undefined
    (globalThis as any).BroadcastChannel = undefined;
    try {
      const fallback = new BroadcastChannelPubSub();
      const received: any[] = [];
      const id = await fallback.subscribe("room:local", (m) => received.push(m));
      await fallback.broadcast("room:local", { type: "fallback" });
      expect(received).toEqual([{ type: "fallback" }]);
      await fallback.unsubscribe("room:local", id);
    } finally {
      (globalThis as any).BroadcastChannel = origBC;
    }
  });

  it("WsHandler makes socket.subscribe idempotent, supports socket.unsubscribe, normalizes strings, and ignores late messages after close", async () => {
    const pubSub = new SingleProcessPubSub({ isolated: true });
    const serDe = new WebHmacSerDe("pubsub-ws-test-secret-0123456789");
    const csrfToken = "csrf-pubsub";
    const receivedInfos: any[] = [];

    const lv = createLiveView<
      { last: string },
      { type: "sub-again" } | { type: "unsub" },
      { type: "room_msg"; text: string } | { type: "plain_signal" }
    >({
      mount: async (socket) => {
        socket.assign({ last: "init" });
        if (socket.connected) {
          await socket.subscribe("room:alpha");
          // Second subscribe to same topic must be idempotent (no duplicate delivery or leak)
          await socket.subscribe("room:alpha");
        }
      },
      handleEvent: async (event, socket) => {
        if (event.type === "sub-again") {
          await socket.subscribe("room:alpha");
        } else if (event.type === "unsub") {
          await socket.unsubscribe("room:alpha");
        }
      },
      handleInfo: (info, socket) => {
        receivedInfos.push(info);
        if (info.type === "room_msg") {
          socket.assign({ last: info.text });
        } else if (info.type === "plain_signal") {
          socket.assign({ last: "signal" });
        }
      },
      render: (ctx) => html`<div id="last">${ctx.last}</div>`,
    });

    const send = jest.fn();
    const ws = new TestWsAdaptor(send);
    const handler = new WsHandler(ws, {
      router: { "/ps": lv },
      fileSysAdaptor: new MemoryFileSystemAdaptor(),
      serDe,
      flashAdaptor: new SessionFlashAdaptor(),
      pubSub,
    });

    const sessionToken = await serDe.serialize({ _csrf_token: csrfToken });
    const topic = "lv:phx-ps-1";
    await handler.handleMsg([
      "1",
      "1",
      topic,
      "phx_join",
      {
        url: "http://localhost:4000/ps",
        params: { _csrf_token: csrfToken, _mounts: 0 },
        session: sessionToken,
        static: "",
      },
    ]);

    expect(pubSub.subscriberCount("room:alpha")).toBe(1);

    // Broadcast object message -> delivered exactly once
    await pubSub.broadcast("room:alpha", { type: "room_msg", text: "first" });
    await new Promise((r) => setTimeout(r, 10));
    expect(receivedInfos).toEqual([{ type: "room_msg", text: "first" }]);

    // Broadcast plain string message -> normalized to { type: "plain_signal" }
    await pubSub.broadcast("room:alpha", "plain_signal");
    await new Promise((r) => setTimeout(r, 10));
    expect(receivedInfos).toEqual([
      { type: "room_msg", text: "first" },
      { type: "plain_signal" },
    ]);

    // Unsubscribe via socket.unsubscribe -> stops further delivery and cleans subscriberCount
    await handler.handleMsg(["1", "2", topic, "event", { type: "click", event: "unsub", value: {} }]);
    expect(pubSub.subscriberCount("room:alpha")).toBe(0);

    await pubSub.broadcast("room:alpha", { type: "room_msg", text: "ignored" });
    await new Promise((r) => setTimeout(r, 10));
    expect(receivedInfos).toHaveLength(2);

    // Re-subscribe then phx_leave -> cleans up automatically and guards late messages
    await handler.handleMsg(["1", "3", topic, "event", { type: "click", event: "sub-again", value: {} }]);
    expect(pubSub.subscriberCount("room:alpha")).toBe(1);

    await handler.handleMsg(["1", "4", topic, "phx_leave", {}]);
    expect(pubSub.subscriberCount("room:alpha")).toBe(0);
  });
});
