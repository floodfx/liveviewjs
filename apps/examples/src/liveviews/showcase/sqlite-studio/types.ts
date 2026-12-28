import type { LiveForm } from "liveviewjs";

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

export interface TableSeedDefinition {
  name: string;
  editable: boolean;
  columns: SqlTableColumnSchema[];
  rows: SqlRow[];
}

export interface KeyedSqlRow {
  key: string;
  data: SqlRow;
}

export interface ChartConfig {
  labelCol: string;
  numericCols: string[];
  activeMetric: string;
  points: Array<{ label: string; value: number }>;
  maxVal: number;
  minVal: number;
  avgVal: number;
}

export type EditableTableName = "services" | "deployments" | "incidents";

export interface SqlEditorFields {
  sql: string;
}

export interface ServiceEditFields {
  name: string;
  region: string;
  requests_per_sec: string;
  p95_ms: string;
  error_rate_pct: string;
  status: "healthy" | "degraded" | "incident";
}

export interface DeploymentEditFields {
  service: string;
  version: string;
  region: string;
  author: string;
  duration_sec: string;
  status: "succeeded" | "rolling_back" | "failed";
  deployed_at: string;
}

export interface IncidentEditFields {
  service: string;
  region: string;
  severity: "sev1" | "sev2" | "sev3";
  summary: string;
  mttr_min: string;
  status: "open" | "mitigated" | "resolved";
  opened_at: string;
}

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
