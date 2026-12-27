import { createLiveView } from "liveviewjs";

export interface StreamItem {
  id: number;
  label: string;
}

export type StreamsLifecycleContext = {
  connection: "connected" | "disconnected";
  step: string;
};

export type StreamsLifecycleEvents =
  | { type: "prepend" }
  | { type: "append-limited" }
  | { type: "update-item" }
  | { type: "delete-item" }
  | { type: "reset-items" };

export const streamsLifecycleLiveView = createLiveView<StreamsLifecycleContext, StreamsLifecycleEvents>({
  mount(socket) {
    socket.assign({
      connection: socket.connected ? "connected" : "disconnected",
      step: "mounted",
    });
    socket.stream<StreamItem>("items", [
      { id: 1, label: "Alpha" },
      { id: 2, label: "Beta" },
    ]);
  },
  handleEvent(event, socket) {
    if (event.type === "prepend") {
      socket.assign({ step: "prepended" });
      socket.streamInsert<StreamItem>("items", { id: 3, label: "Gamma" }, { at: 0 });
    } else if (event.type === "append-limited") {
      socket.assign({ step: "appended-limited" });
      socket.streamInsert<StreamItem>("items", { id: 4, label: "Delta" }, { at: -1, limit: -3 });
    } else if (event.type === "update-item") {
      socket.assign({ step: "updated" });
      socket.streamInsert<StreamItem>("items", { id: 2, label: "Beta (edited)" }, { updateOnly: true });
    } else if (event.type === "delete-item") {
      socket.assign({ step: "deleted" });
      socket.streamDeleteByDomId("items", "items-1");
    } else if (event.type === "reset-items") {
      socket.assign({ step: "reset" });
      socket.stream<StreamItem>(
        "items",
        [
          { id: 10, label: "Reset One" },
          { id: 11, label: "Reset Two" },
        ],
        { reset: true }
      );
    }
  },
  render(ctx, meta) {
    return (
      <main id="oracle-root" data-capability-id="collections.streams">
        <h1>LiveView streams</h1>
        <p id="connection-state">{ctx.connection}</p>
        <p id="stream-step" data-oracle-state="step">
          {ctx.step}
        </p>
        <ul id="items" phx-update="stream" data-oracle-list="items">
          {meta.streams.items.map(([domId, item]: [string, StreamItem]) => (
            <li id={domId}>{item.label}</li>
          ))}
        </ul>
        <button id="prepend-item" type="button" phx-click="prepend">
          Prepend
        </button>
        <button id="append-limited" type="button" phx-click="append-limited">
          Append limited
        </button>
        <button id="update-item" type="button" phx-click="update-item">
          Update item
        </button>
        <button id="delete-item" type="button" phx-click="delete-item">
          Delete item
        </button>
        <button id="reset-items" type="button" phx-click="reset-items">
          Reset items
        </button>
      </main>
    );
  },
});
