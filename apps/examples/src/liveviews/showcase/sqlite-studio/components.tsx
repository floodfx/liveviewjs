import {
  createFormFactory,
  Form,
  Input,
  LiveFileInput,
  Select,
  Textarea,
  type UploadConfig,
  uploadErrors,
  uploadErrorToString,
} from "liveviewjs";
import { z } from "zod";
import { SQL_PRESET_QUERIES } from "./seed";
import { formatCellValue } from "./sqlEngine";
import type {
  DeploymentEditFields,
  EditableTableName,
  IncidentEditFields,
  ServiceEditFields,
  SqliteStudioContext,
  SqlRow,
  SqlValue,
} from "./types";

// ---------------------------------------------------------------------------
// Zod Forms: SQL Editor + Per-Table Inline Row Editors
// ---------------------------------------------------------------------------

const sqlEditorSchema = z.object({
  sql: z.string().trim().min(1, "Enter a SQL query before running."),
});

export const sqlEditorForm = createFormFactory(sqlEditorSchema, { as: "query" });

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
const incidentEditForm = createFormFactory(incidentEditSchema, { as: "row" });

export function isEditableTableName(name: string | undefined): name is EditableTableName {
  return name === "services" || name === "deployments" || name === "incidents";
}

export function pickEditFormForTable(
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

export function validateEditRowForTable(
  table: EditableTableName,
  event: { row?: Record<string, unknown> }
): Partial<Pick<SqliteStudioContext, "serviceForm" | "deploymentForm" | "incidentForm">> {
  if (table === "services") {
    return { serviceForm: serviceEditForm.validate(event) };
  }
  if (table === "deployments") {
    return { deploymentForm: deploymentEditForm.validate(event) };
  }
  return { incidentForm: incidentEditForm.validate(event) };
}

export function submitEditRowForTable(
  table: EditableTableName,
  event: { row?: Record<string, unknown> }
):
  | {
      ok: false;
      formPatch: Partial<
        Pick<SqliteStudioContext, "serviceForm" | "deploymentForm" | "incidentForm">
      >;
    }
  | { ok: true; patch: Record<string, SqlValue> } {
  if (table === "services") {
    const form = serviceEditForm.submit(event);
    if (!form.result) {
      return { ok: false, formPatch: { serviceForm: form } };
    }
    return {
      ok: true,
      patch: {
        name: form.result.name,
        region: form.result.region,
        requests_per_sec: Math.round(Number(form.result.requests_per_sec)),
        p95_ms: Number(form.result.p95_ms),
        error_rate_pct: Number(form.result.error_rate_pct),
        status: form.result.status,
      },
    };
  }
  if (table === "deployments") {
    const form = deploymentEditForm.submit(event);
    if (!form.result) {
      return { ok: false, formPatch: { deploymentForm: form } };
    }
    return {
      ok: true,
      patch: {
        service: form.result.service,
        version: form.result.version,
        region: form.result.region,
        author: form.result.author,
        duration_sec: Math.round(Number(form.result.duration_sec)),
        status: form.result.status,
        deployed_at: form.result.deployed_at,
      },
    };
  }
  const form = incidentEditForm.submit(event);
  if (!form.result) {
    return { ok: false, formPatch: { incidentForm: form } };
  }
  return {
    ok: true,
    patch: {
      service: form.result.service,
      region: form.result.region,
      severity: form.result.severity,
      summary: form.result.summary,
      mttr_min: Math.round(Number(form.result.mttr_min)),
      status: form.result.status,
      opened_at: form.result.opened_at,
    },
  };
}

// ---------------------------------------------------------------------------
// Formatting Helpers
// ---------------------------------------------------------------------------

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
// UI Components
// ---------------------------------------------------------------------------

export function SqliteStudioHeader({ ctx }: { ctx: SqliteStudioContext }) {
  const { backendLabel, showSchema, showCsvPanel } = ctx;
  return (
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
              {backendLabel}
            </span>
          </div>
          <h1 class="mb-1 text-2xl font-bold tracking-tight text-slate-900">
            Live SQLite Query Notebook
          </h1>
          <p class="m-0 text-sm text-slate-600">
            Interactive SQL editor, collapsible schema browser, keyed sortable results, inline Zod
            row editing, CSV import, and zero-JS SVG charts.
          </p>
        </div>
        <div class="flex flex-wrap items-center gap-2">
          <button id="toggle-schema-btn" type="button" phx-click="toggle-schema" class="text-xs">
            {showSchema ? "Hide Schema" : "Show Schema"}
          </button>
          <button
            id="toggle-csv-btn"
            type="button"
            phx-click="toggle-csv"
            class={
              showCsvPanel
                ? "border-brand bg-teal-50 text-xs font-semibold text-brand-dark"
                : "text-xs"
            }>
            {showCsvPanel ? "Close CSV Import" : "Import CSV"}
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
  );
}

export function CsvImportDrawer({
  ctx,
  csvUpload,
}: {
  ctx: SqliteStudioContext;
  csvUpload: UploadConfig;
}) {
  const { tables, activeTable, csvErrors, csvNotice } = ctx;
  const csvConfigErrors = uploadErrors(csvUpload);

  return (
    <section
      id="sqlite-csv-panel"
      class="rounded-2xl border border-brand/30 bg-teal-50/40 p-5 shadow-xs">
      <div class="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 class="mb-0.5 text-base font-semibold text-slate-900">Import CSV into Table</h2>
          <p class="m-0 text-xs text-slate-600">
            Upload a <code>.csv</code> file whose header row matches the target table columns (
            <code>id</code> is optional and auto-assigned).
          </p>
        </div>
        <div class="flex items-center gap-1.5">
          {tables.map((t) => (
            <button
              key={t.name}
              type="button"
              phx-click="select-csv-table"
              phx-value-table={t.name}
              class={
                activeTable === t.name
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
              {activeTable}
            </code>
            <span class="ml-2 text-slate-500">
              (
              {tables
                .find((t) => t.name === activeTable)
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

        {csvErrors.length > 0 ? (
          <div
            id="csv-validation-errors"
            role="alert"
            class="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800">
            <p class="m-0 mb-1 font-semibold">CSV Validation Errors</p>
            <ul class="m-0 list-disc space-y-0.5 pl-4">
              {csvErrors.map((msg) => (
                <li>{msg}</li>
              ))}
            </ul>
          </div>
        ) : null}

        {csvNotice ? (
          <p class="m-0 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-800">
            {csvNotice}
          </p>
        ) : null}

        <div>
          <button id="import-csv-submit" type="submit" class="text-xs">
            Import CSV Rows into {activeTable}
          </button>
        </div>
      </form>
    </section>
  );
}

export function SchemaSidebar({ ctx }: { ctx: SqliteStudioContext }) {
  const { tables, activeTable } = ctx;
  return (
    <aside
      id="sqlite-schema-sidebar"
      class="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
      <div class="flex items-center justify-between border-b border-slate-100 pb-2">
        <h2 class="m-0 text-sm font-semibold text-slate-900">Schema Browser</h2>
        <span class="font-mono text-[11px] text-slate-500">{tables.length} tables</span>
      </div>
      <div class="space-y-3">
        {tables.map((table) => (
          <div
            key={table.name}
            class={
              activeTable === table.name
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
                  <span class="font-mono text-[10px] uppercase text-slate-400">{col.type}</span>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </aside>
  );
}

export function SqlEditorSection({
  ctx,
  csrfToken,
}: {
  ctx: SqliteStudioContext;
  csrfToken?: string;
}) {
  const { queryForm, activePresetId, sqlError, notice } = ctx;
  return (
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
              activePresetId === preset.id
                ? "rounded-full border-brand bg-teal-50 px-3 py-1 text-xs font-semibold text-brand-dark"
                : "rounded-full border-slate-200 bg-slate-50 px-3 py-1 text-xs font-medium text-slate-700 hover:border-brand/50 hover:bg-teal-50/40"
            }>
            {preset.label}
          </button>
        ))}
      </div>

      <Form
        id="sql-editor-form"
        for={queryForm}
        csrfToken={csrfToken}
        phx-change="validate-sql"
        phx-submit="run-sql"
        class="space-y-3">
        <Textarea
          for={queryForm}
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
            Supports SELECT, WHERE, GROUP BY, COUNT/SUM/AVG, ORDER BY, LIMIT, INSERT, UPDATE, DELETE
          </span>
          <button id="run-sql-btn" type="submit">
            Run Query ▸
          </button>
        </div>
      </Form>

      {sqlError ? (
        <div
          id="sql-error-banner"
          role="alert"
          class="mt-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-800">
          <span class="mr-1.5 font-bold uppercase tracking-wide text-rose-700">SQL Error:</span>
          {sqlError}
        </div>
      ) : null}

      {notice ? (
        <div
          id="sql-notice-banner"
          class="mt-3 rounded-xl border border-teal-200 bg-teal-50 px-4 py-2.5 text-xs font-medium text-teal-900">
          {notice}
        </div>
      ) : null}
    </section>
  );
}

export function RowEditDrawer({
  ctx,
  csrfToken,
}: {
  ctx: SqliteStudioContext;
  csrfToken?: string;
}) {
  const { editingTable, editingRowId, serviceForm, deploymentForm, incidentForm } = ctx;
  if (!editingTable || editingRowId === null) return <></>;
  return (
    <section
      id="sqlite-row-edit-drawer"
      class="rounded-2xl border border-brand/40 bg-teal-50/40 p-4 shadow-xs">
      <div class="mb-3 flex items-center justify-between gap-2">
        <h3 class="m-0 text-sm font-semibold text-slate-900">
          Edit Row{" "}
          <code class="rounded bg-white px-1.5 py-0.5 font-mono text-xs text-brand-dark">
            {editingTable}#{String(editingRowId)}
          </code>
        </h3>
        <button type="button" phx-click="cancel-edit-row" class="px-2.5 py-1 text-xs">
          Cancel
        </button>
      </div>

      {editingTable === "services" && serviceForm ? (
        <Form
          id="edit-row-form"
          for={serviceForm}
          csrfToken={csrfToken}
          phx-change="validate-edit-row"
          phx-submit="save-edit-row"
          class="space-y-3">
          <div class="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <Input for={serviceForm} name="name" label="Service Name" />
            <Input for={serviceForm} name="region" label="Region" />
            <Select
              for={serviceForm}
              name="status"
              label="Status"
              options={["healthy", "degraded", "incident"]}
              class="block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/25"
            />
            <Input for={serviceForm} name="requests_per_sec" label="Requests / sec" />
            <Input for={serviceForm} name="p95_ms" label="p95 Latency (ms)" />
            <Input for={serviceForm} name="error_rate_pct" label="Error Rate (%)" />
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

      {editingTable === "deployments" && deploymentForm ? (
        <Form
          id="edit-row-form"
          for={deploymentForm}
          csrfToken={csrfToken}
          phx-change="validate-edit-row"
          phx-submit="save-edit-row"
          class="space-y-3">
          <div class="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <Input for={deploymentForm} name="service" label="Service" />
            <Input for={deploymentForm} name="version" label="Version" />
            <Input for={deploymentForm} name="region" label="Region" />
            <Input for={deploymentForm} name="author" label="Author" />
            <Input for={deploymentForm} name="duration_sec" label="Duration (sec)" />
            <Select
              for={deploymentForm}
              name="status"
              label="Status"
              options={["succeeded", "rolling_back", "failed"]}
              class="block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/25"
            />
            <Input for={deploymentForm} name="deployed_at" label="Deployed At" />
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

      {editingTable === "incidents" && incidentForm ? (
        <Form
          id="edit-row-form"
          for={incidentForm}
          csrfToken={csrfToken}
          phx-change="validate-edit-row"
          phx-submit="save-edit-row"
          class="space-y-3">
          <div class="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <Input for={incidentForm} name="service" label="Service" />
            <Input for={incidentForm} name="region" label="Region" />
            <Select
              for={incidentForm}
              name="severity"
              label="Severity"
              options={["sev1", "sev2", "sev3"]}
              class="block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/25"
            />
            <Input for={incidentForm} name="mttr_min" label="MTTR (min)" />
            <Select
              for={incidentForm}
              name="status"
              label="Status"
              options={["open", "mitigated", "resolved"]}
              class="block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/25"
            />
            <Input for={incidentForm} name="opened_at" label="Opened At" />
          </div>
          <Input for={incidentForm} name="summary" label="Incident Summary" />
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
  );
}

export function QueryResultsTable({
  ctx,
  canEditRows,
}: {
  ctx: SqliteStudioContext;
  canEditRows: boolean;
}) {
  const { columns, rows, durationMs, sortColumn, sortDir, editingRowId } = ctx;
  return (
    <section class="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
      <div class="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-4 py-3">
        <div class="flex items-center gap-2">
          <h2 class="m-0 text-sm font-semibold text-slate-900">Query Results</h2>
          <span
            id="sql-row-count"
            class="rounded-full bg-slate-100 px-2 py-0.5 font-mono text-[11px] font-semibold text-slate-700">
            {rows.length} row{rows.length === 1 ? "" : "s"}
          </span>
          <span class="font-mono text-[11px] text-slate-400">{durationMs} ms</span>
        </div>
        <div class="flex items-center gap-2 text-xs text-slate-500">
          {sortColumn ? (
            <span class="rounded-full bg-teal-50 px-2.5 py-0.5 font-mono text-[11px] font-medium text-brand-dark">
              Sorted: {sortColumn} {sortDir === "asc" ? "↑" : "↓"} (keyed km)
            </span>
          ) : (
            <span class="text-[11px] text-slate-400">
              Click any column header to sort (keyed moves)
            </span>
          )}
        </div>
      </div>

      {rows.length === 0 ? (
        <p class="m-0 px-4 py-8 text-center text-sm text-slate-500">Query returned 0 rows.</p>
      ) : (
        <div class="overflow-x-auto">
          <table id="sql-results-table" class="w-full border-collapse text-left text-xs">
            <thead class="border-b border-slate-200 bg-slate-50">
              <tr>
                {columns.map((col) => {
                  const active = sortColumn === col;
                  return (
                    <th key={col} class="px-3.5 py-2.5 font-mono font-semibold text-slate-700">
                      <button
                        type="button"
                        phx-click="sort-column"
                        phx-value-col={col}
                        class="inline-flex items-center gap-1 border-0 bg-transparent p-0 font-mono text-xs font-semibold text-slate-700 shadow-none hover:bg-transparent hover:text-brand-dark">
                        <span>{col}</span>
                        <span class={active ? "text-brand-dark" : "text-slate-300"}>
                          {active ? (sortDir === "asc" ? "↑" : "↓") : "↕"}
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
              {rows.map((row) => {
                const isEditing =
                  canEditRows &&
                  editingRowId !== null &&
                  String(row.data.id) === String(editingRowId);
                return (
                  <tr
                    key={row.key}
                    data-row-key={row.key}
                    class={isEditing ? "bg-teal-50/60" : "transition hover:bg-slate-50/80"}>
                    {columns.map((col) => {
                      const val = row.data[col];
                      const badgeCls =
                        col === "status" || col === "severity" ? statusBadgeClass(val) : null;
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
  );
}
