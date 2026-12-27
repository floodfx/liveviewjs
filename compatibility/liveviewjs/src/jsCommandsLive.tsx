import { createLiveView, JS } from "liveviewjs";

export type JsCommandsContext = {
  connection: "connected" | "disconnected";
  appliedMode: string;
};

export type JsCommandsEvents = { type: "apply"; mode: string };

const openPanelJs = JS.show({ to: "#panel" })
  .setAttribute(["aria-expanded", "true"], { to: "#panel" })
  .focus({ to: "#panel-input" });

const toggleScopedJs = JS.toggleClass("highlighted", { to: { closest: ".scope-card" } })
  .toggleAttribute(["data-state", "open", "closed"], { to: { closest: ".scope-card" } })
  .toggleClass("is-accent", { to: { inner: ".scope-badge" } });

const applyFastJs = JS.push("apply", { value: { mode: "fast" } }).addClass("is-active", { to: "#panel" });

export const jsCommandsLiveView = createLiveView<JsCommandsContext, JsCommandsEvents>({
  mount(socket) {
    socket.assign({
      connection: socket.connected ? "connected" : "disconnected",
      appliedMode: "none",
    });
  },
  handleEvent(event, socket) {
    if (event.type === "apply") {
      socket.assign({ appliedMode: `applied:${event.mode}` });
    }
  },
  render(ctx) {
    return (
      <main id="oracle-root" data-capability-id="client.js-commands">
        <h1>JS commands</h1>
        <p id="connection-state">{ctx.connection}</p>
        <p id="applied-mode" data-oracle-state="appliedMode">
          {ctx.appliedMode}
        </p>
        <button id="open-panel" type="button" phx-click={openPanelJs}>
          Open panel
        </button>
        <section
          id="panel"
          class="panel"
          style="display: none;"
          aria-expanded="false"
          data-oracle-inspect="panel">
          <input id="panel-input" type="text" value="" />
        </section>
        <div id="scope-card" class="scope-card" data-state="closed" data-oracle-inspect="card">
          <button id="scope-toggle-btn" type="button" phx-click={toggleScopedJs}>
            <span class="scope-badge" data-oracle-inspect="badge">
              Toggle scope
            </span>
          </button>
        </div>
        <button id="apply-fast" type="button" phx-click={applyFastJs}>
          Apply fast
        </button>
      </main>
    );
  },
});
