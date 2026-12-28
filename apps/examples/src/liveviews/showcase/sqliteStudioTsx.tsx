import {
  createFormFactory,
  createLiveView,
  Form,
  Input,
  LiveFileInput,
  LiveForm,
  Select,
  Textarea,
  uploadErrors,
  uploadErrorToString,
} from "liveviewjs";
import { z } from "zod";

export type SqlValue = string | number | boolean | null;
export type SqlRow = Record<string, SqlValue>;

export interface SqlTableColumnSchema {
  name: string;
  type: "INTEGER" | "REAL" | "TEXT" | "BOOLEAN" | string;
  primaryKey?: boolean;
  notNull?: boolean;
}

export interface SqlTableSchema {
  name: string;
  columns: SqlTableColumnSchema[];
  rowCount: number;
  editable?: boolean;
}

export interface SqlQueryResult {
  columns: string[];
  rows: SqlRow[];
  rowCount: number;
  changes?: number;
  durationMs: number;
  sourceTable?: string;
  message?: string;
}

/**
 * Pluggable SQL execution backend for the Live SQLite Query Notebook.
 * Defaults to a zero-dependency pure-TS relational SQL engine in memory,
 * and can be swapped with a real SQLite WASM / sql.js adapter in browser builds.
 */
export interface SqliteNotebookBackend {
  getBackendLabel(): Promise<string> | string;
  listTables(): Promise<SqlTableSchema[]> | SqlTableSchema[];
  execute(sql: string): Promise<SqlQueryResult> | SqlQueryResult;
  updateRow?(
    table: string,
    id: number | string,
    patch: Record<string, SqlValue>
  ): Promise<void> | void;
  insertRows?(table: string, rows: SqlRow[]): Promise<number> | number;
  reset(): Promise<void> | void;
}

export interface SqlPresetQuery {
  id: string;
  label: string;
  description: string;
  sql: string;
}

export const SQL_PRESET_QUERIES: readonly SqlPresetQuery[] = [
  {
    id: "top-throughput",
    label: "Top services by throughput",
    description: "Highest requests/sec services with p95 latency and health status.",
    sql: "SELECT id, name, region, requests_per_sec, p95_ms, status FROM services ORDER BY requests_per_sec DESC LIMIT 8",
  },
  {
    id: "recent-incidents",
    label: "Recent incidents",
    description: "Latest production incidents ordered by open timestamp.",
    sql: "SELECT id, service, region, severity, summary, mttr_min, status, opened_at FROM incidents ORDER BY opened_at DESC LIMIT 10",
  },
  {
    id: "slow-endpoints",
    label: "Slow endpoints > 100ms",
    description: "Services exceeding the 100ms p95 latency SLO.",
    sql: "SELECT id, name, region, p95_ms, error_rate_pct, status FROM services WHERE p95_ms > 100 ORDER BY p95_ms DESC",
  },
  {
    id: "error-rate-region",
    label: "Error rate by region",
    description: "Regional service count, average error rate %, and p95 latency.",
    sql: "SELECT region, COUNT(*) AS service_count, AVG(error_rate_pct) AS avg_error_pct, AVG(p95_ms) AS avg_p95_ms FROM services GROUP BY region ORDER BY avg_error_pct DESC",
  },
];

interface TableSeedDefinition {
  name: string;
  editable: boolean;
  columns: SqlTableColumnSchema[];
  rows: SqlRow[];
}

export const SQLITE_STUDIO_SEED_TABLES: readonly TableSeedDefinition[] = [
  {
    name: "services",
    editable: true,
    columns: [
      { name: "id", type: "INTEGER", primaryKey: true, notNull: true },
      { name: "name", type: "TEXT", notNull: true },
      { name: "region", type: "TEXT", notNull: true },
      { name: "requests_per_sec", type: "INTEGER", notNull: true },
      { name: "p95_ms", type: "REAL", notNull: true },
      { name: "error_rate_pct", type: "REAL", notNull: true },
      { name: "status", type: "TEXT", notNull: true },
    ],
    rows: [
      {
        id: 1,
        name: "edge-gateway",
        region: "us-east-1",
        requests_per_sec: 4820,
        p95_ms: 42.5,
        error_rate_pct: 0.18,
        status: "healthy",
      },
      {
        id: 2,
        name: "realtime-hub",
        region: "eu-west-1",
        requests_per_sec: 3850,
        p95_ms: 31.2,
        error_rate_pct: 0.11,
        status: "healthy",
      },
      {
        id: 3,
        name: "auth-service",
        region: "us-east-1",
        requests_per_sec: 3190,
        p95_ms: 68.0,
        error_rate_pct: 0.42,
        status: "healthy",
      },
      {
        id: 4,
        name: "checkout-api",
        region: "us-west-2",
        requests_per_sec: 2640,
        p95_ms: 148.2,
        error_rate_pct: 1.85,
        status: "degraded",
      },
      {
        id: 5,
        name: "notify-dispatch",
        region: "ap-south-1",
        requests_per_sec: 2150,
        p95_ms: 54.0,
        error_rate_pct: 0.28,
        status: "healthy",
      },
      {
        id: 6,
        name: "search-indexer",
        region: "eu-west-1",
        requests_per_sec: 1980,
        p95_ms: 124.6,
        error_rate_pct: 0.95,
        status: "degraded",
      },
      {
        id: 7,
        name: "billing-worker",
        region: "us-west-2",
        requests_per_sec: 1420,
        p95_ms: 186.4,
        error_rate_pct: 2.34,
        status: "degraded",
      },
      {
        id: 8,
        name: "media-transcoder",
        region: "ap-south-1",
        requests_per_sec: 890,
        p95_ms: 242.8,
        error_rate_pct: 3.12,
        status: "incident",
      },
    ],
  },
  {
    name: "deployments",
    editable: true,
    columns: [
      { name: "id", type: "INTEGER", primaryKey: true, notNull: true },
      { name: "service", type: "TEXT", notNull: true },
      { name: "version", type: "TEXT", notNull: true },
      { name: "region", type: "TEXT", notNull: true },
      { name: "author", type: "TEXT", notNull: true },
      { name: "duration_sec", type: "INTEGER", notNull: true },
      { name: "status", type: "TEXT", notNull: true },
      { name: "deployed_at", type: "TEXT", notNull: true },
    ],
    rows: [
      {
        id: 1,
        service: "edge-gateway",
        version: "v4.12.0",
        region: "us-east-1",
        author: "maya.chen",
        duration_sec: 48,
        status: "succeeded",
        deployed_at: "2026-04-12 09:15",
      },
      {
        id: 2,
        service: "checkout-api",
        version: "v2.8.3",
        region: "us-west-2",
        author: "diego.silva",
        duration_sec: 112,
        status: "rolling_back",
        deployed_at: "2026-04-12 10:04",
      },
      {
        id: 3,
        service: "realtime-hub",
        version: "v3.4.1",
        region: "eu-west-1",
        author: "priya.nair",
        duration_sec: 39,
        status: "succeeded",
        deployed_at: "2026-04-12 11:22",
      },
      {
        id: 4,
        service: "media-transcoder",
        version: "v1.19.0",
        region: "ap-south-1",
        author: "liam.okafor",
        duration_sec: 194,
        status: "failed",
        deployed_at: "2026-04-12 12:41",
      },
      {
        id: 5,
        service: "search-indexer",
        version: "v5.1.2",
        region: "eu-west-1",
        author: "hana.sato",
        duration_sec: 86,
        status: "succeeded",
        deployed_at: "2026-04-12 13:18",
      },
      {
        id: 6,
        service: "billing-worker",
        version: "v2.21.4",
        region: "us-west-2",
        author: "alex.rivera",
        duration_sec: 74,
        status: "succeeded",
        deployed_at: "2026-04-12 14:05",
      },
    ],
  },
  {
    name: "incidents",
    editable: true,
    columns: [
      { name: "id", type: "INTEGER", primaryKey: true, notNull: true },
      { name: "service", type: "TEXT", notNull: true },
      { name: "region", type: "TEXT", notNull: true },
      { name: "severity", type: "TEXT", notNull: true },
      { name: "summary", type: "TEXT", notNull: true },
      { name: "mttr_min", type: "INTEGER", notNull: true },
      { name: "status", type: "TEXT", notNull: true },
      { name: "opened_at", type: "TEXT", notNull: true },
    ],
    rows: [
      {
        id: 1,
        service: "media-transcoder",
        region: "ap-south-1",
        severity: "sev1",
        summary: "GPU worker queue saturation after v1.19 rollout",
        mttr_min: 47,
        status: "open",
        opened_at: "2026-04-12 12:44",
      },
      {
        id: 2,
        service: "checkout-api",
        region: "us-west-2",
        severity: "sev2",
        summary: "Elevated payment gateway retry latency",
        mttr_min: 28,
        status: "mitigated",
        opened_at: "2026-04-12 10:12",
      },
      {
        id: 3,
        service: "billing-worker",
        region: "us-west-2",
        severity: "sev2",
        summary: "Connection pool exhaustion during invoice batch",
        mttr_min: 34,
        status: "resolved",
        opened_at: "2026-04-11 22:30",
      },
      {
        id: 4,
        service: "search-indexer",
        region: "eu-west-1",
        severity: "sev3",
        summary: "Shard rebalance increased tail latency",
        mttr_min: 19,
        status: "resolved",
        opened_at: "2026-04-11 16:08",
      },
      {
        id: 5,
        service: "auth-service",
        region: "us-east-1",
        severity: "sev3",
        summary: "Brief JWKS cache miss burst during key rotation",
        mttr_min: 11,
        status: "resolved",
        opened_at: "2026-04-10 19:50",
      },
      {
        id: 6,
        service: "edge-gateway",
        region: "us-east-1",
        severity: "sev3",
        summary: "TLS session ticket drift on two edge nodes",
        mttr_min: 14,
        status: "resolved",
        opened_at: "2026-04-09 08:25",
      },
    ],
  },
];

// ---------------------------------------------------------------------------
// Zero-Dependency Pure-TS Relational SQL Engine (Default Fallback Backend)
// ---------------------------------------------------------------------------

interface SqlToken {
  type: "word" | "string" | "number" | "op" | "punct" | "eof";
  value: string;
}

function tokenizeSql(input: string): SqlToken[] {
  const tokens: SqlToken[] = [];
  let i = 0;
  const len = input.length;

  while (i < len) {
    const ch = input[i];
    if (/\s/.test(ch)) {
      i++;
      continue;
    }
    if (ch === "-" && input[i + 1] === "-") {
      i += 2;
      while (i < len && input[i] !== "\n") i++;
      continue;
    }
    if (ch === "/" && input[i + 1] === "*") {
      i += 2;
      while (i < len && !(input[i] === "*" && input[i + 1] === "/")) i++;
      i += 2;
      continue;
    }
    if (ch === "'") {
      i++;
      let str = "";
      let closed = false;
      while (i < len) {
        if (input[i] === "'") {
          if (input[i + 1] === "'") {
            str += "'";
            i += 2;
          } else {
            i++;
            closed = true;
            break;
          }
        } else {
          str += input[i++];
        }
      }
      if (!closed) {
        throw new Error("Unterminated string literal in SQL query.");
      }
      tokens.push({ type: "string", value: str });
      continue;
    }
    if (ch === '"' || ch === "`") {
      const quote = ch;
      i++;
      let ident = "";
      let closed = false;
      while (i < len) {
        if (input[i] === quote) {
          i++;
          closed = true;
          break;
        }
        ident += input[i++];
      }
      if (!closed) {
        throw new Error("Unterminated quoted identifier in SQL query.");
      }
      tokens.push({ type: "word", value: ident });
      continue;
    }
    if (/[0-9]/.test(ch) || (ch === "." && i + 1 < len && /[0-9]/.test(input[i + 1]))) {
      let num = "";
      while (i < len && /[0-9.]/.test(input[i])) {
        num += input[i++];
      }
      tokens.push({ type: "number", value: num });
      continue;
    }
    if (/[a-zA-Z_]/.test(ch)) {
      let word = "";
      while (i < len && /[a-zA-Z0-9_]/.test(input[i])) {
        word += input[i++];
      }
      tokens.push({ type: "word", value: word });
      continue;
    }
    const two = input.slice(i, i + 2);
    if (two === "<=" || two === ">=" || two === "!=" || two === "<>") {
      tokens.push({ type: "op", value: two });
      i += 2;
      continue;
    }
    if (ch === "=" || ch === "<" || ch === ">") {
      tokens.push({ type: "op", value: ch });
      i++;
      continue;
    }
    if ("(),;*+-/.".includes(ch)) {
      tokens.push({ type: "punct", value: ch });
      i++;
      continue;
    }
    throw new Error(`Unexpected character "${ch}" in SQL query.`);
  }

  tokens.push({ type: "eof", value: "" });
  return tokens;
}

