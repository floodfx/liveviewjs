import sqlite3InitModule, {
  type Database,
  type SAHPoolUtil,
  type Sqlite3Static,
} from "@sqlite.org/sqlite-wasm";
import { normalizeBasePath } from "./galleryBasePath";
import {
  SQLITE_STUDIO_SEED_TABLES,
  type SqliteNotebookBackend,
  type SqlQueryResult,
  type SqlRow,
  type SqlTableColumnSchema,
  type SqlTableSchema,
  type SqlValue,
} from "./liveviews/showcase/sqliteStudioTsx";
import {
  DEFAULT_SEED_TODOS,
  type CreateTodoInput,
  type TodoItem,
  type TodoPriority,
  type TodosStore,
  type UpdateTodoPatch,
} from "./liveviews/showcase/todosTsx";

export interface OpenedSqliteDb {
  db: Database;
  backendLabel: string;
}

let sqlite3Promise: Promise<Sqlite3Static> | null = null;
let opfsPoolPromise: Promise<SAHPoolUtil | null> | null = null;

export function getSharedSqlite3(basePath: string = ""): Promise<Sqlite3Static> {
  if (!sqlite3Promise) {
    const normalized = normalizeBasePath(basePath);
    const initFn = sqlite3InitModule as unknown as (
      opts?: Record<string, unknown>
    ) => Promise<Sqlite3Static>;
    sqlite3Promise = initFn({
      locateFile: (file: string) =>
        file.endsWith(".wasm")
          ? `${normalized}/assets/sqlite3.wasm`
          : `${normalized}/assets/${file}`,
      print: () => {},
      printErr: () => {},
    });
  }
  return sqlite3Promise;
}

async function getSharedOpfsPool(sqlite3: Sqlite3Static): Promise<SAHPoolUtil | null> {
  if (!opfsPoolPromise) {
    opfsPoolPromise = sqlite3
      .installOpfsSAHPoolVfs({ name: "liveviewjs-examples-uploads" })
      .catch(() => null);
  }
  return opfsPoolPromise;
}

export async function openSharedOpfsOrMemoryDb(
  basePath: string,
  opfsFilename: string
): Promise<OpenedSqliteDb> {
  const sqlite3 = await getSharedSqlite3(basePath);
  const poolUtil = await getSharedOpfsPool(sqlite3);
  if (poolUtil) {
    try {
      return {
        db: new poolUtil.OpfsSAHPoolDb(opfsFilename),
        backendLabel: "SQLite WASM (OPFS)",
      };
    } catch {
      // Fall through to :memory: if OPFS file is locked by another tab
    }
  }
  return {
    db: new sqlite3.oo1.DB(":memory:"),
    backendLabel: "SQLite WASM (in-memory)",
  };
}

function quoteIdent(ident: string): string {
  return `"${ident.replace(/"/g, '""')}"`;
}

function toSqlValue(raw: unknown): SqlValue {
  if (raw === null || raw === undefined) return null;
  if (typeof raw === "string" || typeof raw === "number" || typeof raw === "boolean") return raw;
  if (typeof raw === "bigint") return Number(raw);
  if (raw instanceof Uint8Array) return `<BLOB ${raw.byteLength}B>`;
  return String(raw);
}

function toBindValue(val: SqlValue): string | number | null {
  if (val === null || val === undefined) return null;
  if (typeof val === "boolean") return val ? 1 : 0;
  return val;
}

const EDITABLE_TABLES = new Set(
  SQLITE_STUDIO_SEED_TABLES.filter((t) => t.editable).map((t) => t.name.toLowerCase())
);

