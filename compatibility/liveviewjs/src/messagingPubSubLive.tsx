import { createLiveView } from "liveviewjs";
import { sharedPubSub } from "./sharedPubSub";

const TOPIC = "oracle:pubsub:lobby";

export type MessagingPubSubContext = {
  connection: "connected" | "disconnected";
  subscribed: boolean;
  lastMessage: string;
  selfCount: number;
  peerCount: number;
};

export type MessagingPubSubEvents =
  | { type: "send-self" }
  | { type: "broadcast-room" }
  | { type: "leave-room" };

export type MessagingPubSubInfos =
  | { type: "self_ping"; count: number }
  | { type: "room_broadcast"; text: string };

export const messagingPubSubLiveView = createLiveView<
  MessagingPubSubContext,
  MessagingPubSubEvents,
  MessagingPubSubInfos
>({
  async mount(socket) {
    let subscribed = false;
    if (socket.connected) {
      await socket.subscribe(TOPIC);
      subscribed = true;
    }
    socket.assign({
      connection: socket.connected ? "connected" : "disconnected",
      subscribed,
      lastMessage: "none",
      selfCount: 0,
      peerCount: 0,
    });
  },

  async handleEvent(event, socket) {
    if (event.type === "send-self") {
      const next = socket.context.selfCount + 1;
      socket.sendInfo({ type: "self_ping", count: next });
    } else if (event.type === "broadcast-room") {
      await sharedPubSub.broadcast(TOPIC, { type: "room_broadcast", text: "wave-4-hello" });
    } else if (event.type === "leave-room") {
      await socket.unsubscribe(TOPIC);
      socket.assign({ subscribed: false });
    }
  },

  handleInfo(info, socket) {
    if (info.type === "self_ping") {
      socket.assign({
        selfCount: info.count,
        lastMessage: `self:${info.count}`,
      });
    } else if (info.type === "room_broadcast") {
      socket.assign({
        peerCount: socket.context.peerCount + 1,
        lastMessage: `peer:${info.text}`,
      });
    }
  },

  render(ctx) {
    return (
      <main id="oracle-root" data-capability-id="messaging.pubsub">
        <h1>PubSub messaging</h1>
        <p id="connection-state">{ctx.connection}</p>
        <p id="subscribed-state" data-oracle-state="subscribed">
          {String(ctx.subscribed)}
        </p>
        <p id="last-message" data-oracle-state="lastMessage">
          {ctx.lastMessage}
        </p>
        <p id="self-count" data-oracle-state="selfCount">
          {ctx.selfCount}
        </p>
        <p id="peer-count" data-oracle-state="peerCount">
          {ctx.peerCount}
        </p>
        <button id="send-self" type="button" phx-click="send-self">
          Send Self
        </button>
        <button id="broadcast-room" type="button" phx-click="broadcast-room">
          Broadcast Room
        </button>
        <button id="leave-room" type="button" phx-click="leave-room">
          Leave Room
        </button>
      </main>
    );
  },
});
