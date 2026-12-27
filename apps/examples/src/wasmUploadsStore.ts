import sqlite3InitModule, { type Database, type Sqlite3Static } from "@sqlite.org/sqlite-wasm";
import { normalizeBasePath } from "./galleryBasePath";
import {
  buildSafeImagePreviewDataUrl,
  MAX_UPLOADS_STORE_BYTES,
  type InsertUploadInput,
  type SavedUploadRow,
  type UploadsStore,
} from "./liveviews/tsx/uploadsTsx";

interface SqliteDbState {
  db: Database;
  backendLabel: string;
}

export interface CreateSqliteWasmUploadsStoreOptions {
  basePath?: string;
  maxBytes?: number;
}

/**
 * Lazy-initialized SQLite WASM `UploadsStore` for browser Web Workers.
 * Prefers OPFS SAHPool VFS (works without COOP/COEP headers on static hosts like GitHub Pages)
 * and falls back cleanly to `:memory:` when OPFS SAHPool is unavailable or locked by another tab.
 * All SQL statements use strictly parameterized bindings (`?` / `bind`).
 */
export function createSqliteWasmUploadsStore(
  options: CreateSqliteWasmUploadsStoreOptions = {}
): UploadsStore {
  const basePath = normalizeBasePath(options.basePath);
  const maxBytes = options.maxBytes ?? MAX_UPLOADS_STORE_BYTES;
  let statePromise: Promise<SqliteDbState> | null = null;

  async function ensureDb(): Promise<SqliteDbState> {
    if (!statePromise) {
      statePromise = (async () => {
        const initFn = sqlite3InitModule as unknown as (
          opts?: Record<string, unknown>
        ) => Promise<Sqlite3Static>;
        const sqlite3 = await initFn({
          locateFile: (file: string) =>
            file.endsWith(".wasm")
              ? `${basePath}/assets/sqlite3.wasm`
              : `${basePath}/assets/${file}`,
          print: () => {},
          printErr: () => {},
        });

        let db: Database;
        let backendLabel: string;
        try {
          const poolUtil = await sqlite3.installOpfsSAHPoolVfs({
            name: "liveviewjs-examples-uploads",
          });
          db = new poolUtil.OpfsSAHPoolDb("/uploads.sqlite3");
          backendLabel = "SQLite WASM (OPFS)";
        } catch {
          db = new sqlite3.oo1.DB(":memory:");
          backendLabel = "SQLite WASM (in-memory)";
        }

        db.exec(`
          CREATE TABLE IF NOT EXISTS uploads (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT NOT NULL,
            mime_type TEXT NOT NULL,
            size INTEGER NOT NULL,
            sha256 TEXT NOT NULL,
            data BLOB NOT NULL,
            created_at TEXT NOT NULL
          )
        `);

        return { db, backendLabel };
      })();
    }
    return statePromise;
  }

  return {
    async getBackendLabel(): Promise<string> {
      const { backendLabel } = await ensureDb();
      return backendLabel;
    },

    async list(): Promise<SavedUploadRow[]> {
      const { db } = await ensureDb();
      const rows: SavedUploadRow[] = [];
      db.exec({
        sql: "SELECT id, name, mime_type, size, sha256, data, created_at FROM uploads ORDER BY id ASC",
        rowMode: "array",
        callback(row) {
          const id = Number(row[0]);
          const name = String(row[1]);
          const mimeType = String(row[2]);
          const size = Number(row[3]);
          const sha256 = String(row[4]);
          const rawData = row[5] instanceof Uint8Array ? row[5] : new Uint8Array();
          const createdAt = String(row[6]);
          rows.push({
            id,
            name,
            mimeType,
            size,
            sha256,
            previewDataUrl: buildSafeImagePreviewDataUrl(mimeType, rawData),
            createdAt,
          });
        },
      });
      return rows;
    },

    async insert(input: InsertUploadInput): Promise<SavedUploadRow> {
      const { db } = await ensureDb();
      const createdAt = new Date().toISOString();
      const mimeType = input.mimeType || "application/octet-stream";
      let insertedId = 0;

      db.transaction(() => {
        let totalBytes = Number(
          db.selectValue("SELECT COALESCE(SUM(size), 0) FROM uploads") ?? 0
        );

        while (totalBytes + input.size > maxBytes) {
          const oldest = db.selectArray(
            "SELECT id, size FROM uploads ORDER BY id ASC LIMIT 1"
          );
          if (!oldest || oldest.length < 2) {
            break;
          }
          const oldestId = Number(oldest[0]);
          const oldestSize = Number(oldest[1]);
          db.exec({
            sql: "DELETE FROM uploads WHERE id = ?",
            bind: [oldestId],
          });
          totalBytes = Math.max(0, totalBytes - oldestSize);
        }

        db.exec({
          sql: "INSERT INTO uploads (name, mime_type, size, sha256, data, created_at) VALUES (?, ?, ?, ?, ?, ?)",
          bind: [input.name, mimeType, input.size, input.sha256, input.data, createdAt],
        });
        insertedId = Number(db.selectValue("SELECT last_insert_rowid()") ?? 0);
      });

      return {
        id: insertedId,
        name: input.name,
        mimeType,
        size: input.size,
        sha256: input.sha256,
        previewDataUrl: buildSafeImagePreviewDataUrl(mimeType, input.data),
        createdAt,
      };
    },

    async remove(id: number): Promise<void> {
      const { db } = await ensureDb();
      db.exec({
        sql: "DELETE FROM uploads WHERE id = ?",
        bind: [id],
      });
    },

    async reset(): Promise<void> {
      const { db } = await ensureDb();
      db.exec("DELETE FROM uploads");
    },
  };
}
