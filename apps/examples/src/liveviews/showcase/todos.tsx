import { createFormFactory, createLiveView, Form, Input, LiveForm, Select } from "liveviewjs";
import { z } from "zod";

export type TodoPriority = "low" | "normal" | "high";
export type TodoFilter = "all" | "active" | "completed";
export type TodoSortMode = "manual" | "priority" | "alpha" | "newest";

export interface TodoItem {
  id: string;
  title: string;
  completed: boolean;
  priority: TodoPriority;
  position: number;
  createdAt: string;
}

export interface CreateTodoInput {
  title: string;
  priority: TodoPriority;
}

export interface UpdateTodoPatch {
  title?: string;
  completed?: boolean;
  priority?: TodoPriority;
  position?: number;
}

/**
 * Pluggable persistence interface for Classic TodoMVC.
 * Defaults to a zero-dependency in-memory store so Node works out of the box,
 * and can be backed by SQLite WASM / OPFS in browser deployments.
 */
export interface TodosStore {
  getBackendLabel(): Promise<string> | string;
  list(): Promise<TodoItem[]> | TodoItem[];
  create(input: CreateTodoInput): Promise<TodoItem> | TodoItem;
  update(id: string, patch: UpdateTodoPatch): Promise<TodoItem | undefined> | TodoItem | undefined;
  remove(id: string): Promise<void> | void;
  toggleAll(completed: boolean): Promise<TodoItem[]> | TodoItem[];
  clearCompleted(): Promise<TodoItem[]> | TodoItem[];
  reorder?(orderedIds: string[]): Promise<TodoItem[]> | TodoItem[];
  reset(): Promise<TodoItem[]> | TodoItem[];
}

export const DEFAULT_SEED_TODOS: readonly TodoItem[] = [
  {
    id: "todo-1",
    title: "Ship Phoenix LiveView 1.2.18 wire-protocol parity",
    completed: true,
    priority: "high",
    position: 0,
    createdAt: "2026-04-10T09:00:00.000Z",
  },
  {
    id: "todo-2",
    title: "Verify keyed km diffing when sorting TodoMVC by priority",
    completed: false,
    priority: "high",
    position: 1,
    createdAt: "2026-04-11T10:30:00.000Z",
  },
  {
    id: "todo-3",
    title: "Sync All / Active / Completed tabs with pushPatch & handleParams",
    completed: false,
    priority: "normal",
    position: 2,
    createdAt: "2026-04-12T08:15:00.000Z",
  },
  {
    id: "todo-4",
    title: "Back TodoMVC with SQLite WASM persistence in browser worker",
    completed: false,
    priority: "low",
    position: 3,
    createdAt: "2026-04-12T11:45:00.000Z",
  },
];

export function createMemoryTodosStore(backendLabel: string = "Memory Store"): TodosStore {
  let items: TodoItem[] = DEFAULT_SEED_TODOS.map((item) => ({ ...item }));
  let nextSeq = items.length + 1;

  function cloneSorted(): TodoItem[] {
    return items
      .slice()
      .sort((a, b) => a.position - b.position)
      .map((item) => ({ ...item }));
  }

  return {
    getBackendLabel() {
      return backendLabel;
    },

    list() {
      return cloneSorted();
    },

    create(input) {
      const maxPos = items.reduce((max, item) => (item.position > max ? item.position : max), -1);
      const created: TodoItem = {
        id: `todo-${nextSeq++}`,
        title: input.title.trim(),
        completed: false,
        priority: input.priority,
        position: maxPos + 1,
        createdAt: new Date().toISOString(),
      };
      items.push(created);
      return { ...created };
    },

    update(id, patch) {
      const target = items.find((item) => item.id === id);
      if (!target) return undefined;
      if (patch.title !== undefined) target.title = patch.title.trim();
      if (patch.completed !== undefined) target.completed = patch.completed;
      if (patch.priority !== undefined) target.priority = patch.priority;
      if (patch.position !== undefined) target.position = patch.position;
      return { ...target };
    },

    remove(id) {
      items = items.filter((item) => item.id !== id);
    },

    toggleAll(completed) {
      items = items.map((item) => ({ ...item, completed }));
      return cloneSorted();
    },

    clearCompleted() {
      items = items.filter((item) => !item.completed);
      return cloneSorted();
    },

    reorder(orderedIds) {
      const rank = new Map<string, number>();
      orderedIds.forEach((id, idx) => rank.set(id, idx));
      let tail = orderedIds.length;
      items = items.map((item) => ({
        ...item,
        position: rank.has(item.id) ? rank.get(item.id)! : tail++,
      }));
      return cloneSorted();
    },

    reset() {
      items = DEFAULT_SEED_TODOS.map((item) => ({ ...item }));
      nextSeq = items.length + 1;
      return cloneSorted();
    },
  };
}

