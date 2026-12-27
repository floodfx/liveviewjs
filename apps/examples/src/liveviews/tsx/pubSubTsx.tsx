import { createLiveView, type PubSub, SingleProcessPubSub } from "liveviewjs";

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

export function createTsxPubSubLiveView(pubSub: PubSub = tsxDemoPubSub) {
  return createLiveView<PubSubTsxContext, PubSubTsxEvents, PubSubTsxInfos>({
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
        await pubSub.broadcast(LOBBY_TOPIC, {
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
        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <h1>TSX PubSub &amp; sendInfo</h1>
          <div className="mb-4 text-sm font-medium text-slate-600">
            <p id="sub-status">{ctx.subscribed ? "Subscribed" : "Unsubscribed"}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button id="ping-self" type="button" phx-click="ping-self">
              Send Self
            </button>
            <button id="broadcast-btn" type="button" phx-click="broadcast">
              Broadcast
            </button>
            <button id="toggle-sub" type="button" phx-click="toggle-sub">
              {ctx.subscribed ? "Leave Room" : "Join Room"}
            </button>
          </div>
          <ul id="messages" className="mt-4 flex list-none flex-col gap-2 p-0">
            {ctx.messages.map((msg) => (
              <li className="rounded-lg border border-slate-200 bg-slate-50 px-4 py-2.5 text-sm text-slate-800">
                {msg}
              </li>
            ))}
          </ul>
        </section>
      );
    },
  });
}

export const tsxPubSubLiveView = createTsxPubSubLiveView(tsxDemoPubSub);
