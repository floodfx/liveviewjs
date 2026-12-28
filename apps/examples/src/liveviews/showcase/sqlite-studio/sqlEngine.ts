import { SQLITE_STUDIO_SEED_TABLES } from "./seed";
import type {
  KeyedSqlRow,
  SqliteNotebookBackend,
  SqlQueryResult,
  SqlRow,
  SqlTableColumnSchema,
  SqlValue,
} from "./types";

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

export function compareSqlValues(a: SqlValue | undefined, b: SqlValue | undefined): number {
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

export function roundNumber(val: number, digits: number = 2): number {
  const factor = 10 ** digits;
  return Math.round(val * factor) / factor;
}

export function formatCellValue(value: SqlValue | undefined): string {
  if (value === null || value === undefined) return "NULL";
  if (typeof value === "number") {
    return Number.isInteger(value) ? value.toLocaleString("en-US") : String(roundNumber(value, 2));
  }
  return String(value);
}

export function coerceColumnValue(column: SqlTableColumnSchema, value: SqlValue): SqlValue {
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
// SQL Literal Formatting & Keyed Row Helpers
// ---------------------------------------------------------------------------

export function toSqlLiteral(value: SqlValue): string {
  if (value === null || value === undefined) return "NULL";
  if (typeof value === "number") return Number.isFinite(value) ? String(value) : "NULL";
  if (typeof value === "boolean") return value ? "1" : "0";
  return `'${String(value).replace(/'/g, "''")}'`;
}

export function escapeSqlIdentifier(ident: string): string {
  if (!/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(ident)) {
    throw new Error(`Invalid SQL identifier "${ident}".`);
  }
  return ident;
}

export function buildKeyedRows(rows: SqlRow[], sourceTable?: string): KeyedSqlRow[] {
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

export function sortKeyedRows(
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

export async function fetchFullRow(
  backend: SqliteNotebookBackend,
  table: string,
  id: string,
  fallbackRow: SqlRow
): Promise<SqlRow> {
  try {
    const safeId = Number.isFinite(Number(id)) ? String(Number(id)) : toSqlLiteral(id);
    const lookup = await backend.execute(`SELECT * FROM ${table} WHERE id = ${safeId} LIMIT 1`);
    if (lookup.rows[0]) {
      return lookup.rows[0];
    }
  } catch {
    // fallback to visible row
  }
  return fallbackRow;
}

export async function executeInitialQuery(
  backend: SqliteNotebookBackend,
  sql: string
): Promise<{
  columns: string[];
  rows: KeyedSqlRow[];
  durationMs: number;
  sourceTable?: string;
  sqlError: string | null;
}> {
  try {
    const res = await backend.execute(sql);
    return {
      columns: res.columns,
      rows: buildKeyedRows(res.rows, res.sourceTable),
      durationMs: res.durationMs,
      sourceTable: res.sourceTable,
      sqlError: null,
    };
  } catch (err) {
    return {
      columns: [],
      rows: [],
      durationMs: 0,
      sourceTable: undefined,
      sqlError: err instanceof Error ? err.message : String(err),
    };
  }
}

export async function updateBackendRow(
  backend: SqliteNotebookBackend,
  table: string,
  rowId: number | string,
  patch: Record<string, SqlValue>
): Promise<void> {
  if (backend.updateRow) {
    await backend.updateRow(table, rowId, patch);
    return;
  }
  const setClause = Object.entries(patch)
    .map(([k, v]) => `${escapeSqlIdentifier(k)} = ${toSqlLiteral(v)}`)
    .join(", ");
  await backend.execute(
    `UPDATE ${escapeSqlIdentifier(table)} SET ${setClause} WHERE id = ${toSqlLiteral(rowId)}`
  );
}