class TokenStream {
  private pos = 0;

  constructor(private readonly tokens: SqlToken[]) {}

  peek(offset = 0): SqlToken {
    return this.tokens[Math.min(this.pos + offset, this.tokens.length - 1)];
  }

  next(): SqlToken {
    const tok = this.peek();
    if (this.pos < this.tokens.length - 1) {
      this.pos++;
    }
    return tok;
  }

  isKeyword(kw: string, offset = 0): boolean {
    const tok = this.peek(offset);
    return tok.type === "word" && tok.value.toUpperCase() === kw;
  }

  matchKeyword(kw: string): boolean {
    if (this.isKeyword(kw)) {
      this.next();
      return true;
    }
    return false;
  }

  expectKeyword(kw: string): void {
    if (!this.matchKeyword(kw)) {
      throw new Error(
        `Expected SQL keyword ${kw}, found "${this.peek().value || "end of query"}".`
      );
    }
  }

  matchPunct(p: string): boolean {
    const tok = this.peek();
    if (tok.type === "punct" && tok.value === p) {
      this.next();
      return true;
    }
    return false;
  }

  expectPunct(p: string): void {
    if (!this.matchPunct(p)) {
      throw new Error(`Expected "${p}", found "${this.peek().value || "end of query"}".`);
    }
  }

  expectIdent(): string {
    const tok = this.next();
    if (tok.type !== "word") {
      throw new Error(`Expected identifier, found "${tok.value || "end of query"}".`);
    }
    return tok.value;
  }
}

type WherePredicate = (row: SqlRow) => boolean;

function compareSqlValues(a: SqlValue | undefined, b: SqlValue | undefined): number {
  const av = a ?? null;
  const bv = b ?? null;
  if (av === bv) return 0;
  if (av === null) return 1;
  if (bv === null) return -1;
  if (typeof av === "number" && typeof bv === "number") {
    return av - bv;
  }
  const an = typeof av === "number" ? av : Number(av);
  const bn = typeof bv === "number" ? bv : Number(bv);
  if (
    typeof av !== "boolean" &&
    typeof bv !== "boolean" &&
    av !== "" &&
    bv !== "" &&
    Number.isFinite(an) &&
    Number.isFinite(bn)
  ) {
    return an - bn;
  }
  return String(av).localeCompare(String(bv), undefined, { sensitivity: "base" });
}

function sqlLikeToRegex(pattern: string): RegExp {
  let out = "^";
  for (const ch of pattern) {
    if (ch === "%") out += ".*";
    else if (ch === "_") out += ".";
    else out += ch.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  }
  out += "$";
  return new RegExp(out, "i");
}

function parseLiteral(stream: TokenStream): SqlValue {
  if (stream.matchPunct("-")) {
    const numTok = stream.next();
    if (numTok.type !== "number") {
      throw new Error(`Expected number after "-", found "${numTok.value}".`);
    }
    return -Number(numTok.value);
  }
  const tok = stream.next();
  if (tok.type === "string") return tok.value;
  if (tok.type === "number") return Number(tok.value);
  if (tok.type === "word") {
    const upper = tok.value.toUpperCase();
    if (upper === "NULL") return null;
    if (upper === "TRUE") return true;
    if (upper === "FALSE") return false;
  }
  throw new Error(`Expected literal value, found "${tok.value || "end of query"}".`);
}

function parseOperand(stream: TokenStream): (row: SqlRow) => SqlValue {
  if (stream.peek().type === "string" || stream.peek().type === "number") {
    const lit = parseLiteral(stream);
    return () => lit;
  }
  if (stream.peek().type === "punct" && stream.peek().value === "-") {
    const lit = parseLiteral(stream);
    return () => lit;
  }
  if (stream.isKeyword("NULL") || stream.isKeyword("TRUE") || stream.isKeyword("FALSE")) {
    const lit = parseLiteral(stream);
    return () => lit;
  }
  let colName = stream.expectIdent();
  if (stream.matchPunct(".")) {
    colName = stream.expectIdent();
  }
  return (row: SqlRow) => {
    if (!(colName in row)) {
      throw new Error(`Unknown column "${colName}" in WHERE clause.`);
    }
    return row[colName];
  };
}

function parseWhereOr(stream: TokenStream): WherePredicate {
  let left = parseWhereAnd(stream);
  while (stream.matchKeyword("OR")) {
    const right = parseWhereAnd(stream);
    const prev = left;
    left = (row) => prev(row) || right(row);
  }
  return left;
}

function parseWhereAnd(stream: TokenStream): WherePredicate {
  let left = parseWhereNot(stream);
  while (stream.matchKeyword("AND")) {
    const right = parseWhereNot(stream);
    const prev = left;
    left = (row) => prev(row) && right(row);
  }
  return left;
}

function parseWhereNot(stream: TokenStream): WherePredicate {
  if (stream.matchKeyword("NOT")) {
    const inner = parseWhereNot(stream);
    return (row) => !inner(row);
  }
  if (stream.matchPunct("(")) {
    const inner = parseWhereOr(stream);
    stream.expectPunct(")");
    return inner;
  }
  const leftVal = parseOperand(stream);

  if (stream.matchKeyword("IS")) {
    const negated = stream.matchKeyword("NOT");
    stream.expectKeyword("NULL");
    return (row) => {
      const v = leftVal(row);
      return negated ? v !== null && v !== undefined : v === null || v === undefined;
    };
  }

  const notPrefix = stream.matchKeyword("NOT");
  if (stream.matchKeyword("LIKE")) {
    const pattern = String(parseLiteral(stream) ?? "");
    const re = sqlLikeToRegex(pattern);
    return (row) => {
      const v = leftVal(row);
      const matched = v !== null && v !== undefined && re.test(String(v));
      return notPrefix ? !matched : matched;
    };
  }

  if (stream.matchKeyword("IN")) {
    stream.expectPunct("(");
    const values: SqlValue[] = [];
    if (!stream.matchPunct(")")) {
      do {
        values.push(parseLiteral(stream));
      } while (stream.matchPunct(","));
      stream.expectPunct(")");
    }
    return (row) => {
      const v = leftVal(row);
      const matched = values.some((candidate) => compareSqlValues(v, candidate) === 0);
      return notPrefix ? !matched : matched;
    };
  }

  if (notPrefix) {
    throw new Error(`Unexpected NOT operator before "${stream.peek().value}".`);
  }

  const opTok = stream.next();
  if (opTok.type !== "op") {
    throw new Error(`Expected comparison operator, found "${opTok.value || "end of query"}".`);
  }
  const rightVal = parseOperand(stream);

  return (row) => {
    const a = leftVal(row);
    const b = rightVal(row);
    if (a === null || b === null) {
      return false;
    }
    const cmp = compareSqlValues(a, b);
    switch (opTok.value) {
      case "=":
        return cmp === 0;
      case "!=":
      case "<>":
        return cmp !== 0;
      case "<":
        return cmp < 0;
      case "<=":
        return cmp <= 0;
      case ">":
        return cmp > 0;
      case ">=":
        return cmp >= 0;
      default:
        throw new Error(`Unsupported operator "${opTok.value}".`);
    }
  };
}

interface SelectProjection {
  kind: "star" | "column" | "aggregate";
  column?: string;
  aggFn?: "COUNT" | "SUM" | "AVG" | "MIN" | "MAX";
  aggArg?: string;
  roundDigits?: number;
  alias?: string;
}

const AGG_FUNCTIONS = new Set(["COUNT", "SUM", "AVG", "MIN", "MAX"]);

function parseSelectProjection(stream: TokenStream): SelectProjection {
  if (stream.matchPunct("*")) {
    return { kind: "star" };
  }

  let roundDigits: number | undefined;
  let wrappedInRound = false;
  if (
    stream.isKeyword("ROUND") &&
    stream.peek(1).type === "punct" &&
    stream.peek(1).value === "("
  ) {
    stream.next();
    stream.expectPunct("(");
    wrappedInRound = true;
  }

  const name = stream.expectIdent();
  const upper = name.toUpperCase();

  let proj: SelectProjection;
  if (AGG_FUNCTIONS.has(upper) && stream.matchPunct("(")) {
    let aggArg = "*";
    if (!stream.matchPunct("*")) {
      aggArg = stream.expectIdent();
      if (stream.matchPunct(".")) {
        aggArg = stream.expectIdent();
      }
    }
    stream.expectPunct(")");
    proj = {
      kind: "aggregate",
      aggFn: upper as SelectProjection["aggFn"],
      aggArg,
    };
  } else {
    let colName = name;
    if (stream.matchPunct(".")) {
      if (stream.matchPunct("*")) {
        proj = { kind: "star" };
      } else {
        colName = stream.expectIdent();
        proj = { kind: "column", column: colName };
      }
    } else {
      proj = { kind: "column", column: colName };
    }
  }

  if (wrappedInRound) {
    if (stream.matchPunct(",")) {
      const digitsVal = parseLiteral(stream);
      roundDigits = typeof digitsVal === "number" ? Math.max(0, Math.min(6, digitsVal)) : 2;
    } else {
      roundDigits = 0;
    }
    stream.expectPunct(")");
    proj.roundDigits = roundDigits;
  }

  if (stream.matchKeyword("AS")) {
    proj.alias = stream.expectIdent();
  } else if (
    stream.peek().type === "word" &&
    !["FROM", "WHERE", "GROUP", "ORDER", "LIMIT", "OFFSET"].includes(
      stream.peek().value.toUpperCase()
    )
  ) {
    proj.alias = stream.expectIdent();
  }

  return proj;
}

function roundNumber(val: number, digits: number = 2): number {
  const factor = 10 ** digits;
  return Math.round(val * factor) / factor;
}

function coerceColumnValue(column: SqlTableColumnSchema, value: SqlValue): SqlValue {
  if (value === null || value === undefined) return null;
  const colType = column.type.toUpperCase();
  if (colType === "INTEGER" || colType === "INT") {
    const n = typeof value === "number" ? Math.round(value) : Number.parseInt(String(value), 10);
    if (!Number.isFinite(n)) {
      throw new Error(`Column "${column.name}" expects an INTEGER value.`);
    }
    return n;
  }
  if (colType === "REAL" || colType === "FLOAT" || colType === "NUMERIC") {
    const n = typeof value === "number" ? value : Number(value);
    if (!Number.isFinite(n)) {
      throw new Error(`Column "${column.name}" expects a numeric value.`);
    }
    return n;
  }
  if (colType === "BOOLEAN") {
    if (typeof value === "boolean") return value;
    const s = String(value).trim().toLowerCase();
    return s === "true" || s === "1" || s === "yes";
  }
  return String(value);
}

