import { createLiveView, defineHooks } from "liveviewjs";
import { tsxDemoHooks as baseDemoHooks } from "./demoHooks";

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
export const tsxDemoHooks = defineHooks(baseDemoHooks);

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
            <span id="hook-reply" phx-update="ignore"></span>
            <button id="hook-ping-btn" type="button">
              Ping server from hook
            </button>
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