function detectSourceTable(sql: string, tableNames: Set<string>): string | undefined {
  const cleaned = sql
    .replace(/--[^\n]*/g, " ")
    .replace(/\/\*[\s\S]*?\*\//g, " ")
    .trim();
  if (!/^select\b/i.test(cleaned)) return undefined;
  if (/\b(join|group\s+by|union|intersect|except|having)\b/i.test(cleaned)) return undefined;
  const match = /\bfrom\s+["'`]?([a-zA-Z_][a-zA-Z0-9_]*)["'`]?/i.exec(cleaned);
  if (!match) return undefined;
  const candidate = match[1].toLowerCase();
  return tableNames.has(candidate) ? candidate : undefined;
}

function seedNotebookTables(db: Database): void {
  db.transaction(() => {
    for (const table of SQLITE_STUDIO_SEED_TABLES) {
      const colDefs = table.columns.map((col) => {
        const parts = [quoteIdent(col.name), col.type];
        if (col.primaryKey) parts.push("PRIMARY KEY");
        if (col.notNull) parts.push("NOT NULL");
        return parts.join(" ");
      });
      db.exec(`CREATE TABLE ${quoteIdent(table.name)} (${colDefs.join(", ")})`);
      const colNames = table.columns.map((c) => quoteIdent(c.name)).join(", ");
      const placeholders = table.columns.map(() => "?").join(", ");
      const insertSql = `INSERT INTO ${quoteIdent(
        table.name
      )} (${colNames}) VALUES (${placeholders})`;
      for (const row of table.rows) {
        db.exec({
          sql: insertSql,
          bind: table.columns.map((c) => toBindValue(row[c.name] ?? null)),
        });
      }
    }
  });
}

/**
 * Real `@sqlite.org/sqlite-wasm` backend for `/showcase/sqlite-studio` in the browser worker.
 * Runs genuine SQLite 3 WASM (`:memory:`) with full SQL support (CTEs, JOINs, window functions, DDL/DML).
 */
export function createSqliteWasmNotebookBackend(
  options: { basePath?: string } = {}
): SqliteNotebookBackend {
  const basePath = normalizeBasePath(options.basePath);
  let dbPromise: Promise<Database> | null = null;

  async function ensureDb(): Promise<Database> {
    if (!dbPromise) {
      dbPromise = (async () => {
        const sqlite3 = await getSharedSqlite3(basePath);
        const db = new sqlite3.oo1.DB(":memory:");
        seedNotebookTables(db);
        return db;
      })();
    }
    return dbPromise;
  }

  function readTablesSync(db: Database): SqlTableSchema[] {
    const names = db
      .selectArrays(
        "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY rowid ASC"
      )
      .map((r) => String(r[0]));

    return names.map((name) => {
      const pragmaRows = db.selectArrays(`PRAGMA table_info(${quoteIdent(name)})`);
      const columns: SqlTableColumnSchema[] = pragmaRows.map((col) => ({
        name: String(col[1]),
        type: String(col[2] || "TEXT"),
        notNull: Number(col[3]) === 1,
        primaryKey: Number(col[5]) > 0,
      }));
      const rowCount = Number(db.selectValue(`SELECT COUNT(*) FROM ${quoteIdent(name)}`) ?? 0);
      return {
        name,
        columns,
        rowCount,
        editable: EDITABLE_TABLES.has(name.toLowerCase()),
      };
    });
  }

  return {
    getBackendLabel() {
      return "SQLite WASM (in-memory)";
    },

    async listTables(): Promise<SqlTableSchema[]> {
      const db = await ensureDb();
      return readTablesSync(db);
    },

    async execute(sql: string): Promise<SqlQueryResult> {
      const trimmed = sql.trim();
      if (!trimmed) {
        throw new Error("Enter a SQL query to run.");
      }
      const db = await ensureDb();
      const start = performance.now();
      const columnNames: string[] = [];
      const rawRows: Record<string, unknown>[] = [];
      db.exec({
        sql: trimmed,
        rowMode: "object",
        columnNames,
        callback(row) {
          rawRows.push(row as Record<string, unknown>);
        },
      });
      const durationMs = Math.max(0.1, Number((performance.now() - start).toFixed(2)));
      const rows: SqlRow[] = rawRows.map((raw) => {
        const out: SqlRow = {};
        for (const col of columnNames) {
          out[col] = toSqlValue(raw[col]);
        }
        return out;
      });
      const changes = Number(db.changes());
      const tables = readTablesSync(db);
      const tableSet = new Set(tables.map((t) => t.name.toLowerCase()));
      const sourceTable = columnNames.length > 0 ? detectSourceTable(trimmed, tableSet) : undefined;
      return {
        columns: columnNames,
        rows,
        rowCount: rows.length,
        changes: columnNames.length === 0 ? changes : undefined,
        durationMs,
        sourceTable,
        message:
          columnNames.length === 0
            ? `Statement executed (${changes} row${changes === 1 ? "" : "s"} affected).`
            : undefined,
      };
    },

    async updateRow(table: string, id: number | string, patch: Record<string, SqlValue>) {
      const db = await ensureDb();
      const schema = readTablesSync(db).find((t) => t.name.toLowerCase() === table.toLowerCase());
      if (!schema) throw new Error(`Unknown table "${table}".`);
      const validCols = new Set(schema.columns.map((c) => c.name));
      const entries = Object.entries(patch).filter(([col]) => col !== "id" && validCols.has(col));
      if (entries.length === 0) return;
      const setSql = entries.map(([col]) => `${quoteIdent(col)} = ?`).join(", ");
      const bind = [...entries.map(([, val]) => toBindValue(val)), toBindValue(id)];
      db.exec({
        sql: `UPDATE ${quoteIdent(schema.name)} SET ${setSql} WHERE "id" = ?`,
        bind,
      });
    },

    async insertRows(table: string, rowsToInsert: SqlRow[]): Promise<number> {
      const db = await ensureDb();
      const schema = readTablesSync(db).find((t) => t.name.toLowerCase() === table.toLowerCase());
      if (!schema) throw new Error(`Unknown table "${table}".`);
      const colNames = schema.columns.map((c) => c.name);
      const nonPkCols = schema.columns.filter((c) => !c.primaryKey).map((c) => c.name);
      let inserted = 0;
      db.transaction(() => {
        for (const row of rowsToInsert) {
          const cols = row.id !== undefined && row.id !== null ? colNames : nonPkCols;
          const sql = `INSERT INTO ${quoteIdent(schema.name)} (${cols
            .map(quoteIdent)
            .join(", ")}) VALUES (${cols.map(() => "?").join(", ")})`;
          db.exec({
            sql,
            bind: cols.map((c) => toBindValue(row[c] ?? null)),
          });
          inserted += 1;
        }
      });
      return inserted;
    },

    async reset(): Promise<void> {
      const db = await ensureDb();
      const tables = readTablesSync(db);
      db.transaction(() => {
        for (const t of tables) {
          db.exec(`DROP TABLE IF EXISTS ${quoteIdent(t.name)}`);
        }
      });
      seedNotebookTables(db);
    },
  };
}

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