interface MemoryTable {
  name: string;
  editable: boolean;
  columns: SqlTableColumnSchema[];
  rows: SqlRow[];
  nextId: number;
}

function cloneSeedTables(): Map<string, MemoryTable> {
  const tables = new Map<string, MemoryTable>();
  for (const seed of SQLITE_STUDIO_SEED_TABLES) {
    const clonedRows = seed.rows.map((row) => ({ ...row }));
    const maxId = clonedRows.reduce((max, row) => {
      const id = typeof row.id === "number" ? row.id : 0;
      return id > max ? id : max;
    }, 0);
    tables.set(seed.name.toLowerCase(), {
      name: seed.name,
      editable: seed.editable,
      columns: seed.columns.map((c) => ({ ...c })),
      rows: clonedRows,
      nextId: maxId + 1,
    });
  }
  return tables;
}

export function createMemorySqliteBackend(
  backendLabel: string = "Pure-TS SQL Engine (In-Memory)"
): SqliteNotebookBackend {
  let tables = cloneSeedTables();

  function getTableOrThrow(rawName: string): MemoryTable {
    const table = tables.get(rawName.toLowerCase());
    if (!table) {
      const available = Array.from(tables.values())
        .map((t) => t.name)
        .join(", ");
      throw new Error(`No such table "${rawName}". Available tables: ${available}.`);
    }
    return table;
  }

  function resolveColumnName(table: MemoryTable, rawCol: string): SqlTableColumnSchema {
    const found = table.columns.find((c) => c.name.toLowerCase() === rawCol.toLowerCase());
    if (!found) {
      throw new Error(`Table "${table.name}" has no column named "${rawCol}".`);
    }
    return found;
  }

  function executeSelect(stream: TokenStream, startTime: number): SqlQueryResult {
    stream.matchKeyword("DISTINCT");
    const projections: SelectProjection[] = [];
    do {
      projections.push(parseSelectProjection(stream));
    } while (stream.matchPunct(","));

    stream.expectKeyword("FROM");
    const tableName = stream.expectIdent();
    const table = getTableOrThrow(tableName);

    // Optional table alias
    if (stream.matchKeyword("AS")) {
      stream.expectIdent();
    } else if (
      stream.peek().type === "word" &&
      !["WHERE", "GROUP", "ORDER", "LIMIT", "OFFSET"].includes(stream.peek().value.toUpperCase())
    ) {
      stream.expectIdent();
    }

    let wherePred: WherePredicate | undefined;
    if (stream.matchKeyword("WHERE")) {
      wherePred = parseWhereOr(stream);
    }

    const groupByCols: string[] = [];
    if (stream.matchKeyword("GROUP")) {
      stream.expectKeyword("BY");
      do {
        let col = stream.expectIdent();
        if (stream.matchPunct(".")) col = stream.expectIdent();
        groupByCols.push(resolveColumnName(table, col).name);
      } while (stream.matchPunct(","));
    }

    const orderBy: Array<{ col: string; dir: "ASC" | "DESC" }> = [];
    if (stream.matchKeyword("ORDER")) {
      stream.expectKeyword("BY");
      do {
        let col = stream.expectIdent();
        if (stream.matchPunct(".")) col = stream.expectIdent();
        let dir: "ASC" | "DESC" = "ASC";
        if (stream.matchKeyword("DESC")) {
          dir = "DESC";
        } else {
          stream.matchKeyword("ASC");
        }
        orderBy.push({ col, dir });
      } while (stream.matchPunct(","));
    }

    let limit: number | undefined;
    let offset = 0;
    if (stream.matchKeyword("LIMIT")) {
      const limVal = parseLiteral(stream);
      if (typeof limVal !== "number" || limVal < 0) {
        throw new Error("LIMIT expects a non-negative integer.");
      }
      limit = Math.floor(limVal);
      if (stream.matchKeyword("OFFSET")) {
        const offVal = parseLiteral(stream);
        if (typeof offVal !== "number" || offVal < 0) {
          throw new Error("OFFSET expects a non-negative integer.");
        }
        offset = Math.floor(offVal);
      }
    }

    while (stream.matchPunct(";")) {
      // ignore trailing semicolons
    }
    if (stream.peek().type !== "eof") {
      throw new Error(`Unexpected token "${stream.peek().value}" in SELECT statement.`);
    }

    const filtered = wherePred ? table.rows.filter(wherePred) : table.rows.slice();
    const hasAggregate = groupByCols.length > 0 || projections.some((p) => p.kind === "aggregate");

    let outputColumns: string[] = [];
    let outputRows: SqlRow[] = [];

    if (hasAggregate) {
      const groups = new Map<string, SqlRow[]>();
      if (groupByCols.length === 0) {
        groups.set("__all__", filtered);
      } else {
        for (const row of filtered) {
          const key = groupByCols.map((c) => String(row[c] ?? "NULL")).join("\u0000");
          const bucket = groups.get(key);
          if (bucket) {
            bucket.push(row);
          } else {
            groups.set(key, [row]);
          }
        }
      }

      outputColumns = projections.map((proj) => {
        if (proj.alias) return proj.alias;
        if (proj.kind === "aggregate") {
          return `${(proj.aggFn ?? "AGG").toLowerCase()}_${
            proj.aggArg === "*" ? "all" : proj.aggArg
          }`;
        }
        if (proj.kind === "column" && proj.column) {
          return resolveColumnName(table, proj.column).name;
        }
        return "*";
      });

      for (const groupRows of groups.values()) {
        const outRow: SqlRow = {};
        projections.forEach((proj, idx) => {
          const colKey = outputColumns[idx];
          if (proj.kind === "column" && proj.column) {
            const resolved = resolveColumnName(table, proj.column).name;
            outRow[colKey] = groupRows[0]?.[resolved] ?? null;
          } else if (proj.kind === "aggregate") {
            const fn = proj.aggFn!;
            const arg = proj.aggArg!;
            if (fn === "COUNT") {
              outRow[colKey] =
                arg === "*"
                  ? groupRows.length
                  : groupRows.filter((r) => {
                      const col = resolveColumnName(table, arg).name;
                      return r[col] !== null && r[col] !== undefined;
                    }).length;
            } else {
              const col = resolveColumnName(table, arg).name;
              const nums = groupRows.map((r) => Number(r[col])).filter((n) => Number.isFinite(n));
              if (nums.length === 0) {
                outRow[colKey] = null;
              } else if (fn === "SUM") {
                const sum = nums.reduce((acc, n) => acc + n, 0);
                outRow[colKey] = roundNumber(sum, proj.roundDigits ?? 2);
              } else if (fn === "AVG") {
                const avg = nums.reduce((acc, n) => acc + n, 0) / nums.length;
                outRow[colKey] = roundNumber(avg, proj.roundDigits ?? 2);
              } else if (fn === "MIN") {
                outRow[colKey] = Math.min(...nums);
              } else if (fn === "MAX") {
                outRow[colKey] = Math.max(...nums);
              }
            }
          }
        });
        outputRows.push(outRow);
      }
    } else {
      const expanded: Array<{ srcCol: string; outCol: string; roundDigits?: number }> = [];
      for (const proj of projections) {
        if (proj.kind === "star") {
          for (const col of table.columns) {
            expanded.push({ srcCol: col.name, outCol: col.name });
          }
        } else if (proj.kind === "column" && proj.column) {
          const resolved = resolveColumnName(table, proj.column).name;
          expanded.push({
            srcCol: resolved,
            outCol: proj.alias ?? resolved,
            roundDigits: proj.roundDigits,
          });
        }
      }
      outputColumns = expanded.map((e) => e.outCol);

      // Sort before projection if ordering by unprojected column, else sort projected rows
      const paired = filtered.map((raw) => {
        const projected: SqlRow = {};
        for (const item of expanded) {
          const rawVal = raw[item.srcCol] ?? null;
          projected[item.outCol] =
            item.roundDigits !== undefined && typeof rawVal === "number"
              ? roundNumber(rawVal, item.roundDigits)
              : rawVal;
        }
        return { raw, projected };
      });

      if (orderBy.length > 0) {
        paired.sort((a, b) => {
          for (const rule of orderBy) {
            const av = rule.col in a.projected ? a.projected[rule.col] : a.raw[rule.col];
            const bv = rule.col in b.projected ? b.projected[rule.col] : b.raw[rule.col];
            const cmp = compareSqlValues(av, bv);
            if (cmp !== 0) {
              return rule.dir === "DESC" ? -cmp : cmp;
            }
          }
          return 0;
        });
      }

      outputRows = paired.map((p) => p.projected);
    }

    if (hasAggregate && orderBy.length > 0) {
      outputRows.sort((a, b) => {
        for (const rule of orderBy) {
          const cmp = compareSqlValues(a[rule.col], b[rule.col]);
          if (cmp !== 0) {
            return rule.dir === "DESC" ? -cmp : cmp;
          }
        }
        return 0;
      });
    }

    if (offset > 0 || limit !== undefined) {
      outputRows = outputRows.slice(offset, limit !== undefined ? offset + limit : undefined);
    }

    return {
      columns: outputColumns,
      rows: outputRows,
      rowCount: outputRows.length,
      durationMs: roundNumber(performance.now() - startTime, 2),
      sourceTable: hasAggregate ? undefined : table.name,
    };
  }

  function executeInsert(stream: TokenStream, startTime: number): SqlQueryResult {
    stream.expectKeyword("INTO");
    const tableName = stream.expectIdent();
    const table = getTableOrThrow(tableName);

    let targetCols: SqlTableColumnSchema[];
    if (stream.matchPunct("(")) {
      targetCols = [];
      do {
        targetCols.push(resolveColumnName(table, stream.expectIdent()));
      } while (stream.matchPunct(","));
      stream.expectPunct(")");
    } else {
      targetCols = table.columns;
    }

    stream.expectKeyword("VALUES");
    let inserted = 0;
    do {
      stream.expectPunct("(");
      const values: SqlValue[] = [];
      if (!stream.matchPunct(")")) {
        do {
          values.push(parseLiteral(stream));
        } while (stream.matchPunct(","));
        stream.expectPunct(")");
      }
      if (values.length !== targetCols.length) {
        throw new Error(
          `INSERT expected ${targetCols.length} value(s) for "${table.name}", received ${values.length}.`
        );
      }
      const newRow: SqlRow = {};
      for (const col of table.columns) {
        newRow[col.name] = col.primaryKey ? table.nextId : null;
      }
      targetCols.forEach((col, idx) => {
        newRow[col.name] = coerceColumnValue(col, values[idx]);
      });
      if (typeof newRow.id === "number" && newRow.id >= table.nextId) {
        table.nextId = newRow.id + 1;
      } else if (newRow.id === null || newRow.id === undefined) {
        newRow.id = table.nextId++;
      } else {
        table.nextId++;
      }
      table.rows.push(newRow);
      inserted++;
    } while (stream.matchPunct(","));

    return {
      columns: ["operation", "table", "rows_affected"],
      rows: [{ operation: "INSERT", table: table.name, rows_affected: inserted }],
      rowCount: 1,
      changes: inserted,
      durationMs: roundNumber(performance.now() - startTime, 2),
      message: `Inserted ${inserted} row${inserted === 1 ? "" : "s"} into ${table.name}.`,
    };
  }

  function executeUpdate(stream: TokenStream, startTime: number): SqlQueryResult {
    const tableName = stream.expectIdent();
    const table = getTableOrThrow(tableName);
    stream.expectKeyword("SET");

    const assignments: Array<{ col: SqlTableColumnSchema; value: SqlValue }> = [];
    do {
      const col = resolveColumnName(table, stream.expectIdent());
      const eq = stream.next();
      if (eq.type !== "op" || eq.value !== "=") {
        throw new Error(`Expected "=" in UPDATE SET clause for "${col.name}".`);
      }
      const val = parseLiteral(stream);
      assignments.push({ col, value: coerceColumnValue(col, val) });
    } while (stream.matchPunct(","));

    let wherePred: WherePredicate = () => true;
    if (stream.matchKeyword("WHERE")) {
      wherePred = parseWhereOr(stream);
    }

    let updated = 0;
    for (const row of table.rows) {
      if (wherePred(row)) {
        for (const item of assignments) {
          row[item.col.name] = item.value;
        }
        updated++;
      }
    }

    return {
      columns: ["operation", "table", "rows_affected"],
      rows: [{ operation: "UPDATE", table: table.name, rows_affected: updated }],
      rowCount: 1,
      changes: updated,
      durationMs: roundNumber(performance.now() - startTime, 2),
      message: `Updated ${updated} row${updated === 1 ? "" : "s"} in ${table.name}.`,
    };
  }

  function executeDelete(stream: TokenStream, startTime: number): SqlQueryResult {
    stream.expectKeyword("FROM");
    const tableName = stream.expectIdent();
    const table = getTableOrThrow(tableName);

    let wherePred: WherePredicate = () => true;
    if (stream.matchKeyword("WHERE")) {
      wherePred = parseWhereOr(stream);
    }

    const before = table.rows.length;
    table.rows = table.rows.filter((row) => !wherePred(row));
    const deleted = before - table.rows.length;

    return {
      columns: ["operation", "table", "rows_affected"],
      rows: [{ operation: "DELETE", table: table.name, rows_affected: deleted }],
      rowCount: 1,
      changes: deleted,
      durationMs: roundNumber(performance.now() - startTime, 2),
      message: `Deleted ${deleted} row${deleted === 1 ? "" : "s"} from ${table.name}.`,
    };
  }

  function executeCreateTable(stream: TokenStream, startTime: number): SqlQueryResult {
    stream.expectKeyword("TABLE");
    let ifNotExists = false;
    if (stream.matchKeyword("IF")) {
      stream.expectKeyword("NOT");
      stream.expectKeyword("EXISTS");
      ifNotExists = true;
    }
    const tableName = stream.expectIdent();
    const key = tableName.toLowerCase();
    stream.expectPunct("(");
    const cols: SqlTableColumnSchema[] = [];
    while (!stream.matchPunct(")")) {
      const colName = stream.expectIdent();
      const colType = stream.peek().type === "word" ? stream.next().value.toUpperCase() : "TEXT";
      let primaryKey = false;
      let notNull = false;
      while (stream.peek().type === "word") {
        if (stream.matchKeyword("PRIMARY")) {
          stream.expectKeyword("KEY");
          primaryKey = true;
        } else if (stream.matchKeyword("NOT")) {
          stream.expectKeyword("NULL");
          notNull = true;
        } else if (stream.matchKeyword("AUTOINCREMENT")) {
          primaryKey = true;
        } else {
          stream.next();
        }
      }
      cols.push({ name: colName, type: colType, primaryKey, notNull });
      stream.matchPunct(",");
    }

    if (tables.has(key)) {
      if (!ifNotExists) {
        throw new Error(`Table "${tableName}" already exists.`);
      }
    } else {
      tables.set(key, {
        name: tableName,
        editable: false,
        columns: cols,
        rows: [],
        nextId: 1,
      });
    }

    return {
      columns: ["operation", "table", "columns"],
      rows: [{ operation: "CREATE TABLE", table: tableName, columns: cols.length }],
      rowCount: 1,
      changes: 0,
      durationMs: roundNumber(performance.now() - startTime, 2),
      message: `Table "${tableName}" is ready (${cols.length} columns).`,
    };
  }

  return {
    getBackendLabel() {
      return backendLabel;
    },

    listTables() {
      return Array.from(tables.values()).map((table) => ({
        name: table.name,
        columns: table.columns.map((c) => ({ ...c })),
        rowCount: table.rows.length,
        editable: table.editable,
      }));
    },

    execute(rawSql: string): SqlQueryResult {
      const startTime = performance.now();
      const trimmed = rawSql.trim();
      if (!trimmed) {
        throw new Error("Enter a SQL statement to execute.");
      }
      const tokens = tokenizeSql(trimmed);
      const stream = new TokenStream(tokens);

      if (stream.matchKeyword("SELECT")) return executeSelect(stream, startTime);
      if (stream.matchKeyword("INSERT")) return executeInsert(stream, startTime);
      if (stream.matchKeyword("UPDATE")) return executeUpdate(stream, startTime);
      if (stream.matchKeyword("DELETE")) return executeDelete(stream, startTime);
      if (stream.matchKeyword("CREATE")) return executeCreateTable(stream, startTime);

      throw new Error(
        `Unsupported SQL statement starting with "${
          stream.peek().value || trimmed
        }". Supported: SELECT, INSERT, UPDATE, DELETE, CREATE TABLE.`
      );
    },

    updateRow(tableName: string, id: number | string, patch: Record<string, SqlValue>) {
      const table = getTableOrThrow(tableName);
      const row = table.rows.find((r) => String(r.id) === String(id));
      if (!row) {
        throw new Error(`Row id=${id} not found in "${table.name}".`);
      }
      for (const [colName, val] of Object.entries(patch)) {
        const col = resolveColumnName(table, colName);
        if (!col.primaryKey) {
          row[col.name] = coerceColumnValue(col, val);
        }
      }
    },

    insertRows(tableName: string, rowsToInsert: SqlRow[]): number {
      const table = getTableOrThrow(tableName);
      let count = 0;
      for (const inputRow of rowsToInsert) {
        const record: SqlRow = {};
        for (const col of table.columns) {
          if (col.primaryKey && (inputRow[col.name] === undefined || inputRow[col.name] === "")) {
            record[col.name] = table.nextId++;
          } else {
            const rawVal = inputRow[col.name] ?? null;
            record[col.name] = coerceColumnValue(col, rawVal);
            if (
              col.primaryKey &&
              typeof record[col.name] === "number" &&
              (record[col.name] as number) >= table.nextId
            ) {
              table.nextId = (record[col.name] as number) + 1;
            }
          }
        }
        table.rows.push(record);
        count++;
      }
      return count;
    },

    reset() {
      tables = cloneSeedTables();
    },
  };
}

