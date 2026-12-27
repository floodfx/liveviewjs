import { createLiveView } from "liveviewjs";

export type RenderingStaticsContext = {
  connection: "connected" | "disconnected";
  items: string[];
  showDetails: boolean;
  detailsSummary: string;
};

export type RenderingStaticsEvents =
  | { type: "add-item" }
  | { type: "clear-items" }
  | { type: "toggle-details" };

function StatusBadge({ label }: { label: string }) {
  return <span class="badge">{label}</span>;
}

export const renderingStaticsLiveView = createLiveView<
  RenderingStaticsContext,
  RenderingStaticsEvents
>({
  mount(socket) {
    socket.assign({
      connection: socket.connected ? "connected" : "disconnected",
      items: ["alpha", "beta"],
      showDetails: false,
      detailsSummary: "expanded",
    });
  },
  handleEvent(event, socket) {
    if (event.type === "add-item") {
      socket.assign((ctx) => ({ items: [...ctx.items, "gamma"] }));
    } else if (event.type === "clear-items") {
      socket.assign({ items: [] });
    } else if (event.type === "toggle-details") {
      socket.assign((ctx) => ({ showDetails: !ctx.showDetails }));
    }
  },
  render(ctx) {
    return (
      <main id="oracle-root" data-capability-id="rendering.statics.comprehensions">
        <h1>Statics and comprehensions</h1>
        <p id="connection-state">{ctx.connection}</p>
        <div id="badges">
          <StatusBadge label="primary" />
          <StatusBadge label="secondary" />
        </div>
        <ul id="items" data-oracle-state="items">
          {ctx.items.map((item) => (
            <li class="item">{item}</li>
          ))}
        </ul>
        <output id="item-count" data-oracle-state="itemCount">
          {ctx.items.length}
        </output>
        <button id="add-item" type="button" phx-click="add-item">
          Add item
        </button>
        <button id="clear-items" type="button" phx-click="clear-items">
          Clear items
        </button>
        <button id="toggle-details" type="button" phx-click="toggle-details">
          Toggle details
        </button>
        {ctx.showDetails && (
          <section id="details" data-oracle-state="details">
            <p>
              Details: {ctx.detailsSummary}
            </p>
          </section>
        )}
      </main>
    );
  },
});
