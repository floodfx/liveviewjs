import sqlite3InitModule, {
  type Database,
  type SAHPoolUtil,
  type Sqlite3Static,
} from "@sqlite.org/sqlite-wasm";
import { normalizeBasePath } from "./galleryBasePath";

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

export async function getSharedOpfsPool(sqlite3: Sqlite3Static): Promise<SAHPoolUtil | null> {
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