// ---------------------------------------------------------------------------
// Zod Forms for Creating & Inline Editing Todos
// ---------------------------------------------------------------------------

const priorityEnum = z.enum(["low", "normal", "high"]);

const newTodoSchema = z.object({
  title: z
    .string()
    .trim()
    .min(1, "Please enter a task title")
    .max(140, "Task title must be 140 characters or fewer"),
  priority: priorityEnum.default("normal"),
});

type NewTodoFields = z.infer<typeof newTodoSchema>;

const newTodoForm = createFormFactory(newTodoSchema, {
  as: "todo",
  defaults: { title: "", priority: "normal" },
});

const editTodoSchema = z.object({
  title: z
    .string()
    .trim()
    .min(1, "Task title cannot be blank")
    .max(140, "Task title must be 140 characters or fewer"),
  priority: priorityEnum.default("normal"),
});

type EditTodoFields = z.infer<typeof editTodoSchema>;

const editTodoForm = createFormFactory(editTodoSchema, {
  as: "edit",
  defaults: { title: "", priority: "normal" },
});

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const PRIORITY_WEIGHT: Record<TodoPriority, number> = {
  high: 0,
  normal: 1,
  low: 2,
};

function nextPriority(current: TodoPriority): TodoPriority {
  if (current === "low") return "normal";
  if (current === "normal") return "high";
  return "low";
}

function parseFilterParam(raw: string | null): TodoFilter {
  if (raw === "active" || raw === "completed") return raw;
  return "all";
}

function parseSortParam(raw: string | null): TodoSortMode {
  if (raw === "priority" || raw === "alpha" || raw === "newest") return raw;
  return "manual";
}

function sortTodos(items: readonly TodoItem[], mode: TodoSortMode): TodoItem[] {
  const list = items.slice();
  if (mode === "priority") {
    return list.sort((a, b) => {
      const diff = PRIORITY_WEIGHT[a.priority] - PRIORITY_WEIGHT[b.priority];
      return diff !== 0 ? diff : a.position - b.position;
    });
  }
  if (mode === "alpha") {
    return list.sort((a, b) => a.title.localeCompare(b.title, undefined, { sensitivity: "base" }));
  }
  if (mode === "newest") {
    return list.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }
  return list.sort((a, b) => a.position - b.position);
}

function priorityBadgeClasses(priority: TodoPriority): string {
  if (priority === "high") {
    return "inline-flex items-center rounded-full border border-rose-200 bg-rose-50 px-2 py-0.5 font-mono text-[11px] font-semibold text-rose-700 hover:bg-rose-100";
  }
  if (priority === "normal") {
    return "inline-flex items-center rounded-full border border-brand/30 bg-teal-50 px-2 py-0.5 font-mono text-[11px] font-semibold text-brand-dark hover:bg-teal-100";
  }
  return "inline-flex items-center rounded-full border border-slate-200 bg-slate-100 px-2 py-0.5 font-mono text-[11px] font-medium text-slate-600 hover:bg-slate-200";
}

