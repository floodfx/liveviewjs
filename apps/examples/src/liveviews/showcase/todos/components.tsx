import { Form, Input, Select } from "liveviewjs";
import type { TodoFilter, TodoItem, TodoPriority, TodoSortMode, TodosContext } from "./types";

function priorityBadgeClasses(priority: TodoPriority): string {
  if (priority === "high") {
    return "inline-flex items-center rounded-full border border-rose-200 bg-rose-50 px-2 py-0.5 font-mono text-[11px] font-semibold text-rose-700 hover:bg-rose-100";
  }
  if (priority === "normal") {
    return "inline-flex items-center rounded-full border border-brand/30 bg-teal-50 px-2 py-0.5 font-mono text-[11px] font-semibold text-brand-dark hover:bg-teal-100";
  }
  return "inline-flex items-center rounded-full border border-slate-200 bg-slate-100 px-2 py-0.5 font-mono text-[11px] font-medium text-slate-600 hover:bg-slate-200";
}

const SORT_MODES: ReadonlyArray<{ id: TodoSortMode; label: string }> = [
  { id: "manual", label: "Manual" },
  { id: "priority", label: "Priority" },
  { id: "alpha", label: "A–Z" },
  { id: "newest", label: "Newest" },
];

export function TodosHeader({
  ctx,
  allCompleted,
  csrfToken,
}: {
  ctx: TodosContext;
  allCompleted: boolean;
  csrfToken?: string;
}) {
  const { backendLabel, addForm } = ctx;
  const hasTodos = ctx.todos.length > 0;
  return (
    <section class="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
      <div class="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div class="mb-1 flex flex-wrap items-center gap-2">
            <span class="rounded-full bg-teal-50 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-brand-dark ring-1 ring-inset ring-brand/25">
              TodoMVC
            </span>
            <span
              id="todos-backend-label"
              class="rounded-full bg-slate-100 px-2.5 py-0.5 font-mono text-[11px] font-medium text-slate-600">
              {backendLabel}
            </span>
          </div>
          <h1 class="mb-1 text-2xl font-bold tracking-tight text-slate-900">Classic TodoMVC</h1>
          <p class="m-0 text-sm text-slate-600">
            Zod-validated task creation &amp; inline editing, URL-synced filters via{" "}
            <code>pushPatch</code>/<code>handleParams</code>, and keyed{" "}
            <code>key=&#123;todo.id&#125;</code> reordering.
          </p>
        </div>
        <button
          id="reset-todos-btn"
          type="button"
          phx-click="reset-todos"
          class="text-xs text-slate-600">
          Reset Tasks
        </button>
      </div>

      {/* Add New Todo Form */}
      <Form
        id="new-todo-form"
        for={addForm}
        csrfToken={csrfToken}
        phx-change="validate-new"
        phx-submit="add-todo"
        class="mt-5 flex flex-col gap-3 sm:flex-row sm:items-start">
        <div class="flex items-center pt-2">
          <label
            htmlFor="toggle-all"
            title={allCompleted ? "Mark all active" : "Mark all completed"}
            class="mb-0 inline-flex cursor-pointer items-center gap-1.5 text-xs font-medium text-slate-500">
            <input
              id="toggle-all"
              type="checkbox"
              checked={allCompleted}
              disabled={!hasTodos}
              phx-click="toggle-all"
              aria-label="Toggle all todos completed"
              class="h-4 w-4 rounded border-slate-300 accent-brand focus:ring-brand"
            />
            <span class="sr-only">Toggle all</span>
          </label>
        </div>

        <div class="min-w-0 flex-1">
          <Input
            for={addForm}
            name="title"
            id="new-todo-input"
            placeholder="What needs to be done?"
            autocomplete="off"
          />
        </div>

        <div class="w-full sm:w-32">
          <Select
            for={addForm}
            name="priority"
            id="new-todo-priority"
            showError={false}
            options={[
              { label: "High", value: "high" },
              { label: "Normal", value: "normal" },
              { label: "Low", value: "low" },
            ]}
            class="block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800 shadow-xs focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/25"
          />
        </div>

        <button id="add-todo-btn" type="submit" class="shrink-0 py-2">
          Add Task
        </button>
      </Form>
    </section>
  );
}

