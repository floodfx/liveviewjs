import type { TodoFilter, TodoItem, TodoPriority, TodoSortMode, TodosStore } from "./types";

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
// Domain Helpers
// ---------------------------------------------------------------------------

const PRIORITY_WEIGHT: Record<TodoPriority, number> = {
  high: 0,
  normal: 1,
  low: 2,
};

export function nextPriority(current: TodoPriority): TodoPriority {
  if (current === "low") return "normal";
  if (current === "normal") return "high";
  return "low";
}

export function parseFilterParam(raw: string | null): TodoFilter {
  if (raw === "active" || raw === "completed") return raw;
  return "all";
}

export function parseSortParam(raw: string | null): TodoSortMode {
  if (raw === "priority" || raw === "alpha" || raw === "newest") return raw;
  return "manual";
}

export function sortTodos(items: readonly TodoItem[], mode: TodoSortMode): TodoItem[] {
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

export function buildPatchParams(
  filter: TodoFilter,
  sort: TodoSortMode,
  embed: boolean
): URLSearchParams {
  const params = new URLSearchParams();
  if (filter !== "all") params.set("filter", filter);
  if (sort !== "manual") params.set("sort", sort);
  if (embed) params.set("embed", "1");
  return params;
}

export async function moveTodoInStore(
  store: TodosStore,
  todos: readonly TodoItem[],
  id: string,
  dir: "up" | "down"
): Promise<TodoItem[] | null> {
  const ordered = sortTodos(todos, "manual");
  const idx = ordered.findIndex((t) => t.id === id);
  if (idx === -1) return null;
  const swapIdx = dir === "up" ? idx - 1 : idx + 1;
  if (swapIdx < 0 || swapIdx >= ordered.length) return null;

  const nextOrder = ordered.slice();
  const [moved] = nextOrder.splice(idx, 1);
  nextOrder.splice(swapIdx, 0, moved);

  if (store.reorder) {
    return store.reorder(nextOrder.map((t) => t.id));
  }
  for (let i = 0; i < nextOrder.length; i++) {
    await store.update(nextOrder[i].id, { position: i });
  }
  return store.list();
}
