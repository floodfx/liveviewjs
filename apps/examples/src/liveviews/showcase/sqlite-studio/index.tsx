import { createLiveView } from "liveviewjs";
import { buildChartConfig, SqlSvgChart } from "./charts";
import {
  CsvImportDrawer,
  isEditableTableName,
  pickEditFormForTable,
  QueryResultsTable,
  RowEditDrawer,
  SchemaSidebar,
  sqlEditorForm,
  SqlEditorSection,
  SqliteStudioHeader,
  submitEditRowForTable,
  validateEditRowForTable,
} from "./components";
import { runCsvUploadImport } from "./csv";
import { SQL_PRESET_QUERIES } from "./seed";
import {
  buildKeyedRows,
  createMemorySqliteBackend,
  escapeSqlIdentifier,
  executeInitialQuery,
  fetchFullRow,
  sortKeyedRows,
  updateBackendRow,
} from "./sqlEngine";
import type { SqliteNotebookBackend, SqliteStudioContext, SqliteStudioEvents } from "./types";

export { SQL_PRESET_QUERIES, SQLITE_STUDIO_SEED_TABLES } from "./seed";
export { createMemorySqliteBackend } from "./sqlEngine";
export type {
  KeyedSqlRow,
  SqliteNotebookBackend,
  SqliteStudioContext,
  SqliteStudioEvents,
  SqlPresetQuery,
  SqlQueryResult,
  SqlRow,
  SqlTableColumnSchema,
  SqlTableSchema,
  SqlValue,
} from "./types";