// ---------------------------------------------------------------------------
// SQL Literal Formatting (Fallback for custom SqliteNotebookBackend adapters)
// ---------------------------------------------------------------------------

function toSqlLiteral(value: SqlValue): string {
  if (value === null || value === undefined) return "NULL";
  if (typeof value === "number") return Number.isFinite(value) ? String(value) : "NULL";
  if (typeof value === "boolean") return value ? "1" : "0";
  return `'${String(value).replace(/'/g, "''")}'`;
}

function escapeSqlIdentifier(ident: string): string {
  if (!/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(ident)) {
    throw new Error(`Invalid SQL identifier "${ident}".`);
  }
  return ident;
}

// ---------------------------------------------------------------------------
// CSV Parsing & Validation for <LiveFileInput>
// ---------------------------------------------------------------------------

function parseCsvMatrix(csvText: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let inQuotes = false;

  const clean = csvText.replace(/^\uFEFF/, "");
  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    if (inQuotes) {
      if (ch === '"') {
        if (clean[i + 1] === '"') {
          cell += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      row.push(cell.trim());
      cell = "";
    } else if (ch === "\r" || ch === "\n") {
      if (ch === "\r" && clean[i + 1] === "\n") i++;
      row.push(cell.trim());
      if (row.some((c) => c.length > 0)) {
        rows.push(row);
      }
      row = [];
      cell = "";
    } else {
      cell += ch;
    }
  }
  row.push(cell.trim());
  if (row.some((c) => c.length > 0)) {
    rows.push(row);
  }
  return rows;
}

interface CsvValidationResult {
  validRows: SqlRow[];
  errors: string[];
}

function parseAndValidateCsvForTable(csvText: string, schema: SqlTableSchema): CsvValidationResult {
  const matrix = parseCsvMatrix(csvText);
  if (matrix.length < 2) {
    return {
      validRows: [],
      errors: ["CSV must contain a header row and at least one data row."],
    };
  }

  const headers = matrix[0].map((h) => h.trim().toLowerCase());
  const columnMap = new Map(schema.columns.map((c) => [c.name.toLowerCase(), c]));
  const errors: string[] = [];

  const unknownHeaders = headers.filter((h) => !columnMap.has(h));
  if (unknownHeaders.length > 0) {
    errors.push(
      `Unknown column(s) for "${schema.name}": ${unknownHeaders.join(
        ", "
      )}. Expected: ${schema.columns
        .filter((c) => !c.primaryKey)
        .map((c) => c.name)
        .join(", ")}.`
    );
    return { validRows: [], errors };
  }

  const requiredCols = schema.columns.filter((c) => c.notNull && !c.primaryKey);
  const missingCols = requiredCols
    .map((c) => c.name)
    .filter((name) => !headers.includes(name.toLowerCase()));
  if (missingCols.length > 0) {
    errors.push(`Missing required CSV header(s) for "${schema.name}": ${missingCols.join(", ")}.`);
    return { validRows: [], errors };
  }

  const validRows: SqlRow[] = [];
  for (let r = 1; r < matrix.length; r++) {
    const rawCells = matrix[r];
    if (rawCells.length !== headers.length) {
      errors.push(`Row ${r + 1}: expected ${headers.length} columns, found ${rawCells.length}.`);
      continue;
    }
    const parsed: SqlRow = {};
    let rowOk = true;
    for (let c = 0; c < headers.length; c++) {
      const col = columnMap.get(headers[c])!;
      const rawVal = rawCells[c];
      if (!rawVal && col.notNull && !col.primaryKey) {
        errors.push(`Row ${r + 1}: "${col.name}" cannot be blank.`);
        rowOk = false;
        break;
      }
      if (!rawVal && col.primaryKey) {
        continue;
      }
      try {
        parsed[col.name] = coerceColumnValue(col, rawVal);
      } catch (err) {
        errors.push(`Row ${r + 1}: ${(err as Error).message}`);
        rowOk = false;
        break;
      }
    }
    if (rowOk) {
      validRows.push(parsed);
    }
  }

  return { validRows, errors: errors.slice(0, 6) };
}

// ---------------------------------------------------------------------------
// Zod Forms: SQL Editor + Per-Table Inline Row Editors
// ---------------------------------------------------------------------------

const sqlEditorSchema = z.object({
  sql: z.string().trim().min(1, "Enter a SQL query before running."),
});

type SqlEditorFields = z.infer<typeof sqlEditorSchema>;
const sqlEditorForm = createFormFactory(sqlEditorSchema, { as: "query" });

const numericString = (label: string, min: number, max?: number) =>
  z
    .string()
    .trim()
    .min(1, `${label} is required`)
    .refine(
      (v) => {
        const n = Number(v);
        return Number.isFinite(n) && n >= min && (max === undefined || n <= max);
      },
      max !== undefined
        ? `${label} must be between ${min} and ${max}`
        : `${label} must be >= ${min}`
    );

const serviceEditSchema = z.object({
  name: z.string().trim().min(2, "Service name must be at least 2 characters"),
  region: z.string().trim().min(2, "Region is required"),
  requests_per_sec: numericString("Throughput (req/s)", 0),
  p95_ms: numericString("p95 latency (ms)", 0),
  error_rate_pct: numericString("Error rate (%)", 0, 100),
  status: z.enum(["healthy", "degraded", "incident"]),
});
type ServiceEditFields = z.infer<typeof serviceEditSchema>;
const serviceEditForm = createFormFactory(serviceEditSchema, { as: "row" });

const deploymentEditSchema = z.object({
  service: z.string().trim().min(2, "Service is required"),
  version: z.string().trim().min(2, "Version tag is required"),
  region: z.string().trim().min(2, "Region is required"),
  author: z.string().trim().min(2, "Author is required"),
  duration_sec: numericString("Duration (sec)", 1),
  status: z.enum(["succeeded", "rolling_back", "failed"]),
  deployed_at: z.string().trim().min(4, "Timestamp is required"),
});
type DeploymentEditFields = z.infer<typeof deploymentEditSchema>;
const deploymentEditForm = createFormFactory(deploymentEditSchema, { as: "row" });

const incidentEditSchema = z.object({
  service: z.string().trim().min(2, "Service is required"),
  region: z.string().trim().min(2, "Region is required"),
  severity: z.enum(["sev1", "sev2", "sev3"]),
  summary: z.string().trim().min(4, "Summary must be at least 4 characters"),
  mttr_min: numericString("MTTR (min)", 0),
  status: z.enum(["open", "mitigated", "resolved"]),
  opened_at: z.string().trim().min(4, "Timestamp is required"),
});
type IncidentEditFields = z.infer<typeof incidentEditSchema>;
const incidentEditForm = createFormFactory(incidentEditSchema, { as: "row" });

type EditableTableName = "services" | "deployments" | "incidents";

function isEditableTableName(name: string | undefined): name is EditableTableName {
  return name === "services" || name === "deployments" || name === "incidents";
}

// ---------------------------------------------------------------------------
// Stored Query Result with Stable Row Keys (for `km` Keyed-Move Diffing)
// ---------------------------------------------------------------------------

export interface KeyedSqlRow {
  key: string;
  data: SqlRow;
}

interface ChartConfig {
  labelCol: string;
  numericCols: string[];
  activeMetric: string;
  points: Array<{ label: string; value: number }>;
  maxVal: number;
  minVal: number;
  avgVal: number;
}

function buildChartConfig(
  columns: string[],
  rows: KeyedSqlRow[],
  preferredMetric?: string
): ChartConfig | null {
  if (rows.length === 0 || columns.length < 2) return null;

  const numericCols = columns.filter((col) => {
    if (col.toLowerCase() === "id") return false;
    return rows.some(
      (r) => typeof r.data[col] === "number" && Number.isFinite(r.data[col] as number)
    );
  });
  if (numericCols.length === 0) return null;

  const labelCol =
    columns.find((col) => {
      if (col.toLowerCase() === "id") return false;
      return !numericCols.includes(col);
    }) ?? columns[0];

  const activeMetric =
    preferredMetric && numericCols.includes(preferredMetric) ? preferredMetric : numericCols[0];

  const points = rows.slice(0, 12).map((row, idx) => {
    const rawLabel = row.data[labelCol];
    const label = rawLabel !== null && rawLabel !== undefined ? String(rawLabel) : `Row ${idx + 1}`;
    const rawNum = row.data[activeMetric];
    const value = typeof rawNum === "number" && Number.isFinite(rawNum) ? rawNum : 0;
    return { label, value };
  });

  if (points.length === 0) return null;
  const vals = points.map((p) => p.value);
  const maxVal = Math.max(...vals, 0.01);
  const minVal = Math.min(...vals);
  const avgVal = roundNumber(vals.reduce((a, b) => a + b, 0) / vals.length, 2);

  return { labelCol, numericCols, activeMetric, points, maxVal, minVal, avgVal };
}

function formatCellValue(value: SqlValue | undefined): string {
  if (value === null || value === undefined) return "NULL";
  if (typeof value === "number") {
    return Number.isInteger(value) ? value.toLocaleString("en-US") : String(roundNumber(value, 2));
  }
  return String(value);
}

function statusBadgeClass(value: SqlValue | undefined): string | null {
  const v = String(value ?? "").toLowerCase();
  if (v === "healthy" || v === "succeeded" || v === "resolved") {
    return "inline-flex items-center rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-semibold text-emerald-700 ring-1 ring-inset ring-emerald-200";
  }
  if (v === "degraded" || v === "rolling_back" || v === "mitigated" || v === "sev2") {
    return "inline-flex items-center rounded-full bg-amber-50 px-2 py-0.5 text-xs font-semibold text-amber-800 ring-1 ring-inset ring-amber-200";
  }
  if (v === "incident" || v === "failed" || v === "open" || v === "sev1") {
    return "inline-flex items-center rounded-full bg-rose-50 px-2 py-0.5 text-xs font-semibold text-rose-700 ring-1 ring-inset ring-rose-200";
  }
  if (v === "sev3") {
    return "inline-flex items-center rounded-full bg-teal-50 px-2 py-0.5 text-xs font-semibold text-brand-dark ring-1 ring-inset ring-brand/25";
  }
  return null;
}

// ---------------------------------------------------------------------------
// LiveView Context & Events
// ---------------------------------------------------------------------------

export interface SqliteStudioContext {
  backendLabel: string;
  tables: SqlTableSchema[];
  showSchema: boolean;
  showCsvPanel: boolean;
  activeTable: string;
  queryForm: LiveForm<SqlEditorFields>;
  activePresetId: string | null;
  columns: string[];
  rows: KeyedSqlRow[];
  sourceTable?: string;
  durationMs: number;
  sortColumn: string | null;
  sortDir: "asc" | "desc";
  chartMetric?: string;
  sqlError: string | null;
  notice: string | null;
  csvErrors: string[];
  csvNotice: string | null;
  editingTable: EditableTableName | null;
  editingRowId: number | string | null;
  serviceForm?: LiveForm<ServiceEditFields>;
  deploymentForm?: LiveForm<DeploymentEditFields>;
  incidentForm?: LiveForm<IncidentEditFields>;
}

export type SqliteStudioEvents =
  | { type: "validate-sql"; query?: Record<string, unknown> }
  | { type: "run-sql"; query?: Record<string, unknown> }
  | { type: "run-preset"; id: string }
  | { type: "inspect-table"; table: string }
  | { type: "toggle-schema" }
  | { type: "toggle-csv" }
  | { type: "select-csv-table"; table: string }
  | { type: "validate-csv" }
  | { type: "cancel-csv"; ref: string }
  | { type: "import-csv" }
  | { type: "sort-column"; col: string }
  | { type: "select-chart-metric"; metric: string }
  | { type: "open-edit-row"; id: string }
  | { type: "cancel-edit-row" }
  | { type: "validate-edit-row"; row?: Record<string, unknown> }
  | { type: "save-edit-row"; row?: Record<string, unknown> }
  | { type: "reset-db" };

function buildKeyedRows(rows: SqlRow[], sourceTable?: string): KeyedSqlRow[] {
  const seen = new Map<string, number>();
  return rows.map((row, idx) => {
    const baseKey =
      row.id !== undefined && row.id !== null
        ? `${sourceTable ?? "r"}-${String(row.id)}`
        : `${sourceTable ?? "r"}-${
            Object.values(row)
              .slice(0, 3)
              .map((v) => String(v ?? ""))
              .join("|") || idx
          }`;
    const dupCount = seen.get(baseKey) ?? 0;
    seen.set(baseKey, dupCount + 1);
    return {
      key: dupCount === 0 ? baseKey : `${baseKey}#${dupCount}`,
      data: row,
    };
  });
}

function sortKeyedRows(
  rows: KeyedSqlRow[],
  col: string | null,
  dir: "asc" | "desc"
): KeyedSqlRow[] {
  if (!col) return rows;
  return rows.slice().sort((a, b) => {
    const cmp = compareSqlValues(a.data[col], b.data[col]);
    return dir === "desc" ? -cmp : cmp;
  });
}

function pickEditFormForTable(
  table: EditableTableName,
  row: SqlRow
): Pick<SqliteStudioContext, "serviceForm" | "deploymentForm" | "incidentForm"> {
  if (table === "services") {
    return {
      serviceForm: serviceEditForm.empty({
        name: String(row.name ?? ""),
        region: String(row.region ?? ""),
        requests_per_sec: String(row.requests_per_sec ?? 0),
        p95_ms: String(row.p95_ms ?? 0),
        error_rate_pct: String(row.error_rate_pct ?? 0),
        status: (row.status as ServiceEditFields["status"]) || "healthy",
      }),
      deploymentForm: undefined,
      incidentForm: undefined,
    };
  }
  if (table === "deployments") {
    return {
      serviceForm: undefined,
      deploymentForm: deploymentEditForm.empty({
        service: String(row.service ?? ""),
        version: String(row.version ?? ""),
        region: String(row.region ?? ""),
        author: String(row.author ?? ""),
        duration_sec: String(row.duration_sec ?? 1),
        status: (row.status as DeploymentEditFields["status"]) || "succeeded",
        deployed_at: String(row.deployed_at ?? ""),
      }),
      incidentForm: undefined,
    };
  }
  return {
    serviceForm: undefined,
    deploymentForm: undefined,
    incidentForm: incidentEditForm.empty({
      service: String(row.service ?? ""),
      region: String(row.region ?? ""),
      severity: (row.severity as IncidentEditFields["severity"]) || "sev3",
      summary: String(row.summary ?? ""),
      mttr_min: String(row.mttr_min ?? 0),
      status: (row.status as IncidentEditFields["status"]) || "open",
      opened_at: String(row.opened_at ?? ""),
    }),
  };
}

// ---------------------------------------------------------------------------
// Zero-JS Server-Rendered SVG Bar + Sparkline Component
// ---------------------------------------------------------------------------

function SqlSvgChart({ chart }: { chart: ChartConfig }) {
  const width = 620;
  const labelWidth = 132;
  const rightPad = 62;
  const barAreaWidth = width - labelWidth - rightPad;
  const rowHeight = 26;
  const topPad = 12;
  const bottomPad = 14;
  const height = topPad + chart.points.length * rowHeight + bottomPad;

  // Build mini sparkline coordinates
  const sparkW = 128;
  const sparkH = 28;
  const sparkPoints = chart.points
    .map((pt, idx) => {
      const x =
        chart.points.length === 1
          ? sparkW / 2
          : 4 + (idx / (chart.points.length - 1)) * (sparkW - 8);
      const ratio = chart.maxVal > 0 ? pt.value / chart.maxVal : 0;
      const y = sparkH - 4 - ratio * (sparkH - 8);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");
  const lastSparkCoord = sparkPoints.split(" ").pop()?.split(",") ?? ["64", "14"];

  return (
    <section id="sql-svg-chart" class="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
      <div class="mb-3 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 class="m-0 text-sm font-semibold text-slate-900">
            Zero-JS SVG Visualization{" "}
            <span class="font-mono text-xs font-medium text-brand-dark">
              ({chart.activeMetric} by {chart.labelCol})
            </span>
          </h3>
          <p class="m-0 text-xs text-slate-500">
            Rendered server-side as pure SVG with zero client chart libraries.
          </p>
        </div>
        <div class="flex flex-wrap items-center gap-3">
          <div class="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1">
            <svg
              width={sparkW}
              height={sparkH}
              viewBox={`0 0 ${sparkW} ${sparkH}`}
              role="img"
              aria-label={`Sparkline for ${chart.activeMetric}`}>
              <polyline
                fill="none"
                stroke="#0cafba"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                points={sparkPoints}
              />
              <circle cx={lastSparkCoord[0]} cy={lastSparkCoord[1]} r="3" fill="#09909a" />
            </svg>
            <div class="flex gap-2 font-mono text-[11px] text-slate-600">
              <span>min {formatCellValue(chart.minVal)}</span>
              <span class="text-brand-dark font-semibold">avg {formatCellValue(chart.avgVal)}</span>
              <span>max {formatCellValue(chart.maxVal)}</span>
            </div>
          </div>
          {chart.numericCols.length > 1 ? (
            <div class="flex flex-wrap items-center gap-1">
              {chart.numericCols.map((metric) => (
                <button
                  key={metric}
                  type="button"
                  phx-click="select-chart-metric"
                  phx-value-metric={metric}
                  class={
                    metric === chart.activeMetric
                      ? "rounded-full border-brand bg-teal-50 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-brand-dark"
                      : "rounded-full border-slate-200 bg-white px-2.5 py-0.5 font-mono text-[11px] text-slate-600 hover:border-brand/50"
                  }>
                  {metric}
                </button>
              ))}
            </div>
          ) : null}
        </div>
      </div>

      <div class="overflow-x-auto">
        <svg
          width="100%"
          viewBox={`0 0 ${width} ${height}`}
          role="img"
          aria-label={`Bar chart of ${chart.activeMetric} by ${chart.labelCol}`}
          class="block max-h-72 w-full">
          {[0.25, 0.5, 0.75, 1].map((tick) => {
            const x = labelWidth + tick * barAreaWidth;
            return (
              <line
                x1={x}
                y1={topPad - 4}
                x2={x}
                y2={height - bottomPad}
                stroke="#e2e8f0"
                strokeWidth="1"
              />
            );
          })}
          {chart.points.map((pt, idx) => {
            const y = topPad + idx * rowHeight;
            const barWidth = Math.max(4, (pt.value / chart.maxVal) * barAreaWidth);
            const displayLabel = pt.label.length > 18 ? `${pt.label.slice(0, 17)}…` : pt.label;
            const barFill = idx === 0 ? "#09909a" : "#0cafba";
            return (
              <g key={`${pt.label}-${idx}`}>
                <text
                  x={labelWidth - 8}
                  y={y + 15}
                  class="fill-slate-700 font-mono text-[11px]"
                  style="text-anchor: end;">
                  {displayLabel}
                </text>
                <rect
                  x={labelWidth}
                  y={y + 3}
                  width={barAreaWidth}
                  height={16}
                  rx={4}
                  fill="#f1f5f9"
                />
                <rect
                  x={labelWidth}
                  y={y + 3}
                  width={barWidth}
                  height={16}
                  rx={4}
                  fill={barFill}
                  opacity={idx === 0 ? "1" : "0.88"}
                />
                <text
                  x={labelWidth + barWidth + 6}
                  y={y + 15}
                  class="fill-slate-800 font-mono text-[11px] font-semibold">
                  {formatCellValue(pt.value)}
                </text>
              </g>
            );
          })}
        </svg>
      </div>
    </section>
  );
}

// ---------------------------------------------------------------------------
// LiveView Factory & Default Export
// ---------------------------------------------------------------------------

export function createSqliteStudioLiveView(
  backend: SqliteNotebookBackend = createMemorySqliteBackend()
) {
  const defaultPreset = SQL_PRESET_QUERIES[0];

  async function runQueryAndAssign(
    sql: string,
    presetId: string | null,
    socket: {
      context: SqliteStudioContext;
      assign: (patch: Partial<SqliteStudioContext>) => void;
    },
    extraNotice?: string | null
  ) {
    try {
      const result = await backend.execute(sql);
      const tables = await backend.listTables();
      const keyed = buildKeyedRows(result.rows, result.sourceTable);
      socket.assign({
        tables,
        queryForm: sqlEditorForm.empty({ sql }),
        activePresetId: presetId,
        columns: result.columns,
        rows: keyed,
        sourceTable: result.sourceTable,
        activeTable: result.sourceTable ?? socket.context.activeTable,
        durationMs: result.durationMs,
        sortColumn: null,
        sortDir: "asc",
        chartMetric: undefined,
        sqlError: null,
        notice: extraNotice ?? result.message ?? null,
        editingTable: null,
        editingRowId: null,
        serviceForm: undefined,
        deploymentForm: undefined,
        incidentForm: undefined,
      });
    } catch (err) {
      socket.assign({
        queryForm: sqlEditorForm.empty({ sql }),
        activePresetId: presetId,
        sqlError: err instanceof Error ? err.message : String(err),
        notice: null,
      });
    }
  }

  return createLiveView<SqliteStudioContext, SqliteStudioEvents>({
    async mount(socket) {
      socket.pageTitle("Live SQLite Query Notebook");
      const [backendLabel, tables] = await Promise.all([
        backend.getBackendLabel(),
        backend.listTables(),
      ]);

      let initialColumns: string[] = [];
      let initialRows: KeyedSqlRow[] = [];
      let initialDuration = 0;
      let initialSource: string | undefined;
      let initialError: string | null = null;

      try {
        const res = await backend.execute(defaultPreset.sql);
        initialColumns = res.columns;
        initialRows = buildKeyedRows(res.rows, res.sourceTable);
        initialDuration = res.durationMs;
        initialSource = res.sourceTable;
      } catch (err) {
        initialError = err instanceof Error ? err.message : String(err);
      }

      socket.assign({
        backendLabel,
        tables,
        showSchema: true,
        showCsvPanel: false,
        activeTable: "services",
        queryForm: sqlEditorForm.empty({ sql: defaultPreset.sql }),
        activePresetId: defaultPreset.id,
        columns: initialColumns,
        rows: initialRows,
        sourceTable: initialSource,
        durationMs: initialDuration,
        sortColumn: null,
        sortDir: "asc",
        chartMetric: undefined,
        sqlError: initialError,
        notice: null,
        csvErrors: [],
        csvNotice: null,
        editingTable: null,
        editingRowId: null,
      });

      await socket.allowUpload("csv_import", {
        accept: [".csv"],
        max_entries: 1,
        max_file_size: 1024 * 1024,
        auto_upload: true,
      });
    },

    async handleEvent(event, socket) {
      if (event.type === "validate-sql") {
        socket.assign({ queryForm: sqlEditorForm.validate(event) });
        return;
      }

      if (event.type === "run-sql") {
        const form = sqlEditorForm.submit(event);
        if (!form.result) {
          socket.assign({ queryForm: form, sqlError: form.errors.sql ?? "Invalid SQL input." });
          return;
        }
        await runQueryAndAssign(form.result.sql, null, socket);
        return;
      }

      if (event.type === "run-preset") {
        const preset = SQL_PRESET_QUERIES.find((p) => p.id === event.id);
        if (preset) {
          await runQueryAndAssign(preset.sql, preset.id, socket);
        }
        return;
      }

      if (event.type === "inspect-table") {
        const safeTable = escapeSqlIdentifier(event.table);
        const sql = `SELECT * FROM ${safeTable} ORDER BY id ASC LIMIT 50`;
        socket.assign({ activeTable: safeTable });
        await runQueryAndAssign(sql, null, socket);
        return;
      }

      if (event.type === "toggle-schema") {
        socket.assign({ showSchema: !socket.context.showSchema });
        return;
      }

      if (event.type === "toggle-csv") {
        socket.assign({
          showCsvPanel: !socket.context.showCsvPanel,
          csvErrors: [],
          csvNotice: null,
        });
        return;
      }

      if (event.type === "select-csv-table") {
        socket.assign({ activeTable: event.table, csvErrors: [], csvNotice: null });
        return;
      }

      if (event.type === "validate-csv") {
        return;
      }

      if (event.type === "cancel-csv") {
        await socket.cancelUpload("csv_import", event.ref);
        return;
      }

      if (event.type === "import-csv") {
        const tables = await backend.listTables();
        const targetSchema = tables.find((t) => t.name === socket.context.activeTable) ?? tables[0];
        if (!targetSchema) {
          socket.assign({ csvErrors: ["No target table selected for CSV import."] });
          return;
        }

        const decoder = new TextDecoder("utf-8");
        const batchErrors: string[] = [];
        let importedCount = 0;

        await socket.consumeUploadedEntries("csv_import", async (meta) => {
          const bytes = await meta.readBytes();
          const text = decoder.decode(bytes);
          const validated = parseAndValidateCsvForTable(text, targetSchema);
          if (validated.errors.length > 0) {
            batchErrors.push(...validated.errors);
          }
          if (validated.validRows.length > 0 && validated.errors.length === 0) {
            if (backend.insertRows) {
              importedCount += await backend.insertRows(targetSchema.name, validated.validRows);
            } else {
              const safeTable = escapeSqlIdentifier(targetSchema.name);
              for (const row of validated.validRows) {
                const cols = Object.keys(row).map(escapeSqlIdentifier);
                const vals = Object.values(row).map(toSqlLiteral);
                await backend.execute(
                  `INSERT INTO ${safeTable} (${cols.join(", ")}) VALUES (${vals.join(", ")})`
                );
                importedCount++;
              }
            }
          }
          return importedCount;
        });

        if (batchErrors.length > 0) {
          socket.assign({ csvErrors: batchErrors, csvNotice: null });
          return;
        }
        if (importedCount === 0) {
          socket.assign({
            csvErrors: ["Select a .csv file first, then click Import CSV."],
            csvNotice: null,
          });
          return;
        }

        const safeTable = escapeSqlIdentifier(targetSchema.name);
        socket.assign({
          csvErrors: [],
          csvNotice: `Imported ${importedCount} row${
            importedCount === 1 ? "" : "s"
          } into "${safeTable}".`,
        });
        await runQueryAndAssign(
          `SELECT * FROM ${safeTable} ORDER BY id DESC LIMIT 20`,
          null,
          socket,
          `Imported ${importedCount} CSV row${importedCount === 1 ? "" : "s"} into ${safeTable}.`
        );
        return;
      }

      if (event.type === "sort-column") {
        const nextDir: "asc" | "desc" =
          socket.context.sortColumn === event.col && socket.context.sortDir === "asc"
            ? "desc"
            : "asc";
        socket.assign({
          sortColumn: event.col,
          sortDir: nextDir,
          rows: sortKeyedRows(socket.context.rows, event.col, nextDir),
        });
        return;
      }

      if (event.type === "select-chart-metric") {
        socket.assign({ chartMetric: event.metric });
        return;
      }

      if (event.type === "open-edit-row") {
        const table = socket.context.sourceTable;
        if (!isEditableTableName(table)) return;
        const found = socket.context.rows.find((r) => String(r.data.id) === String(event.id));
        if (!found) return;
        // Fetch full row from backend so partial SELECT projections still populate every field
        let fullRow: SqlRow = found.data;
        try {
          const safeId = Number.isFinite(Number(event.id))
            ? String(Number(event.id))
            : toSqlLiteral(event.id);
          const lookup = await backend.execute(
            `SELECT * FROM ${table} WHERE id = ${safeId} LIMIT 1`
          );
          if (lookup.rows[0]) {
            fullRow = lookup.rows[0];
          }
        } catch {
          // fallback to visible row
        }
        const rawId = found.data.id;
        const resolvedId: number | string =
          typeof rawId === "number" || typeof rawId === "string" ? rawId : event.id;
        socket.assign({
          editingTable: table,
          editingRowId: resolvedId,
          ...pickEditFormForTable(table, fullRow),
        });
        return;
      }

      if (event.type === "cancel-edit-row") {
        socket.assign({
          editingTable: null,
          editingRowId: null,
          serviceForm: undefined,
          deploymentForm: undefined,
          incidentForm: undefined,
        });
        return;
      }

      if (event.type === "validate-edit-row") {
        const table = socket.context.editingTable;
        if (table === "services") {
          socket.assign({ serviceForm: serviceEditForm.validate(event) });
        } else if (table === "deployments") {
          socket.assign({ deploymentForm: deploymentEditForm.validate(event) });
        } else if (table === "incidents") {
          socket.assign({ incidentForm: incidentEditForm.validate(event) });
        }
        return;
      }

      if (event.type === "save-edit-row") {
        const table = socket.context.editingTable;
        const rowId = socket.context.editingRowId;
        if (!table || rowId === null) return;

        let patch: Record<string, SqlValue> | null = null;
        if (table === "services") {
          const form = serviceEditForm.submit(event);
          if (!form.result) {
            socket.assign({ serviceForm: form });
            return;
          }
          patch = {
            name: form.result.name,
            region: form.result.region,
            requests_per_sec: Math.round(Number(form.result.requests_per_sec)),
            p95_ms: Number(form.result.p95_ms),
            error_rate_pct: Number(form.result.error_rate_pct),
            status: form.result.status,
          };
        } else if (table === "deployments") {
          const form = deploymentEditForm.submit(event);
          if (!form.result) {
            socket.assign({ deploymentForm: form });
            return;
          }
          patch = {
            service: form.result.service,
            version: form.result.version,
            region: form.result.region,
            author: form.result.author,
            duration_sec: Math.round(Number(form.result.duration_sec)),
            status: form.result.status,
            deployed_at: form.result.deployed_at,
          };
        } else if (table === "incidents") {
          const form = incidentEditForm.submit(event);
          if (!form.result) {
            socket.assign({ incidentForm: form });
            return;
          }
          patch = {
            service: form.result.service,
            region: form.result.region,
            severity: form.result.severity,
            summary: form.result.summary,
            mttr_min: Math.round(Number(form.result.mttr_min)),
            status: form.result.status,
            opened_at: form.result.opened_at,
          };
        }

        if (!patch) return;

        try {
          if (backend.updateRow) {
            await backend.updateRow(table, rowId, patch);
          } else {
            const setClause = Object.entries(patch)
              .map(([k, v]) => `${escapeSqlIdentifier(k)} = ${toSqlLiteral(v)}`)
              .join(", ");
            await backend.execute(
              `UPDATE ${escapeSqlIdentifier(table)} SET ${setClause} WHERE id = ${toSqlLiteral(
                rowId
              )}`
            );
          }
          const currentSql = socket.context.queryForm.data.sql || defaultPreset.sql;
          await runQueryAndAssign(
            currentSql,
            socket.context.activePresetId,
            socket,
            `Updated ${table} #${rowId}.`
          );
        } catch (err) {
          socket.assign({
            sqlError: err instanceof Error ? err.message : String(err),
          });
        }
        return;
      }

      if (event.type === "reset-db") {
        await backend.reset();
        await runQueryAndAssign(
          defaultPreset.sql,
          defaultPreset.id,
          socket,
          "Reset database to initial observability seed."
        );
      }
    },

    render(ctx, meta) {
      const csvUpload = meta.uploads?.csv_import;
      const csvConfigErrors = csvUpload ? uploadErrors(csvUpload) : [];
      const chart = buildChartConfig(ctx.columns, ctx.rows, ctx.chartMetric);
      const canEditRows =
        isEditableTableName(ctx.sourceTable) && ctx.columns.some((c) => c.toLowerCase() === "id");

      return (
        <main id="showcase-sqlite-studio" class="space-y-5">
          {/* Header Banner */}
          <section class="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
            <div class="flex flex-wrap items-start justify-between gap-4">
              <div>
                <div class="mb-1 flex flex-wrap items-center gap-2">
                  <span class="rounded-full bg-teal-50 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-brand-dark ring-1 ring-inset ring-brand/25">
                    SQL Notebook
                  </span>
                  <span
                    id="sqlite-backend-label"
                    class="rounded-full bg-slate-100 px-2.5 py-0.5 font-mono text-[11px] font-medium text-slate-600">
                    {ctx.backendLabel}
                  </span>
                </div>
                <h1 class="mb-1 text-2xl font-bold tracking-tight text-slate-900">
                  Live SQLite Query Notebook
                </h1>
                <p class="m-0 text-sm text-slate-600">
                  Interactive SQL editor, collapsible schema browser, keyed sortable results, inline
                  Zod row editing, CSV import, and zero-JS SVG charts.
                </p>
              </div>
              <div class="flex flex-wrap items-center gap-2">
                <button
                  id="toggle-schema-btn"
                  type="button"
                  phx-click="toggle-schema"
                  class="text-xs">
                  {ctx.showSchema ? "Hide Schema" : "Show Schema"}
                </button>
                <button
                  id="toggle-csv-btn"
                  type="button"
                  phx-click="toggle-csv"
                  class={
                    ctx.showCsvPanel
                      ? "border-brand bg-teal-50 text-xs font-semibold text-brand-dark"
                      : "text-xs"
                  }>
                  {ctx.showCsvPanel ? "Close CSV Import" : "Import CSV"}
                </button>
                <button
                  id="reset-sqlite-btn"
                  type="button"
                  phx-click="reset-db"
                  class="text-xs text-slate-600">
                  Reset Seed Data
                </button>
              </div>
            </div>
          </section>

          {/* Optional CSV Import Drawer */}
          {ctx.showCsvPanel && csvUpload ? (
            <section
              id="sqlite-csv-panel"
              class="rounded-2xl border border-brand/30 bg-teal-50/40 p-5 shadow-xs">
              <div class="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 class="mb-0.5 text-base font-semibold text-slate-900">
                    Import CSV into Table
                  </h2>
                  <p class="m-0 text-xs text-slate-600">
                    Upload a <code>.csv</code> file whose header row matches the target table
                    columns (<code>id</code> is optional and auto-assigned).
                  </p>
                </div>
                <div class="flex items-center gap-1.5">
                  {ctx.tables.map((t) => (
                    <button
                      key={t.name}
                      type="button"
                      phx-click="select-csv-table"
                      phx-value-table={t.name}
                      class={
                        ctx.activeTable === t.name
                          ? "border-brand bg-brand px-2.5 py-1 font-mono text-xs font-semibold text-white hover:bg-brand-dark"
                          : "px-2.5 py-1 font-mono text-xs"
                      }>
                      {t.name}
                    </button>
                  ))}
                </div>
              </div>

              <form
                id="sqlite-csv-form"
                phx-change="validate-csv"
                phx-submit="import-csv"
                class="flex flex-col gap-3">
                <div
                  phx-drop-target={csvUpload.ref}
                  class="flex flex-wrap items-center justify-between gap-3 rounded-xl border-2 border-dashed border-slate-300 bg-white px-4 py-4">
                  <div class="text-xs text-slate-600">
                    <span class="font-semibold text-slate-800">Target:</span>{" "}
                    <code class="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-brand-dark">
                      {ctx.activeTable}
                    </code>
                    <span class="ml-2 text-slate-500">
                      (
                      {ctx.tables
                        .find((t) => t.name === ctx.activeTable)
                        ?.columns.filter((c) => !c.primaryKey)
                        .map((c) => c.name)
                        .join(", ")}
                      )
                    </span>
                  </div>
                  <LiveFileInput upload={csvUpload} />
                </div>

                {csvConfigErrors.map((err) => (
                  <p class="invalid-feedback m-0">{uploadErrorToString(err)}</p>
                ))}

                {csvUpload.entries.length > 0 ? (
                  <ul class="m-0 flex list-none flex-col gap-2 p-0">
                    {csvUpload.entries.map((entry) => (
                      <li
                        key={entry.ref}
                        class="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs">
                        <span class="font-mono font-medium text-slate-800">{entry.name}</span>
                        <progress value={entry.progress} max={100} class="h-2 w-32 accent-brand" />
                        {uploadErrors(csvUpload, entry).map((err) => (
                          <span class="entry-error">{uploadErrorToString(err)}</span>
                        ))}
                        <button
                          type="button"
                          phx-click="cancel-csv"
                          phx-value-ref={entry.ref}
                          class="px-2 py-0.5 text-xs">
                          Cancel
                        </button>
                      </li>
                    ))}
                  </ul>
                ) : null}

                {ctx.csvErrors.length > 0 ? (
                  <div
                    id="csv-validation-errors"
                    role="alert"
                    class="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800">
                    <p class="m-0 mb-1 font-semibold">CSV Validation Errors</p>
                    <ul class="m-0 list-disc space-y-0.5 pl-4">
                      {ctx.csvErrors.map((msg) => (
                        <li>{msg}</li>
                      ))}
                    </ul>
                  </div>
                ) : null}

                {ctx.csvNotice ? (
                  <p class="m-0 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-800">
                    {ctx.csvNotice}
                  </p>
                ) : null}

                <div>
                  <button id="import-csv-submit" type="submit" class="text-xs">
                    Import CSV Rows into {ctx.activeTable}
                  </button>
                </div>
              </form>
            </section>
          ) : null}

          {/* Main Workspace Grid */}
          <div
            class={
              ctx.showSchema
                ? "grid grid-cols-1 gap-5 lg:grid-cols-[260px_minmax(0,1fr)]"
                : "grid grid-cols-1 gap-5"
            }>
            {/* Collapsible Schema Browser Sidebar */}
            {ctx.showSchema ? (
              <aside
                id="sqlite-schema-sidebar"
                class="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
                <div class="flex items-center justify-between border-b border-slate-100 pb-2">
                  <h2 class="m-0 text-sm font-semibold text-slate-900">Schema Browser</h2>
                  <span class="font-mono text-[11px] text-slate-500">
                    {ctx.tables.length} tables
                  </span>
                </div>
                <div class="space-y-3">
                  {ctx.tables.map((table) => (
                    <div
                      key={table.name}
                      class={
                        ctx.activeTable === table.name
                          ? "rounded-xl border border-brand/40 bg-teal-50/40 p-3"
                          : "rounded-xl border border-slate-200/80 bg-slate-50/70 p-3"
                      }>
                      <div class="mb-2 flex items-center justify-between gap-2">
                        <button
                          type="button"
                          phx-click="inspect-table"
                          phx-value-table={table.name}
                          class="border-0 bg-transparent p-0 font-mono text-xs font-bold text-brand-dark shadow-none hover:bg-transparent hover:underline">
                          {table.name}
                        </button>
                        <span class="rounded-full bg-white px-2 py-0.5 font-mono text-[11px] font-medium text-slate-600 ring-1 ring-slate-200">
                          {table.rowCount} rows
                        </span>
                      </div>
                      <ul class="m-0 list-none space-y-1 p-0">
                        {table.columns.map((col) => (
                          <li
                            key={`${table.name}-${col.name}`}
                            class="flex items-center justify-between gap-2 text-xs">
                            <span class="truncate font-mono text-slate-700">
                              {col.primaryKey ? (
                                <span class="mr-1 text-[10px] font-bold text-brand-dark">PK</span>
                              ) : null}
                              {col.name}
                            </span>
                            <span class="font-mono text-[10px] uppercase text-slate-400">
                              {col.type}
                            </span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </div>
              </aside>
            ) : null}

            {/* Right Column: Editor, Chart, Inline Edit Drawer, Keyed Results */}
            <div class="min-w-0 space-y-4">
              {/* Preset Query Pills + SQL Editor */}
              <section class="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
                <div class="mb-3 flex flex-wrap items-center gap-1.5">
                  <span class="mr-1 text-xs font-semibold text-slate-500">Presets:</span>
                  {SQL_PRESET_QUERIES.map((preset) => (
                    <button
                      key={preset.id}
                      id={`preset-${preset.id}`}
                      type="button"
                      phx-click="run-preset"
                      phx-value-id={preset.id}
                      title={preset.description}
                      class={
                        ctx.activePresetId === preset.id
                          ? "rounded-full border-brand bg-teal-50 px-3 py-1 text-xs font-semibold text-brand-dark"
                          : "rounded-full border-slate-200 bg-slate-50 px-3 py-1 text-xs font-medium text-slate-700 hover:border-brand/50 hover:bg-teal-50/40"
                      }>
                      {preset.label}
                    </button>
                  ))}
                </div>

                <Form
                  id="sql-editor-form"
                  for={ctx.queryForm}
                  csrfToken={meta.csrfToken}
                  phx-change="validate-sql"
                  phx-submit="run-sql"
                  class="space-y-3">
                  <Textarea
                    for={ctx.queryForm}
                    name="sql"
                    id="sql-editor-textarea"
                    label="SQL Query"
                    labelClass="sr-only"
                    rows={4}
                    placeholder="SELECT * FROM services ORDER BY requests_per_sec DESC"
                    class="block w-full rounded-xl border border-slate-300 bg-slate-950 p-3.5 font-mono text-[13px] leading-relaxed text-teal-100 shadow-inner placeholder:text-slate-500 focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/30"
                  />
                  <div class="flex flex-wrap items-center justify-between gap-2">
                    <span class="font-mono text-xs text-slate-500">
                      Supports SELECT, WHERE, GROUP BY, COUNT/SUM/AVG, ORDER BY, LIMIT, INSERT,
                      UPDATE, DELETE
                    </span>
                    <button id="run-sql-btn" type="submit">
                      Run Query ▸
                    </button>
                  </div>
                </Form>

                {ctx.sqlError ? (
                  <div
                    id="sql-error-banner"
                    role="alert"
                    class="mt-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-800">
                    <span class="mr-1.5 font-bold uppercase tracking-wide text-rose-700">
                      SQL Error:
                    </span>
                    {ctx.sqlError}
                  </div>
                ) : null}

                {ctx.notice ? (
                  <div
                    id="sql-notice-banner"
                    class="mt-3 rounded-xl border border-teal-200 bg-teal-50 px-4 py-2.5 text-xs font-medium text-teal-900">
                    {ctx.notice}
                  </div>
                ) : null}
              </section>

              {/* Inline Zod Row Edit Drawer */}
              {ctx.editingTable && ctx.editingRowId !== null ? (
                <section
                  id="sqlite-row-edit-drawer"
                  class="rounded-2xl border border-brand/40 bg-teal-50/40 p-4 shadow-xs">
                  <div class="mb-3 flex items-center justify-between gap-2">
                    <h3 class="m-0 text-sm font-semibold text-slate-900">
                      Edit Row{" "}
                      <code class="rounded bg-white px-1.5 py-0.5 font-mono text-xs text-brand-dark">
                        {ctx.editingTable}#{String(ctx.editingRowId)}
                      </code>
                    </h3>
                    <button type="button" phx-click="cancel-edit-row" class="px-2.5 py-1 text-xs">
                      Cancel
                    </button>
                  </div>

                  {ctx.editingTable === "services" && ctx.serviceForm ? (
                    <Form
                      id="edit-row-form"
                      for={ctx.serviceForm}
                      csrfToken={meta.csrfToken}
                      phx-change="validate-edit-row"
                      phx-submit="save-edit-row"
                      class="space-y-3">
                      <div class="grid grid-cols-1 gap-3 sm:grid-cols-3">
                        <Input for={ctx.serviceForm} name="name" label="Service Name" />
                        <Input for={ctx.serviceForm} name="region" label="Region" />
                        <Select
                          for={ctx.serviceForm}
                          name="status"
                          label="Status"
                          options={["healthy", "degraded", "incident"]}
                          class="block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/25"
                        />
                        <Input
                          for={ctx.serviceForm}
                          name="requests_per_sec"
                          label="Requests / sec"
                        />
                        <Input for={ctx.serviceForm} name="p95_ms" label="p95 Latency (ms)" />
                        <Input for={ctx.serviceForm} name="error_rate_pct" label="Error Rate (%)" />
                      </div>
                      <div class="flex items-center gap-2">
                        <button id="save-edit-row-btn" type="submit" class="text-xs">
                          Save Service Row
                        </button>
                        <button type="button" phx-click="cancel-edit-row" class="text-xs">
                          Cancel
                        </button>
                      </div>
                    </Form>
                  ) : null}

                  {ctx.editingTable === "deployments" && ctx.deploymentForm ? (
                    <Form
                      id="edit-row-form"
                      for={ctx.deploymentForm}
                      csrfToken={meta.csrfToken}
                      phx-change="validate-edit-row"
                      phx-submit="save-edit-row"
                      class="space-y-3">
                      <div class="grid grid-cols-1 gap-3 sm:grid-cols-3">
                        <Input for={ctx.deploymentForm} name="service" label="Service" />
                        <Input for={ctx.deploymentForm} name="version" label="Version" />
                        <Input for={ctx.deploymentForm} name="region" label="Region" />
                        <Input for={ctx.deploymentForm} name="author" label="Author" />
                        <Input
                          for={ctx.deploymentForm}
                          name="duration_sec"
                          label="Duration (sec)"
                        />
                        <Select
                          for={ctx.deploymentForm}
                          name="status"
                          label="Status"
                          options={["succeeded", "rolling_back", "failed"]}
                          class="block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/25"
                        />
                        <Input for={ctx.deploymentForm} name="deployed_at" label="Deployed At" />
                      </div>
                      <div class="flex items-center gap-2">
                        <button id="save-edit-row-btn" type="submit" class="text-xs">
                          Save Deployment Row
                        </button>
                        <button type="button" phx-click="cancel-edit-row" class="text-xs">
                          Cancel
                        </button>
                      </div>
                    </Form>
                  ) : null}

                  {ctx.editingTable === "incidents" && ctx.incidentForm ? (
                    <Form
                      id="edit-row-form"
                      for={ctx.incidentForm}
                      csrfToken={meta.csrfToken}
                      phx-change="validate-edit-row"
                      phx-submit="save-edit-row"
                      class="space-y-3">
                      <div class="grid grid-cols-1 gap-3 sm:grid-cols-3">
                        <Input for={ctx.incidentForm} name="service" label="Service" />
                        <Input for={ctx.incidentForm} name="region" label="Region" />
                        <Select
                          for={ctx.incidentForm}
                          name="severity"
                          label="Severity"
                          options={["sev1", "sev2", "sev3"]}
                          class="block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/25"
                        />
                        <Input for={ctx.incidentForm} name="mttr_min" label="MTTR (min)" />
                        <Select
                          for={ctx.incidentForm}
                          name="status"
                          label="Status"
                          options={["open", "mitigated", "resolved"]}
                          class="block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/25"
                        />
                        <Input for={ctx.incidentForm} name="opened_at" label="Opened At" />
                      </div>
                      <Input for={ctx.incidentForm} name="summary" label="Incident Summary" />
                      <div class="flex items-center gap-2">
                        <button id="save-edit-row-btn" type="submit" class="text-xs">
                          Save Incident Row
                        </button>
                        <button type="button" phx-click="cancel-edit-row" class="text-xs">
                          Cancel
                        </button>
                      </div>
                    </Form>
                  ) : null}
                </section>
              ) : null}

              {/* Auto-rendered Zero-JS SVG Chart */}
              {chart ? <SqlSvgChart chart={chart} /> : null}

              {/* Keyed Sortable Results Table */}
              <section class="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
                <div class="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-4 py-3">
                  <div class="flex items-center gap-2">
                    <h2 class="m-0 text-sm font-semibold text-slate-900">Query Results</h2>
                    <span
                      id="sql-row-count"
                      class="rounded-full bg-slate-100 px-2 py-0.5 font-mono text-[11px] font-semibold text-slate-700">
                      {ctx.rows.length} row{ctx.rows.length === 1 ? "" : "s"}
                    </span>
                    <span class="font-mono text-[11px] text-slate-400">{ctx.durationMs} ms</span>
                  </div>
                  <div class="flex items-center gap-2 text-xs text-slate-500">
                    {ctx.sortColumn ? (
                      <span class="rounded-full bg-teal-50 px-2.5 py-0.5 font-mono text-[11px] font-medium text-brand-dark">
                        Sorted: {ctx.sortColumn} {ctx.sortDir === "asc" ? "↑" : "↓"} (keyed km)
                      </span>
                    ) : (
                      <span class="text-[11px] text-slate-400">
                        Click any column header to sort (keyed moves)
                      </span>
                    )}
                  </div>
                </div>

                {ctx.rows.length === 0 ? (
                  <p class="m-0 px-4 py-8 text-center text-sm text-slate-500">
                    Query returned 0 rows.
                  </p>
                ) : (
                  <div class="overflow-x-auto">
                    <table id="sql-results-table" class="w-full border-collapse text-left text-xs">
                      <thead class="border-b border-slate-200 bg-slate-50">
                        <tr>
                          {ctx.columns.map((col) => {
                            const active = ctx.sortColumn === col;
                            return (
                              <th
                                key={col}
                                class="px-3.5 py-2.5 font-mono font-semibold text-slate-700">
                                <button
                                  type="button"
                                  phx-click="sort-column"
                                  phx-value-col={col}
                                  class="inline-flex items-center gap-1 border-0 bg-transparent p-0 font-mono text-xs font-semibold text-slate-700 shadow-none hover:bg-transparent hover:text-brand-dark">
                                  <span>{col}</span>
                                  <span class={active ? "text-brand-dark" : "text-slate-300"}>
                                    {active ? (ctx.sortDir === "asc" ? "↑" : "↓") : "↕"}
                                  </span>
                                </button>
                              </th>
                            );
                          })}
                          {canEditRows ? (
                            <th class="px-3.5 py-2.5 text-right font-mono font-semibold text-slate-500">
                              Action
                            </th>
                          ) : null}
                        </tr>
                      </thead>
                      <tbody class="divide-y divide-slate-100">
                        {ctx.rows.map((row) => {
                          const isEditing =
                            canEditRows &&
                            ctx.editingRowId !== null &&
                            String(row.data.id) === String(ctx.editingRowId);
                          return (
                            <tr
                              key={row.key}
                              data-row-key={row.key}
                              class={
                                isEditing ? "bg-teal-50/60" : "transition hover:bg-slate-50/80"
                              }>
                              {ctx.columns.map((col) => {
                                const val = row.data[col];
                                const badgeCls =
                                  col === "status" || col === "severity"
                                    ? statusBadgeClass(val)
                                    : null;
                                return (
                                  <td
                                    key={`${row.key}-${col}`}
                                    class={
                                      typeof val === "number"
                                        ? "whitespace-nowrap px-3.5 py-2.5 font-mono text-slate-800"
                                        : "px-3.5 py-2.5 text-slate-700"
                                    }>
                                    {badgeCls ? (
                                      <span class={badgeCls}>{formatCellValue(val)}</span>
                                    ) : (
                                      formatCellValue(val)
                                    )}
                                  </td>
                                );
                              })}
                              {canEditRows ? (
                                <td class="whitespace-nowrap px-3.5 py-2 text-right">
                                  <button
                                    type="button"
                                    phx-click="open-edit-row"
                                    phx-value-id={String(row.data.id)}
                                    class="px-2.5 py-1 text-xs font-medium text-brand-dark hover:border-brand hover:bg-teal-50">
                                    Edit
                                  </button>
                                </td>
                              ) : null}
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>
            </div>
          </div>
        </main>
      );
    },
  });
}

export const sqliteStudioLiveView = createSqliteStudioLiveView();