function buildPatchParams(filter: TodoFilter, sort: TodoSortMode, embed: boolean): URLSearchParams {
  const params = new URLSearchParams();
  if (filter !== "all") params.set("filter", filter);
  if (sort !== "manual") params.set("sort", sort);
  if (embed) params.set("embed", "1");
  return params;
}

// ---------------------------------------------------------------------------
// LiveView Context, Events, Factory & Default Export
// ---------------------------------------------------------------------------

export interface TodosContext {
  backendLabel: string;
  todos: TodoItem[];
  filter: TodoFilter;
  sort: TodoSortMode;
  currentPath: string;
  embed: boolean;
  addForm: LiveForm<NewTodoFields>;
  editingId: string | null;
  editForm: LiveForm<EditTodoFields>;
}

export type TodosEvents =
  | { type: "validate-new"; todo?: Record<string, unknown> }
  | { type: "add-todo"; todo?: Record<string, unknown> }
  | { type: "toggle-all" }
  | { type: "toggle-todo"; id: string }
  | { type: "delete-todo"; id: string }
  | { type: "start-edit"; id: string }
  | { type: "validate-edit"; edit?: Record<string, unknown> }
  | { type: "save-edit"; edit?: Record<string, unknown> }
  | { type: "cancel-edit" }
  | { type: "cycle-priority"; id: string }
  | { type: "move-todo"; id: string; dir: "up" | "down" }
  | { type: "set-filter"; filter: string }
  | { type: "set-sort"; sort: string }
  | { type: "clear-completed" }
  | { type: "reset-todos" };