const CLEAR_EDIT_STATE: Partial<SqliteStudioContext> = {
  editingTable: null,
  editingRowId: null,
  serviceForm: undefined,
  deploymentForm: undefined,
  incidentForm: undefined,
};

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
    extraNotice?: string | null,
    isUserRun = false
  ) {
    try {
      const result = await backend.execute(sql);
      const tables = await backend.listTables();
      const rowCount = result.rows.length;
      const runNotice = isUserRun
        ? `Executed (${rowCount} ${rowCount === 1 ? "row" : "rows"} in ${result.durationMs} ms)`
        : null;
      socket.assign({
        tables,
        queryForm: sqlEditorForm.empty({ sql }),
        activePresetId: presetId,
        columns: result.columns,
        rows: buildKeyedRows(result.rows, result.sourceTable),
        sourceTable: result.sourceTable,
        activeTable: result.sourceTable ?? socket.context.activeTable,
        durationMs: result.durationMs,
        sortColumn: null,
        sortDir: "asc",
        chartMetric: undefined,
        sqlError: null,
        notice: extraNotice ?? result.message ?? runNotice,
        ...CLEAR_EDIT_STATE,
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
      socket.pageTitle("SQLite");
      const [backendLabel, tables, initial] = await Promise.all([
        backend.getBackendLabel(),
        backend.listTables(),
        executeInitialQuery(backend, defaultPreset.sql),
      ]);

      socket.assign({
        backendLabel,
        tables,
        showSchema: true,
        showCsvPanel: false,
        activeTable: "services",
        queryForm: sqlEditorForm.empty({ sql: defaultPreset.sql }),
        activePresetId: defaultPreset.id,
        ...initial,
        sortColumn: null,
        sortDir: "asc",
        chartMetric: undefined,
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
      switch (event.type) {
        case "validate-sql":
          socket.assign({ queryForm: sqlEditorForm.validate(event) });
          return;

        case "run-sql": {
          const form = sqlEditorForm.submit(event);
          if (!form.result) {
            socket.assign({ queryForm: form, sqlError: form.errors.sql ?? "Invalid SQL input." });
            return;
          }
          await runQueryAndAssign(form.result.sql, null, socket, null, true);
          return;
        }

        case "run-preset": {
          const preset = SQL_PRESET_QUERIES.find((p) => p.id === event.id);
          if (preset) await runQueryAndAssign(preset.sql, preset.id, socket, null, true);
          return;
        }

        case "inspect-table": {
          const safeTable = escapeSqlIdentifier(event.table);
          socket.assign({ activeTable: safeTable });
          await runQueryAndAssign(
            `SELECT * FROM ${safeTable} ORDER BY id ASC LIMIT 50`,
            null,
            socket
          );
          return;
        }

        case "toggle-schema":
          socket.assign({ showSchema: !socket.context.showSchema });
          return;

        case "toggle-csv":
          socket.assign({
            showCsvPanel: !socket.context.showCsvPanel,
            csvErrors: [],
            csvNotice: null,
          });
          return;

        case "select-csv-table":
          socket.assign({ activeTable: event.table, csvErrors: [], csvNotice: null });
          return;

        case "validate-csv":
          return;

        case "cancel-csv":
          await socket.cancelUpload("csv_import", event.ref);
          return;

        case "import-csv": {
          const outcome = await runCsvUploadImport(backend, socket.context.activeTable, (fn) =>
            socket.consumeUploadedEntries("csv_import", fn)
          );
          if (!outcome.ok) {
            socket.assign({ csvErrors: outcome.errors, csvNotice: null });
            return;
          }
          socket.assign({ csvErrors: [], csvNotice: outcome.csvNotice });
          await runQueryAndAssign(
            `SELECT * FROM ${outcome.table} ORDER BY id DESC LIMIT 20`,
            null,
            socket,
            outcome.queryNotice
          );
          return;
        }

        case "sort-column": {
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

        case "select-chart-metric":
          socket.assign({ chartMetric: event.metric });
          return;

        case "open-edit-row": {
          const table = socket.context.sourceTable;
          if (!isEditableTableName(table)) return;
          const found = socket.context.rows.find((r) => String(r.data.id) === String(event.id));
          if (!found) return;
          const fullRow = await fetchFullRow(backend, table, event.id, found.data);
          const rawId = found.data.id;
          socket.assign({
            editingTable: table,
            editingRowId: typeof rawId === "number" || typeof rawId === "string" ? rawId : event.id,
            ...pickEditFormForTable(table, fullRow),
          });
          return;
        }

        case "cancel-edit-row":
          socket.assign(CLEAR_EDIT_STATE);
          return;

        case "validate-edit-row":
          if (socket.context.editingTable) {
            socket.assign(validateEditRowForTable(socket.context.editingTable, event));
          }
          return;

        case "save-edit-row": {
          const { editingTable: table, editingRowId: rowId } = socket.context;
          if (!table || rowId === null) return;
          const submitted = submitEditRowForTable(table, event);
          if (!submitted.ok) {
            socket.assign(submitted.formPatch);
            return;
          }
          try {
            await updateBackendRow(backend, table, rowId, submitted.patch);
            const currentSql = socket.context.queryForm.data.sql || defaultPreset.sql;
            await runQueryAndAssign(
              currentSql,
              socket.context.activePresetId,
              socket,
              `Updated ${table} #${rowId}.`
            );
          } catch (err) {
            socket.assign({ sqlError: err instanceof Error ? err.message : String(err) });
          }
          return;
        }

        case "reset-db":
          await backend.reset();
          await runQueryAndAssign(defaultPreset.sql, defaultPreset.id, socket, "Database reset.");
          return;
      }
    },

    render(ctx, meta) {
      const csvUpload = meta.uploads?.csv_import;
      const chart = buildChartConfig(ctx.columns, ctx.rows, ctx.chartMetric);
      const canEditRows =
        isEditableTableName(ctx.sourceTable) && ctx.columns.some((c) => c.toLowerCase() === "id");

      return (
        <main id="showcase-sqlite-studio" class="space-y-3">
          <SqliteStudioHeader ctx={ctx} />

          {ctx.showCsvPanel && csvUpload ? (
            <CsvImportDrawer ctx={ctx} csvUpload={csvUpload} />
          ) : null}

          <div
            class={
              ctx.showSchema
                ? "grid grid-cols-1 gap-4 lg:grid-cols-[232px_minmax(0,1fr)]"
                : "grid grid-cols-1 gap-4"
            }>
            {ctx.showSchema ? <SchemaSidebar ctx={ctx} /> : null}

            <div class="min-w-0 space-y-4">
              <SqlEditorSection ctx={ctx} csrfToken={meta.csrfToken} />

              {ctx.editingTable && ctx.editingRowId !== null ? (
                <RowEditDrawer ctx={ctx} csrfToken={meta.csrfToken} />
              ) : null}

              <QueryResultsTable ctx={ctx} canEditRows={canEditRows} />

              {chart ? <SqlSvgChart chart={chart} /> : null}
            </div>
          </div>

          <footer class="flex items-center justify-between px-1 pt-0.5 font-mono text-[11px] text-slate-400">
            <span id="sqlite-backend-label">{ctx.backendLabel}</span>
            <span>
              {ctx.tables.length} tables · {ctx.durationMs} ms
            </span>
          </footer>
        </main>
      );
    },
  });
}

export const sqliteStudioLiveView = createSqliteStudioLiveView();
