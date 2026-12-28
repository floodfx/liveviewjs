import type { Database } from "@sqlite.org/sqlite-wasm";
import { normalizeBasePath } from "../../../galleryBasePath";
import { type OpenedSqliteDb, openSharedOpfsOrMemoryDb } from "../../../wasmSqlite";
import { DEFAULT_SEED_TODOS } from "./store";
import type { CreateTodoInput, TodoItem, TodoPriority, TodosStore, UpdateTodoPatch } from "./types";

/**
 * Real `@sqlite.org/sqlite-wasm` OPFS/in-memory `TodosStore` for `/showcase/todos` in the browser worker.
 */
export function createSqliteWasmTodosStore(options: { basePath?: string } = {}): TodosStore {
  const basePath = normalizeBasePath(options.basePath);
  let statePromise: Promise<OpenedSqliteDb> | null = null;

  async function ensureDb(): Promise<OpenedSqliteDb> {
    if (!statePromise) {
      statePromise = (async () => {
        const opened = await openSharedOpfsOrMemoryDb(basePath, "/todos.sqlite3");
        const { db } = opened;
        db.exec(`
          CREATE TABLE IF NOT EXISTS todos (
            id TEXT PRIMARY KEY,
            title TEXT NOT NULL,
            completed INTEGER NOT NULL DEFAULT 0,
            priority TEXT NOT NULL DEFAULT 'normal',
            position INTEGER NOT NULL DEFAULT 0,
            created_at TEXT NOT NULL
          );
          CREATE TABLE IF NOT EXISTS todos_meta (
            key TEXT PRIMARY KEY,
            value TEXT NOT NULL
          );
        `);
        const seeded = db.selectValue("SELECT value FROM todos_meta WHERE key = 'seeded'");
        if (!seeded) {
          db.transaction(() => {
            for (const item of DEFAULT_SEED_TODOS) {
              db.exec({
                sql: "INSERT OR IGNORE INTO todos (id, title, completed, priority, position, created_at) VALUES (?, ?, ?, ?, ?, ?)",
                bind: [
                  item.id,
                  item.title,
                  item.completed ? 1 : 0,
                  item.priority,
                  item.position,
                  item.createdAt,
                ],
              });
            }
            db.exec({
              sql: "INSERT OR REPLACE INTO todos_meta (key, value) VALUES ('seeded', '1')",
            });
          });
        }
        return opened;
      })();
    }
    return statePromise;
  }

  function listSync(db: Database): TodoItem[] {
    const rows = db.selectArrays(
      "SELECT id, title, completed, priority, position, created_at FROM todos ORDER BY position ASC, created_at ASC"
    );
    return rows.map((row) => ({
      id: String(row[0]),
      title: String(row[1]),
      completed: Number(row[2]) === 1,
      priority: (String(row[3]) as TodoPriority) || "normal",
      position: Number(row[4]),
      createdAt: String(row[5]),
    }));
  }

  return {
    async getBackendLabel(): Promise<string> {
      const { backendLabel } = await ensureDb();
      return backendLabel;
    },

    async list(): Promise<TodoItem[]> {
      const { db } = await ensureDb();
      return listSync(db);
    },

    async create(input: CreateTodoInput): Promise<TodoItem> {
      const { db } = await ensureDb();
      const maxPos = Number(db.selectValue("SELECT COALESCE(MAX(position), -1) FROM todos") ?? -1);
      const item: TodoItem = {
        id: `todo-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
        title: input.title.trim(),
        completed: false,
        priority: input.priority,
        position: maxPos + 1,
        createdAt: new Date().toISOString(),
      };
      db.exec({
        sql: "INSERT INTO todos (id, title, completed, priority, position, created_at) VALUES (?, ?, ?, ?, ?, ?)",
        bind: [item.id, item.title, 0, item.priority, item.position, item.createdAt],
      });
      return item;
    },

    async update(id: string, patch: UpdateTodoPatch): Promise<TodoItem | undefined> {
      const { db } = await ensureDb();
      const existing = listSync(db).find((t) => t.id === id);
      if (!existing) return undefined;
      const next: TodoItem = {
        ...existing,
        title: patch.title !== undefined ? patch.title.trim() : existing.title,
        completed: patch.completed !== undefined ? patch.completed : existing.completed,
        priority: patch.priority !== undefined ? patch.priority : existing.priority,
        position: patch.position !== undefined ? patch.position : existing.position,
      };
      db.exec({
        sql: "UPDATE todos SET title = ?, completed = ?, priority = ?, position = ? WHERE id = ?",
        bind: [next.title, next.completed ? 1 : 0, next.priority, next.position, id],
      });
      return next;
    },

    async remove(id: string): Promise<void> {
      const { db } = await ensureDb();
      db.exec({ sql: "DELETE FROM todos WHERE id = ?", bind: [id] });
    },

    async toggleAll(completed: boolean): Promise<TodoItem[]> {
      const { db } = await ensureDb();
      db.exec({ sql: "UPDATE todos SET completed = ?", bind: [completed ? 1 : 0] });
      return listSync(db);
    },

    async clearCompleted(): Promise<TodoItem[]> {
      const { db } = await ensureDb();
      db.exec("DELETE FROM todos WHERE completed = 1");
      return listSync(db);
    },

    async reorder(orderedIds: string[]): Promise<TodoItem[]> {
      const { db } = await ensureDb();
      db.transaction(() => {
        orderedIds.forEach((id, idx) => {
          db.exec({ sql: "UPDATE todos SET position = ? WHERE id = ?", bind: [idx, id] });
        });
      });
      return listSync(db);
    },

    async reset(): Promise<TodoItem[]> {
      const { db } = await ensureDb();
      db.transaction(() => {
        db.exec("DELETE FROM todos");
        for (const item of DEFAULT_SEED_TODOS) {
          db.exec({
            sql: "INSERT INTO todos (id, title, completed, priority, position, created_at) VALUES (?, ?, ?, ?, ?, ?)",
            bind: [
              item.id,
              item.title,
              item.completed ? 1 : 0,
              item.priority,
              item.position,
              item.createdAt,
            ],
          });
        }
        db.exec("INSERT OR REPLACE INTO todos_meta (key, value) VALUES ('seeded', '1')");
      });
      return listSync(db);
    },
  };
}
