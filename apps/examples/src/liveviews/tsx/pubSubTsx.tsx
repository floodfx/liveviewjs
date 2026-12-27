import { createLiveView, SingleProcessPubSub } from "liveviewjs";

export const tsxDemoPubSub = new SingleProcessPubSub({ isolated: true });
const LOBBY_TOPIC = "tsx:demo:lobby";

export type PubSubTsxContext = {
  subscribed: boolean;
  messages: string[];
};

export type PubSubTsxEvents =
  | { type: "ping-self" }
  | { type: "broadcast"; text?: string }
  | { type: "toggle-sub" };

export type PubSubTsxInfos =
  | { type: "self_notice"; text: string }
  | { type: "room_message"; text: string };

export const tsxPubSubLiveView = createLiveView<PubSubTsxContext, PubSubTsxEvents, PubSubTsxInfos>({
  async mount(socket) {
    let subscribed = false;
    if (socket.connected) {
      await socket.subscribe(LOBBY_TOPIC);
      subscribed = true;
    }
    socket.assign({ subscribed, messages: [] });
  },
  async handleEvent(event, socket) {
    if (event.type === "ping-self") {
      socket.sendInfo({ type: "self_notice", text: "Local self notification" });
    } else if (event.type === "broadcast") {
      await tsxDemoPubSub.broadcast(LOBBY_TOPIC, {
        type: "room_message",
        text: event.text ?? "Hello everyone",
      });
    } else if (event.type === "toggle-sub") {
      if (socket.context.subscribed) {
        await socket.unsubscribe(LOBBY_TOPIC);
        socket.assign({ subscribed: false });
      } else {
        await socket.subscribe(LOBBY_TOPIC);
        socket.assign({ subscribed: true });
      }
    }
  },
  handleInfo(info, socket) {
    const label = info.type === "self_notice" ? `[self] ${info.text}` : `[room] ${info.text}`;
    socket.assign({
      messages: [...socket.context.messages, label],
    });
  },
  render(ctx) {
    return (
      <section className="tsx-pubsub">
        <h1>TSX PubSub &amp; sendInfo</h1>
        <p id="sub-status">{ctx.subscribed ? "Subscribed" : "Unsubscribed"}</p>
        <button id="ping-self" type="button" phx-click="ping-self">
          Send Self
        </button>
        <button id="broadcast-btn" type="button" phx-click="broadcast">
          Broadcast
        </button>
        <button id="toggle-sub" type="button" phx-click="toggle-sub">
          {ctx.subscribed ? "Leave Room" : "Join Room"}
        </button>
        <ul id="messages">
          {ctx.messages.map((msg) => (
            <li>{msg}</li>
          ))}
        </ul>
      </section>
    );
  },
});
