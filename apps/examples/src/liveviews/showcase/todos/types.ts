import type { LiveForm } from "liveviewjs";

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

export interface NewTodoFields {
  title: string;
  priority: TodoPriority;
}

export interface EditTodoFields {
  title: string;
  priority: TodoPriority;
}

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
