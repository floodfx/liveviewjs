import { createLiveView } from "liveviewjs";

export type ClientHooksContext = {
  connection: "connected" | "disconnected";
  pingCount: number;
  showHook: boolean;
};

export type ClientHooksEvents =
  | { type: "hook-ping"; count: number }
  | { type: "trigger-server-push" }
  | { type: "toggle-hook" };

export const clientHooksLiveView = createLiveView<ClientHooksContext, ClientHooksEvents>({
  mount(socket) {
    socket.assign({
      connection: socket.connected ? "connected" : "disconnected",
      pingCount: 0,
      showHook: true,
    });
  },
  handleEvent(event, socket) {
    if (event.type === "hook-ping") {
      socket.assign({ pingCount: event.count });
      socket.reply({ ack: `pong:${event.count}` });
    } else if (event.type === "trigger-server-push") {
      socket.pushEvent({ type: "server-notify", note: "hello" });
    } else if (event.type === "toggle-hook") {
      socket.assign((ctx) => ({ showHook: !ctx.showHook }));
    }
  },
  render(ctx) {
    return (
      <main id="oracle-root" data-capability-id="client.hooks">
        <h1>Client hooks</h1>
        <p id="connection-state">{ctx.connection}</p>
        <p id="hook-mounted-flag" data-oracle-state="hookMounted">
          {String(ctx.showHook)}
        </p>
        <p id="hook-log" phx-update="ignore" data-oracle-state="hookLog"></p>
        <p id="hook-reply" phx-update="ignore" data-oracle-state="hookReply"></p>
        <p id="hook-server-event" phx-update="ignore" data-oracle-state="hookServerEvent"></p>
        <div id="ignored-box" phx-update="ignore" data-oracle-state="ignoredBox"></div>
        {ctx.showHook && (
          <div id="hook-target" phx-hook="OracleHook">
            <span id="ping-count" data-oracle-state="pingCount">
              {ctx.pingCount}
            </span>
          </div>
        )}
        <button id="hook-push-btn" type="button">
          Hook ping
        </button>
        <button id="trigger-server-push" type="button" phx-click="trigger-server-push">
          Server push
        </button>
        <button id="toggle-hook" type="button" phx-click="toggle-hook">
          Toggle hook
        </button>
      </main>
    );
  },
});
