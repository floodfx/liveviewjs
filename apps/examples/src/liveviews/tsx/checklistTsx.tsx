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

export type ChecklistEvents = { type: "toggle"; id: string } | { type: "toggle-summary" };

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
      <section
        id="tsx-checklist"
        className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <h1>TSX Checklist</h1>
        <ul className="my-4 flex list-none flex-col gap-2 p-0">
          {ctx.items.map((item) => (
            <li
              className={
                item.done
                  ? "done flex items-center justify-between rounded-lg border border-slate-200 bg-slate-100 px-4 py-2.5 text-sm text-slate-500 line-through"
                  : "pending flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-4 py-2.5 text-sm text-slate-800"
              }>
              <label htmlFor={`item-${item.id}`}>
                <input
                  id={`item-${item.id}`}
                  type="checkbox"
                  checked={item.done}
                  phx-click="toggle"
                  phx-value-id={item.id}
                  className="h-4 w-4 rounded border-slate-300 accent-brand text-brand focus:ring-brand"
                />
                {item.label}
              </label>
            </li>
          ))}
        </ul>
        <button type="button" phx-click="toggle-summary">
          Toggle summary
        </button>
        {ctx.showCompletedSummary && (
          <p className="mt-4 text-sm font-medium text-slate-600" id="summary">
            Completed {completedCount} of {ctx.items.length}
          </p>
        )}
      </section>
    );
  },
});
