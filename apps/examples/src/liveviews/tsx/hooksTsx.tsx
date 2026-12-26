import { createLiveView, defineHooks } from "liveviewjs";

export type TsxHooksContext = {
  pings: number;
  active: boolean;
};

export type TsxHooksEvents =
  | { type: "hook-ping"; count: number }
  | { type: "notify-client" }
  | { type: "toggle-widget" };

/**
 * Strongly typed client hook definition ready to pass into `new LiveSocket("/live", Socket, { hooks })`.
 */
export const tsxDemoHooks = defineHooks({
  TelemetryHook: {
    mounted() {
      this.handleEvent<{ note: string }>("server-notify", ({ note }) => {
        const out = document.getElementById("hook-notification");
        if (out) out.textContent = note;
      });
    },
    updated() {},
    disconnected() {},
    reconnected() {},
    destroyed() {},
  },
});

export const tsxHooksLiveView = createLiveView<TsxHooksContext, TsxHooksEvents>({
  mount(socket) {
    socket.assign({ pings: 0, active: true });
  },
  handleEvent(event, socket) {
    if (event.type === "hook-ping") {
      socket.assign({ pings: event.count });
      socket.reply({ ack: `pong:${event.count}` });
    } else if (event.type === "notify-client") {
      socket.pushEvent({ type: "server-notify", note: "Server event delivered" });
    } else if (event.type === "toggle-widget") {
      socket.assign((ctx) => ({ active: !ctx.active }));
    }
  },
  render(ctx) {
    return (
      <section class="hooks-demo">
        <h1>Client Hooks Interop</h1>
        <p id="hook-notification" phx-update="ignore"></p>
        {ctx.active && (
          <div id="telemetry-widget" phx-hook="TelemetryHook">
            <span id="ping-count">Pings: {ctx.pings}</span>
          </div>
        )}
        <button type="button" phx-click="notify-client">
          Push server event
        </button>
        <button type="button" phx-click="toggle-widget">
          Toggle hook widget
        </button>
      </section>
    );
  },
});
