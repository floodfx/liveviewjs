import { coerceColumnValue, escapeSqlIdentifier, toSqlLiteral } from "./sqlEngine";
import type { SqliteNotebookBackend, SqlRow, SqlTableSchema } from "./types";

// ---------------------------------------------------------------------------
// CSV Parsing & Validation for <LiveFileInput>
// ---------------------------------------------------------------------------

export function parseCsvMatrix(csvText: string): string[][] {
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

export interface CsvValidationResult {
  validRows: SqlRow[];
  errors: string[];
}

export function parseAndValidateCsvForTable(
  csvText: string,
  schema: SqlTableSchema
): CsvValidationResult {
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

export async function insertCsvRows(
  backend: SqliteNotebookBackend,
  tableName: string,
  validRows: SqlRow[]
): Promise<number> {
  if (backend.insertRows) {
    return backend.insertRows(tableName, validRows);
  }
  const safeTable = escapeSqlIdentifier(tableName);
  let inserted = 0;
  for (const row of validRows) {
    const cols = Object.keys(row).map(escapeSqlIdentifier);
    const vals = Object.values(row).map(toSqlLiteral);
    await backend.execute(
      `INSERT INTO ${safeTable} (${cols.join(", ")}) VALUES (${vals.join(", ")})`
    );
    inserted++;
  }
  return inserted;
}

export async function importCsvBytes(
  backend: SqliteNotebookBackend,
  targetSchema: SqlTableSchema,
  bytes: Uint8Array
): Promise<{ imported: number; errors: string[] }> {
  const text = new TextDecoder("utf-8").decode(bytes);
  const validated = parseAndValidateCsvForTable(text, targetSchema);
  if (validated.errors.length > 0 || validated.validRows.length === 0) {
    return { imported: 0, errors: validated.errors };
  }
  const imported = await insertCsvRows(backend, targetSchema.name, validated.validRows);
  return { imported, errors: [] };
}

export async function runCsvUploadImport(
  backend: SqliteNotebookBackend,
  activeTable: string,
  consumeEntries: (
    fn: (meta: { readBytes: () => Promise<Uint8Array> }) => Promise<number>
  ) => Promise<unknown>
): Promise<
  | { ok: false; errors: string[] }
  | { ok: true; table: string; importedCount: number; csvNotice: string; queryNotice: string }
> {
  const tables = await backend.listTables();
  const target = tables.find((t) => t.name === activeTable) ?? tables[0];
  if (!target) {
    return { ok: false, errors: ["No target table selected for CSV import."] };
  }

  const batchErrors: string[] = [];
  let importedCount = 0;
  await consumeEntries(async (meta) => {
    const res = await importCsvBytes(backend, target, await meta.readBytes());
    batchErrors.push(...res.errors);
    importedCount += res.imported;
    return importedCount;
  });

  if (batchErrors.length > 0) {
    return { ok: false, errors: batchErrors };
  }
  if (importedCount === 0) {
    return { ok: false, errors: ["Select a .csv file first, then click Import CSV."] };
  }

  const safeTable = escapeSqlIdentifier(target.name);
  const plural = importedCount === 1 ? "" : "s";
  return {
    ok: true,
    table: safeTable,
    importedCount,
    csvNotice: `Imported ${importedCount} row${plural} into "${safeTable}".`,
    queryNotice: `Imported ${importedCount} CSV row${plural} into ${safeTable}.`,
  };
}