export function createTodosLiveView(store: TodosStore = createMemoryTodosStore()) {
  return createLiveView<TodosContext, TodosEvents>({
    async mount(socket) {
      socket.pageTitle("Classic TodoMVC");
      const [backendLabel, todos] = await Promise.all([store.getBackendLabel(), store.list()]);
      socket.assign({
        backendLabel,
        todos,
        filter: "all",
        sort: "manual",
        currentPath: "/showcase/todos",
        embed: false,
        addForm: newTodoForm.empty(),
        editingId: null,
        editForm: editTodoForm.empty(),
      });
    },

    handleParams(url, socket) {
      const filter = parseFilterParam(url.searchParams.get("filter"));
      const sort = parseSortParam(url.searchParams.get("sort"));
      const embed = url.searchParams.get("embed") === "1";
      socket.assign({
        filter,
        sort,
        currentPath: url.pathname || socket.context.currentPath,
        embed,
      });
      const filterLabel =
        filter === "all" ? "TodoMVC" : `TodoMVC (${filter[0].toUpperCase()}${filter.slice(1)})`;
      socket.pageTitle(filterLabel);
    },

    async handleEvent(event, socket) {
      if (event.type === "validate-new") {
        socket.assign({ addForm: newTodoForm.validate(event) });
        return;
      }

      if (event.type === "add-todo") {
        const form = newTodoForm.submit(event);
        if (!form.result) {
          socket.assign({ addForm: form });
          return;
        }
        await store.create({
          title: form.result.title,
          priority: form.result.priority,
        });
        const todos = await store.list();
        socket.assign({
          todos,
          addForm: newTodoForm.empty({ title: "", priority: form.result.priority }),
        });
        return;
      }

      if (event.type === "toggle-all") {
        const allCompleted =
          socket.context.todos.length > 0 && socket.context.todos.every((t) => t.completed);
        const todos = await store.toggleAll(!allCompleted);
        socket.assign({ todos });
        return;
      }

      if (event.type === "toggle-todo") {
        const existing = socket.context.todos.find((t) => t.id === event.id);
        if (!existing) return;
        await store.update(event.id, { completed: !existing.completed });
        socket.assign({ todos: await store.list() });
        return;
      }

      if (event.type === "delete-todo") {
        await store.remove(event.id);
        socket.assign({
          todos: await store.list(),
          editingId: socket.context.editingId === event.id ? null : socket.context.editingId,
        });
        return;
      }

      if (event.type === "start-edit") {
        const target = socket.context.todos.find((t) => t.id === event.id);
        if (!target) return;
        socket.assign({
          editingId: target.id,
          editForm: editTodoForm.empty({ title: target.title, priority: target.priority }),
        });
        return;
      }

      if (event.type === "validate-edit") {
        socket.assign({ editForm: editTodoForm.validate(event) });
        return;
      }

      if (event.type === "save-edit") {
        const editingId = socket.context.editingId;
        if (!editingId) return;
        const form = editTodoForm.submit(event);
        if (!form.result) {
          socket.assign({ editForm: form });
          return;
        }
        await store.update(editingId, {
          title: form.result.title,
          priority: form.result.priority,
        });
        socket.assign({
          todos: await store.list(),
          editingId: null,
          editForm: editTodoForm.empty(),
        });
        return;
      }

      if (event.type === "cancel-edit") {
        socket.assign({ editingId: null, editForm: editTodoForm.empty() });
        return;
      }

      if (event.type === "cycle-priority") {
        const target = socket.context.todos.find((t) => t.id === event.id);
        if (!target) return;
        await store.update(event.id, { priority: nextPriority(target.priority) });
        socket.assign({ todos: await store.list() });
        return;
      }

      if (event.type === "move-todo") {
        const ordered = sortTodos(socket.context.todos, "manual");
        const idx = ordered.findIndex((t) => t.id === event.id);
        if (idx === -1) return;
        const swapIdx = event.dir === "up" ? idx - 1 : idx + 1;
        if (swapIdx < 0 || swapIdx >= ordered.length) return;

        const nextOrder = ordered.slice();
        const [moved] = nextOrder.splice(idx, 1);
        nextOrder.splice(swapIdx, 0, moved);

        let todos: TodoItem[];
        if (store.reorder) {
          todos = await store.reorder(nextOrder.map((t) => t.id));
        } else {
          for (let i = 0; i < nextOrder.length; i++) {
            await store.update(nextOrder[i].id, { position: i });
          }
          todos = await store.list();
        }
        socket.assign({ todos });
        return;
      }

      if (event.type === "set-filter") {
        const nextFilter = parseFilterParam(event.filter);
        const params = buildPatchParams(nextFilter, socket.context.sort, socket.context.embed);
        socket.assign({ filter: nextFilter });
        await socket.pushPatch(socket.context.currentPath, params);
        return;
      }

      if (event.type === "set-sort") {
        const nextSort = parseSortParam(event.sort);
        const params = buildPatchParams(socket.context.filter, nextSort, socket.context.embed);
        socket.assign({ sort: nextSort });
        await socket.pushPatch(socket.context.currentPath, params);
        return;
      }

      if (event.type === "clear-completed") {
        const todos = await store.clearCompleted();
        socket.assign({ todos, editingId: null });
        return;
      }

      if (event.type === "reset-todos") {
        const todos = await store.reset();
        socket.assign({
          todos,
          editingId: null,
          addForm: newTodoForm.empty(),
          editForm: editTodoForm.empty(),
        });
      }
    },

    render(ctx, meta) {
      const remainingCount = ctx.todos.filter((t) => !t.completed).length;
      const completedCount = ctx.todos.length - remainingCount;
      const allCompleted = ctx.todos.length > 0 && remainingCount === 0;

      const sortedTodos = sortTodos(ctx.todos, ctx.sort);
      const visibleTodos = sortedTodos.filter((todo) => {
        if (ctx.filter === "active") return !todo.completed;
        if (ctx.filter === "completed") return todo.completed;
        return true;
      });

      const remainingLabel = `${remainingCount} ${remainingCount === 1 ? "item" : "items"} left`;

      const filterTabs: Array<{ id: TodoFilter; label: string; count: number }> = [
        { id: "all", label: "All", count: ctx.todos.length },
        { id: "active", label: "Active", count: remainingCount },
        { id: "completed", label: "Completed", count: completedCount },
      ];

      const sortModes: Array<{ id: TodoSortMode; label: string }> = [
        { id: "manual", label: "Manual" },
        { id: "priority", label: "Priority" },
        { id: "alpha", label: "A–Z" },
        { id: "newest", label: "Newest" },
      ];

      return (
        <main id="showcase-todos" class="mx-auto max-w-3xl space-y-5">
          {/* Header Card */}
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
                    {ctx.backendLabel}
                  </span>
                </div>
                <h1 class="mb-1 text-2xl font-bold tracking-tight text-slate-900">
                  Classic TodoMVC
                </h1>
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
              for={ctx.addForm}
              csrfToken={meta.csrfToken}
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
                    disabled={ctx.todos.length === 0}
                    phx-click="toggle-all"
                    aria-label="Toggle all todos completed"
                    class="h-4 w-4 rounded border-slate-300 accent-brand focus:ring-brand"
                  />
                  <span class="sr-only">Toggle all</span>
                </label>
              </div>

              <div class="min-w-0 flex-1">
                <Input
                  for={ctx.addForm}
                  name="title"
                  id="new-todo-input"
                  placeholder="What needs to be done?"
                  autocomplete="off"
                />
              </div>

              <div class="w-full sm:w-32">
                <Select
                  for={ctx.addForm}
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

          {/* Todo List & Footer Card */}
          <section class="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
            {/* Sort Toolbar */}
            <div class="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 bg-slate-50/70 px-5 py-2.5">
              <div class="flex items-center gap-1.5">
                <span class="text-xs font-semibold text-slate-500">Sort:</span>
                {sortModes.map((mode) => (
                  <button
                    key={mode.id}
                    id={`sort-${mode.id}`}
                    type="button"
                    phx-click="set-sort"
                    phx-value-sort={mode.id}
                    class={
                      ctx.sort === mode.id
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

            {/* Keyed Todo List */}
            {visibleTodos.length === 0 ? (
              <div id="todos-empty-state" class="px-6 py-10 text-center text-sm text-slate-500">
                {ctx.todos.length === 0
                  ? "No tasks yet. Add your first task above."
                  : `No ${ctx.filter} tasks match this filter.`}
              </div>
            ) : (
              <ul id="todo-list" class="m-0 list-none divide-y divide-slate-100 p-0">
                {visibleTodos.map((todo, idx) => {
                  const isEditing = ctx.editingId === todo.id;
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
                          for={ctx.editForm}
                          csrfToken={meta.csrfToken}
                          phx-change="validate-edit"
                          phx-submit="save-edit"
                          class="flex flex-col gap-2.5 sm:flex-row sm:items-start">
                          <div class="min-w-0 flex-1">
                            <Input
                              for={ctx.editForm}
                              name="title"
                              id={`edit-todo-input-${todo.id}`}
                              autoFocus
                              phx-keydown="cancel-edit"
                              phx-key="Escape"
                            />
                          </div>
                          <div class="w-full sm:w-28">
                            <Select
                              for={ctx.editForm}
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
                            <button
                              id={`save-edit-${todo.id}`}
                              type="submit"
                              class="px-3 py-2 text-xs">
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

                            {ctx.sort === "manual" ? (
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
            )}

            {/* Footer: Remaining Count, URL-synced Filter Tabs, Clear Completed */}
            <footer class="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 bg-slate-50 px-5 py-3">
              <span
                id="todos-remaining-count"
                class="font-mono text-xs font-semibold text-slate-700">
                {remainingLabel}
              </span>

              <nav
                aria-label="Todo filters"
                class="inline-flex items-center gap-1 rounded-lg bg-slate-200/70 p-1">
                {filterTabs.map((tab) => {
                  const active = ctx.filter === tab.id;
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
                      {tab.label}{" "}
                      <span class="ml-0.5 font-mono text-[10px] opacity-75">({tab.count})</span>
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
          </section>
        </main>
      );
    },
  });
}

export const todosLiveView = createTodosLiveView();