export function TodosSortToolbar({ sort }: { sort: TodoSortMode }) {
  return (
    <div class="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 bg-slate-50/70 px-5 py-2.5">
      <div class="flex items-center gap-1.5">
        <span class="text-xs font-semibold text-slate-500">Sort:</span>
        {SORT_MODES.map((mode) => (
          <button
            key={mode.id}
            id={`sort-${mode.id}`}
            type="button"
            phx-click="set-sort"
            phx-value-sort={mode.id}
            class={
              sort === mode.id
                ? "rounded-full border-brand bg-teal-50 px-2.5 py-0.5 text-xs font-semibold text-brand-dark"
                : "rounded-full border-slate-200 bg-white px-2.5 py-0.5 text-xs text-slate-600 hover:border-brand/50"
            }>
            {mode.label}
          </button>
        ))}
      </div>
      <span class="font-mono text-[11px] text-slate-400">
        Keyed list (km diffs on sort/reorder)
      </span>
    </div>
  );
}

export function TodoList({
  ctx,
  visibleTodos,
  csrfToken,
}: {
  ctx: TodosContext;
  visibleTodos: TodoItem[];
  csrfToken?: string;
}) {
  const { filter, sort, editingId, editForm } = ctx;
  const totalCount = ctx.todos.length;
  if (visibleTodos.length === 0) {
    return (
      <div id="todos-empty-state" class="px-6 py-10 text-center text-sm text-slate-500">
        {totalCount === 0
          ? "No tasks yet. Add your first task above."
          : `No ${filter} tasks match this filter.`}
      </div>
    );
  }

  return (
    <ul id="todo-list" class="m-0 list-none divide-y divide-slate-100 p-0">
      {visibleTodos.map((todo, idx) => {
        const isEditing = editingId === todo.id;
        return (
          <li
            key={todo.id}
            id={`todo-item-${todo.id}`}
            data-todo-id={todo.id}
            class={
              todo.completed
                ? "bg-slate-50/60 px-5 py-3.5 transition"
                : "bg-white px-5 py-3.5 transition hover:bg-slate-50/50"
            }>
            {isEditing ? (
              <Form
                id={`edit-todo-form-${todo.id}`}
                for={editForm}
                csrfToken={csrfToken}
                phx-change="validate-edit"
                phx-submit="save-edit"
                class="flex flex-col gap-2.5 sm:flex-row sm:items-start">
                <div class="min-w-0 flex-1">
                  <Input
                    for={editForm}
                    name="title"
                    id={`edit-todo-input-${todo.id}`}
                    autoFocus
                    phx-keydown="cancel-edit"
                    phx-key="Escape"
                  />
                </div>
                <div class="w-full sm:w-28">
                  <Select
                    for={editForm}
                    name="priority"
                    showError={false}
                    options={[
                      { label: "High", value: "high" },
                      { label: "Normal", value: "normal" },
                      { label: "Low", value: "low" },
                    ]}
                    class="block w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-sm text-slate-800 focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/25"
                  />
                </div>
                <div class="flex items-center gap-1.5">
                  <button id={`save-edit-${todo.id}`} type="submit" class="px-3 py-2 text-xs">
                    Save
                  </button>
                  <button
                    id={`cancel-edit-${todo.id}`}
                    type="button"
                    phx-click="cancel-edit"
                    class="px-3 py-2 text-xs">
                    Cancel
                  </button>
                </div>
              </Form>
            ) : (
              <div class="flex flex-wrap items-center justify-between gap-3">
                <div class="flex min-w-0 flex-1 items-center gap-3">
                  <input
                    id={`toggle-${todo.id}`}
                    type="checkbox"
                    checked={todo.completed}
                    phx-click="toggle-todo"
                    phx-value-id={todo.id}
                    aria-label={`Toggle "${todo.title}"`}
                    class="h-4 w-4 shrink-0 cursor-pointer rounded border-slate-300 accent-brand focus:ring-brand"
                  />
                  <button
                    type="button"
                    phx-click="start-edit"
                    phx-value-id={todo.id}
                    title="Click to edit task"
                    class={
                      todo.completed
                        ? "truncate border-0 bg-transparent p-0 text-left text-sm font-normal text-slate-400 line-through shadow-none hover:bg-transparent hover:text-slate-600"
                        : "truncate border-0 bg-transparent p-0 text-left text-sm font-medium text-slate-800 shadow-none hover:bg-transparent hover:text-brand-dark"
                    }>
                    {todo.title}
                  </button>
                </div>

                <div class="flex shrink-0 items-center gap-1.5">
                  <button
                    type="button"
                    phx-click="cycle-priority"
                    phx-value-id={todo.id}
                    title="Click to cycle priority"
                    class={priorityBadgeClasses(todo.priority)}>
                    {todo.priority}
                  </button>

                  {sort === "manual" ? (
                    <div class="inline-flex items-center gap-0.5">
                      <button
                        type="button"
                        phx-click="move-todo"
                        phx-value-id={todo.id}
                        phx-value-dir="up"
                        disabled={idx === 0}
                        aria-label={`Move "${todo.title}" up`}
                        class="px-1.5 py-1 font-mono text-[11px] text-slate-500 disabled:opacity-35">
                        ↑
                      </button>
                      <button
                        type="button"
                        phx-click="move-todo"
                        phx-value-id={todo.id}
                        phx-value-dir="down"
                        disabled={idx === visibleTodos.length - 1}
                        aria-label={`Move "${todo.title}" down`}
                        class="px-1.5 py-1 font-mono text-[11px] text-slate-500 disabled:opacity-35">
                        ↓
                      </button>
                    </div>
                  ) : null}

                  <button
                    id={`edit-btn-${todo.id}`}
                    type="button"
                    phx-click="start-edit"
                    phx-value-id={todo.id}
                    class="px-2.5 py-1 text-xs text-slate-700 hover:border-brand hover:text-brand-dark">
                    Edit
                  </button>
                  <button
                    id={`delete-btn-${todo.id}`}
                    type="button"
                    phx-click="delete-todo"
                    phx-value-id={todo.id}
                    aria-label={`Delete "${todo.title}"`}
                    class="px-2.5 py-1 text-xs text-rose-600 hover:border-rose-300 hover:bg-rose-50">
                    Delete
                  </button>
                </div>
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}

export function TodosFooter({
  totalCount,
  remainingCount,
  completedCount,
  filter,
}: {
  totalCount: number;
  remainingCount: number;
  completedCount: number;
  filter: TodoFilter;
}) {
  const remainingLabel = `${remainingCount} ${remainingCount === 1 ? "item" : "items"} left`;
  const filterTabs: Array<{ id: TodoFilter; label: string; count: number }> = [
    { id: "all", label: "All", count: totalCount },
    { id: "active", label: "Active", count: remainingCount },
    { id: "completed", label: "Completed", count: completedCount },
  ];

  return (
    <footer class="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 bg-slate-50 px-5 py-3">
      <span id="todos-remaining-count" class="font-mono text-xs font-semibold text-slate-700">
        {remainingLabel}
      </span>

      <nav
        aria-label="Todo filters"
        class="inline-flex items-center gap-1 rounded-lg bg-slate-200/70 p-1">
        {filterTabs.map((tab) => {
          const active = filter === tab.id;
          return (
            <button
              key={tab.id}
              id={`filter-tab-${tab.id}`}
              type="button"
              phx-click="set-filter"
              phx-value-filter={tab.id}
              aria-pressed={active ? "true" : "false"}
              class={
                active
                  ? "rounded-md border-0 bg-white px-3 py-1 text-xs font-semibold text-brand-dark shadow-xs"
                  : "rounded-md border-0 bg-transparent px-3 py-1 text-xs font-medium text-slate-600 shadow-none hover:bg-white/60 hover:text-slate-900"
              }>
              {tab.label} <span class="ml-0.5 font-mono text-[10px] opacity-75">({tab.count})</span>
            </button>
          );
        })}
      </nav>

      <div class="min-w-[120px] text-right">
        {completedCount > 0 ? (
          <button
            id="clear-completed-btn"
            type="button"
            phx-click="clear-completed"
            class="border-rose-200 bg-white px-2.5 py-1 text-xs font-medium text-rose-700 hover:border-rose-300 hover:bg-rose-50">
            Clear completed ({completedCount})
          </button>
        ) : (
          <span class="text-xs text-slate-400">No completed items</span>
        )}
      </div>
    </footer>
  );
}
