import { createLiveView } from "liveviewjs";

export interface ChecklistItem {
  id: string;
  label: string;
  done: boolean;
}

export interface ChecklistContext {
  items: ChecklistItem[];
  showCompletedSummary: boolean;
}

export type ChecklistEvents =
  | { type: "toggle"; id: string }
  | { type: "toggle-summary" };

export const tsxChecklistLiveView = createLiveView<ChecklistContext, ChecklistEvents>({
  mount(socket) {
    socket.assign({
      items: [
        { id: "1", label: "Install liveviewjs", done: true },
        { id: "2", label: "Enable jsxImportSource: liveviewjs", done: false },
      ],
      showCompletedSummary: false,
    });
  },
  handleEvent(event, socket) {
    if (event.type === "toggle") {
      socket.assign({
        items: socket.context.items.map((item) =>
          item.id === event.id ? { ...item, done: !item.done } : item
        ),
      });
    } else if (event.type === "toggle-summary") {
      socket.assign({ showCompletedSummary: !socket.context.showCompletedSummary });
    }
  },
  render(ctx) {
    const completedCount = ctx.items.filter((item) => item.done).length;
    return (
      <section id="tsx-checklist">
        <h1>TSX Checklist</h1>
        <ul>
          {ctx.items.map((item) => (
            <li className={item.done ? "done" : "pending"}>
              <label htmlFor={`item-${item.id}`}>
                <input
                  id={`item-${item.id}`}
                  type="checkbox"
                  checked={item.done}
                  phx-click="toggle"
                  phx-value-id={item.id}
                />
                {item.label}
              </label>
            </li>
          ))}
        </ul>
        <button type="button" phx-click="toggle-summary">Toggle summary</button>
        {ctx.showCompletedSummary && (
          <p id="summary">Completed {completedCount} of {ctx.items.length}</p>
        )}
      </section>
    );
  },
});
