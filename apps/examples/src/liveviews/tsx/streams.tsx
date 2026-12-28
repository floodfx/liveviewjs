import { createLiveView } from "liveviewjs";

export interface ActivityEvent {
  id: number;
  title: string;
}

export type TsxStreamsContext = {
  nextId: number;
};

export type TsxStreamsEvents =
  | { type: "prepend" }
  | { type: "append" }
  | { type: "remove"; dom_id: string }
  | { type: "reset" };

export const tsxStreamsLiveView = createLiveView<TsxStreamsContext, TsxStreamsEvents>({
  mount(socket) {
    socket.assign({ nextId: 3 });
    socket.stream<ActivityEvent>("events", [
      { id: 1, title: "Deployed release v1.0" },
      { id: 2, title: "Connected WebSocket clients" },
    ]);
  },
  handleEvent(event, socket) {
    const id = socket.context.nextId;
    if (event.type === "prepend") {
      socket.assign({ nextId: id + 1 });
      socket.streamInsert<ActivityEvent>(
        "events",
        { id, title: `Event #${id} (top)` },
        { at: 0, limit: 10 }
      );
    } else if (event.type === "append") {
      socket.assign({ nextId: id + 1 });
      socket.streamInsert<ActivityEvent>(
        "events",
        { id, title: `Event #${id} (bottom)` },
        { at: -1, limit: -10 }
      );
    } else if (event.type === "remove") {
      socket.streamDeleteByDomId("events", event.dom_id);
    } else if (event.type === "reset") {
      socket.stream<ActivityEvent>("events", [{ id, title: `Reset snapshot #${id}` }], {
        reset: true,
      });
      socket.assign({ nextId: id + 1 });
    }
  },
  render(_ctx, meta) {
    return (
      <section class="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <h1>Activity Stream</h1>
        <div class="my-4 flex flex-wrap gap-2">
          <button type="button" phx-click="prepend">
            Prepend event
          </button>
          <button type="button" phx-click="append">
            Append event
          </button>
          <button type="button" phx-click="reset">
            Reset stream
          </button>
        </div>
        <ul id="events" phx-update="stream" class="mt-4 flex list-none flex-col gap-2 p-0">
          {meta.streams.events.map(([domId, item]: [string, ActivityEvent]) => (
            <li id={domId}>
              <span>{item.title}</span>
              <button type="button" phx-click="remove" phx-value-dom_id={domId}>
                Delete
              </button>
            </li>
          ))}
        </ul>
      </section>
    );
  },
});
