import { createLiveView } from "liveviewjs";
import { z } from "zod";

export interface ChecklistItem {
  id: string;
  label: string;
  done: boolean;
}

export type ChecklistFilter = "all" | "active" | "completed";

export interface ChecklistContext {
  items: ChecklistItem[];
  showCompletedSummary: boolean;
  filter?: ChecklistFilter;
  draft?: string;
  draftError?: string;
  editingId?: string | null;
  editLabel?: string;
  editError?: string;
  nextId?: number;
}

export type ChecklistEvents =
  | { type: "toggle"; id: string }
  | { type: "toggle-summary" }
  | { type: "draft-change"; label?: string }
  | { type: "add-item"; label?: string }
  | { type: "delete-item"; id: string }
  | { type: "start-edit"; id: string }
  | { type: "edit-change"; label?: string }
  | { type: "save-edit"; id?: string; label?: string }
  | { type: "cancel-edit" }
  | { type: "set-filter"; filter: ChecklistFilter }
  | { type: "clear-completed" };

const taskLabelSchema = z
  .string()
  .transform((val) => val.trim())
  .refine((val) => val.length > 0, "Please enter a task description")
  .refine((val) => val.length <= 120, "Task must be 120 characters or fewer");

export const tsxChecklistLiveView = createLiveView<ChecklistContext, ChecklistEvents>({
  mount(socket) {
    socket.assign({
      items: [
        { id: "1", label: "Install liveviewjs", done: true },
        { id: "2", label: "Enable jsxImportSource: liveviewjs", done: false },
      ],
      showCompletedSummary: false,
      filter: "all",
      draft: "",
      draftError: undefined,
      editingId: null,
      editLabel: "",
      editError: undefined,
      nextId: 3,
    });
  },
  handleEvent(event, socket) {
    const ctx = socket.context;
    switch (event.type) {
      case "toggle": {
        socket.assign({
          items: ctx.items.map((item) =>
            item.id === event.id ? { ...item, done: !item.done } : item
          ),
        });
        break;
      }
      case "toggle-summary": {
        socket.assign({ showCompletedSummary: !ctx.showCompletedSummary });
        break;
      }
      case "draft-change": {
        const draft = typeof event.label === "string" ? event.label : "";
        socket.assign({
          draft,
          draftError: draft.trim().length > 0 ? undefined : ctx.draftError,
        });
        break;
      }
      case "add-item": {
        const raw = typeof event.label === "string" ? event.label : ctx.draft ?? "";
        const parsed = taskLabelSchema.safeParse(raw);
        if (!parsed.success) {
          socket.assign({
            draft: raw,
            draftError: parsed.error.issues[0]?.message ?? "Invalid task",
          });
          return;
        }
        const nextId = ctx.nextId ?? ctx.items.length + 1;
        socket.assign({
          items: [...ctx.items, { id: String(nextId), label: parsed.data, done: false }],
          nextId: nextId + 1,
          draft: "",
          draftError: undefined,
        });
        break;
      }
      case "delete-item": {
        socket.assign({
          items: ctx.items.filter((item) => item.id !== event.id),
          editingId: ctx.editingId === event.id ? null : ctx.editingId,
          editError: ctx.editingId === event.id ? undefined : ctx.editError,
        });
        break;
      }
      case "start-edit": {
        const target = ctx.items.find((item) => item.id === event.id);
        if (!target) return;
        socket.assign({
          editingId: target.id,
          editLabel: target.label,
          editError: undefined,
        });
        break;
      }
      case "edit-change": {
        const editLabel = typeof event.label === "string" ? event.label : "";
        socket.assign({
          editLabel,
          editError: editLabel.trim().length > 0 ? undefined : ctx.editError,
        });
        break;
      }
      case "save-edit": {
        const targetId = event.id ?? ctx.editingId;
        if (!targetId) return;
        const raw = typeof event.label === "string" ? event.label : ctx.editLabel ?? "";
        const parsed = taskLabelSchema.safeParse(raw);
        if (!parsed.success) {
          socket.assign({
            editLabel: raw,
            editError: parsed.error.issues[0]?.message ?? "Invalid task",
          });
          return;
        }
        socket.assign({
          items: ctx.items.map((item) =>
            item.id === targetId ? { ...item, label: parsed.data } : item
          ),
          editingId: null,
          editLabel: "",
          editError: undefined,
        });
        break;
      }
      case "cancel-edit": {
        socket.assign({
          editingId: null,
          editLabel: "",
          editError: undefined,
        });
        break;
      }
      case "set-filter": {
        if (event.filter === "all" || event.filter === "active" || event.filter === "completed") {
          socket.assign({ filter: event.filter });
        }
        break;
      }
      case "clear-completed": {
        socket.assign({
          items: ctx.items.filter((item) => !item.done),
        });
        break;
      }
    }
  },
  render(ctx) {
    const filter: ChecklistFilter = ctx.filter ?? "all";
    const draft = ctx.draft ?? "";
    const editingId = ctx.editingId ?? null;
    const editLabel = ctx.editLabel ?? "";
    const completedCount = ctx.items.filter((item) => item.done).length;
    const activeCount = ctx.items.length - completedCount;
    const progressPct =
      ctx.items.length === 0 ? 0 : Math.round((completedCount / ctx.items.length) * 100);

    const visibleItems = ctx.items.filter((item) => {
      if (filter === "active") return !item.done;
      if (filter === "completed") return item.done;
      return true;
    });

    const filterTabs: Array<{ id: ChecklistFilter; label: string; count: number }> = [
      { id: "all", label: "All", count: ctx.items.length },
      { id: "active", label: "Active", count: activeCount },
      { id: "completed", label: "Completed", count: completedCount },
    ];

    return (
      <section
        id="tsx-checklist"
        className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="mb-1">TSX Checklist</h1>
            <p className="m-0 text-sm text-slate-600">
              Full CRUD list with keyed diffing, inline editing, Zod validation, and filter tabs.
            </p>
          </div>
          <span className="inline-flex items-center rounded-full border border-brand/25 bg-teal-50 px-3 py-1 font-mono text-xs font-semibold text-brand-dark">
            {progressPct}% complete
          </span>
        </div>

        <div className="mt-4 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
          <div
            className="h-full rounded-full bg-brand transition-all duration-300"
            style={`width: ${progressPct}%;`}
          />
        </div>

        <form
          id="checklist-add-form"
          phx-submit="add-item"
          phx-change="draft-change"
          className="mt-5 flex flex-col gap-2 sm:flex-row sm:items-start">
          <div className="flex-1">
            <input
              id="checklist-new-input"
              type="text"
              name="label"
              value={draft}
              placeholder="Add a new checklist task..."
              aria-label="New task description"
              autocomplete="off"
            />
            {ctx.draftError && (
              <span id="checklist-draft-error" className="invalid-feedback" role="alert">
                {ctx.draftError}
              </span>
            )}
          </div>
          <button id="checklist-add-btn" type="submit" className="shrink-0">
            Add task
          </button>
        </form>

        <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3">
          <div
            role="tablist"
            aria-label="Filter checklist tasks"
            className="inline-flex rounded-lg border border-slate-200 bg-slate-100 p-1">
            {filterTabs.map((tab) => {
              const active = filter === tab.id;
              return (
                <button
                  key={tab.id}
                  id={`filter-${tab.id}`}
                  type="button"
                  role="tab"
                  aria-selected={active ? "true" : "false"}
                  phx-click="set-filter"
                  phx-value-filter={tab.id}
                  className={
                    active
                      ? "rounded-md border-0 bg-white px-3 py-1 text-xs font-semibold text-brand-dark shadow-xs"
                      : "rounded-md border-0 bg-transparent px-3 py-1 text-xs font-medium text-slate-600 shadow-none hover:bg-transparent hover:text-slate-900"
                  }>
                  {tab.label} ({tab.count})
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button type="button" phx-click="toggle-summary">
              Toggle summary
            </button>
            <button
              id="checklist-clear-completed"
              type="button"
              phx-click="clear-completed"
              disabled={completedCount === 0}
              className={
                completedCount === 0
                  ? "cursor-not-allowed opacity-50"
                  : "border-rose-200 text-rose-700 hover:border-rose-300 hover:bg-rose-50"
              }>
              Clear completed
            </button>
          </div>
        </div>

        <ul className="my-4 flex list-none flex-col gap-2 p-0">
          {visibleItems.length === 0 ? (
            <li className="rounded-xl border border-dashed border-slate-200 bg-slate-50 px-4 py-6 text-center text-sm text-slate-500">
              {ctx.items.length === 0
                ? "No tasks yet. Add your first task above!"
                : `No ${filter} tasks right now.`}
            </li>
          ) : (
            visibleItems.map((item) => {
              const isEditing = editingId === item.id;
              return (
                <li
                  key={item.id}
                  className={
                    item.done
                      ? "done flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-slate-100 px-4 py-2.5 text-sm text-slate-500 line-through"
                      : "pending flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50 px-4 py-2.5 text-sm text-slate-800"
                  }>
                  {isEditing ? (
                    <form
                      phx-submit="save-edit"
                      phx-change="edit-change"
                      className="flex w-full flex-col gap-2 no-underline sm:flex-row sm:items-center">
                      <input type="hidden" name="id" value={item.id} />
                      <div className="flex-1">
                        <input
                          id={`edit-input-${item.id}`}
                          type="text"
                          name="label"
                          value={editLabel}
                          aria-label={`Edit task ${item.id}`}
                          className="not-italic no-underline"
                        />
                        {ctx.editError && (
                          <span className="invalid-feedback no-underline" role="alert">
                            {ctx.editError}
                          </span>
                        )}
                      </div>
                      <div className="flex shrink-0 items-center gap-1.5">
                        <button type="submit" className="px-3 py-1 text-xs">
                          Save
                        </button>
                        <button type="button" phx-click="cancel-edit" className="px-3 py-1 text-xs">
                          Cancel
                        </button>
                      </div>
                    </form>
                  ) : (
                    <>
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
                      <div className="flex shrink-0 items-center gap-1.5 no-underline">
                        <button
                          type="button"
                          phx-click="start-edit"
                          phx-value-id={item.id}
                          className="px-2.5 py-1 text-xs text-slate-600 hover:text-brand-dark">
                          Edit
                        </button>
                        <button
                          type="button"
                          phx-click="delete-item"
                          phx-value-id={item.id}
                          className="border-rose-200 px-2.5 py-1 text-xs text-rose-600 hover:border-rose-300 hover:bg-rose-50">
                          Delete
                        </button>
                      </div>
                    </>
                  )}
                </li>
              );
            })
          )}
        </ul>

        {ctx.showCompletedSummary && (
          <p className="mt-4 text-sm font-medium text-slate-600" id="summary">
            Completed {completedCount} of {ctx.items.length}
          </p>
        )}
      </section>
    );
  },
});
