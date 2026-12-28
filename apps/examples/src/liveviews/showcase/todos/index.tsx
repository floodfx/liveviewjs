import { createFormFactory, createLiveView } from "liveviewjs";
import { z } from "zod";
import { TodoList, TodosFooter, TodosHeader, TodosMetaFooter } from "./components";
import {
  buildPatchParams,
  createMemoryTodosStore,
  moveTodoInStore,
  nextPriority,
  parseFilterParam,
  parseSortParam,
  sortTodos,
} from "./store";
import type { TodosContext, TodosEvents, TodosStore } from "./types";

export { createMemoryTodosStore, DEFAULT_SEED_TODOS } from "./store";
export type {
  CreateTodoInput,
  TodoFilter,
  TodoItem,
  TodoPriority,
  TodosContext,
  TodosEvents,
  TodoSortMode,
  TodosStore,
  UpdateTodoPatch,
} from "./types";

const priorityEnum = z.enum(["low", "normal", "high"]);

const newTodoForm = createFormFactory(
  z.object({
    title: z
      .string()
      .trim()
      .min(1, "Please enter a task title")
      .max(140, "Task title must be 140 characters or fewer"),
    priority: priorityEnum.default("normal"),
  }),
  { as: "todo", defaults: { title: "", priority: "normal" } }
);

const editTodoForm = createFormFactory(
  z.object({
    title: z
      .string()
      .trim()
      .min(1, "Task title cannot be blank")
      .max(140, "Task title must be 140 characters or fewer"),
    priority: priorityEnum.default("normal"),
  }),
  { as: "edit", defaults: { title: "", priority: "normal" } }
);

export function createTodosLiveView(store: TodosStore = createMemoryTodosStore()) {
  return createLiveView<TodosContext, TodosEvents>({
    async mount(socket) {
      socket.pageTitle("todos");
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
      socket.pageTitle(filter === "all" ? "todos" : `todos — ${filter}`);
    },

    async handleEvent(event, socket) {
      switch (event.type) {
        case "validate-new":
          socket.assign({ addForm: newTodoForm.validate(event) });
          return;

        case "add-todo": {
          const form = newTodoForm.submit(event);
          if (!form.result) {
            socket.assign({ addForm: form });
            return;
          }
          await store.create({ title: form.result.title, priority: form.result.priority });
          socket.assign({
            todos: await store.list(),
            addForm: newTodoForm.empty({ title: "", priority: form.result.priority }),
          });
          return;
        }

        case "toggle-all": {
          const allCompleted =
            socket.context.todos.length > 0 && socket.context.todos.every((t) => t.completed);
          socket.assign({ todos: await store.toggleAll(!allCompleted) });
          return;
        }

        case "toggle-todo": {
          const existing = socket.context.todos.find((t) => t.id === event.id);
          if (!existing) return;
          await store.update(event.id, { completed: !existing.completed });
          socket.assign({ todos: await store.list() });
          return;
        }

        case "delete-todo":
          await store.remove(event.id);
          socket.assign({
            todos: await store.list(),
            editingId: socket.context.editingId === event.id ? null : socket.context.editingId,
          });
          return;

        case "start-edit": {
          const target = socket.context.todos.find((t) => t.id === event.id);
          if (!target) return;
          socket.assign({
            editingId: target.id,
            editForm: editTodoForm.empty({ title: target.title, priority: target.priority }),
          });
          return;
        }

        case "validate-edit":
          socket.assign({ editForm: editTodoForm.validate(event) });
          return;

        case "save-edit": {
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

        case "cancel-edit":
          socket.assign({ editingId: null, editForm: editTodoForm.empty() });
          return;

        case "cycle-priority": {
          const target = socket.context.todos.find((t) => t.id === event.id);
          if (!target) return;
          await store.update(event.id, { priority: nextPriority(target.priority) });
          socket.assign({ todos: await store.list() });
          return;
        }

        case "move-todo": {
          const todos = await moveTodoInStore(store, socket.context.todos, event.id, event.dir);
          if (todos) socket.assign({ todos });
          return;
        }

        case "set-filter": {
          const nextFilter = parseFilterParam(event.filter);
          const params = buildPatchParams(nextFilter, socket.context.sort, socket.context.embed);
          socket.assign({ filter: nextFilter });
          await socket.pushPatch(socket.context.currentPath, params);
          return;
        }

        case "set-sort": {
          const nextSort = parseSortParam(event.sort);
          const params = buildPatchParams(socket.context.filter, nextSort, socket.context.embed);
          socket.assign({ sort: nextSort });
          await socket.pushPatch(socket.context.currentPath, params);
          return;
        }

        case "clear-completed":
          socket.assign({ todos: await store.clearCompleted(), editingId: null });
          return;

        case "reset-todos":
          socket.assign({
            todos: await store.reset(),
            editingId: null,
            addForm: newTodoForm.empty(),
            editForm: editTodoForm.empty(),
          });
          return;
      }
    },

    render(ctx, meta) {
      const remainingCount = ctx.todos.filter((t) => !t.completed).length;
      const completedCount = ctx.todos.length - remainingCount;
      const allCompleted = ctx.todos.length > 0 && remainingCount === 0;
      const visibleTodos = sortTodos(ctx.todos, ctx.sort).filter((todo) =>
        ctx.filter === "active"
          ? !todo.completed
          : ctx.filter === "completed"
          ? todo.completed
          : true
      );

      return (
        <main id="showcase-todos" class="mx-auto max-w-2xl py-2">
          <h1 class="mb-5 text-center font-display text-5xl font-extralight tracking-tight text-brand/85">
            todos
          </h1>

          <section class="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
            <TodosHeader ctx={ctx} allCompleted={allCompleted} csrfToken={meta.csrfToken} />
            <TodoList ctx={ctx} visibleTodos={visibleTodos} csrfToken={meta.csrfToken} />
            <TodosFooter
              remainingCount={remainingCount}
              completedCount={completedCount}
              filter={ctx.filter}
            />
          </section>

          <TodosMetaFooter sort={ctx.sort} backendLabel={ctx.backendLabel} />
        </main>
      );
    },
  });
}

export const todosLiveView = createTodosLiveView();
