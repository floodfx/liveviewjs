import { createLiveView } from "liveviewjs";
import { normalizeBasePath, withBasePath } from "../../galleryBasePath";

export type ServiceCategory = "Core" | "Realtime" | "Storage" | "Auth" | "Edge" | "Analytics";
export type ServiceStatus = "Healthy" | "Degraded" | "Maintenance";
export type SortField =
  | "service"
  | "category"
  | "requestsPerMin"
  | "p95Ms"
  | "uptimePct"
  | "status";
export type SortDirection = "asc" | "desc";

export interface CatalogRow {
  id: string;
  service: string;
  category: ServiceCategory;
  region: string;
  requestsPerMin: number;
  p95Ms: number;
  uptimePct: number;
  status: ServiceStatus;
}

const SERVICE_PREFIXES = [
  "socket-router",
  "diff-engine",
  "presence-mesh",
  "session-vault",
  "upload-relay",
  "stream-broker",
  "edge-cache",
  "token-signer",
  "metrics-ingest",
  "query-planner",
] as const;

const CATEGORIES: readonly ServiceCategory[] = [
  "Core",
  "Realtime",
  "Storage",
  "Auth",
  "Edge",
  "Analytics",
];

const REGIONS = [
  "us-west-2",
  "us-east-1",
  "eu-central-1",
  "eu-west-1",
  "ap-northeast-1",
  "ap-southeast-1",
] as const;
const TIERS = ["alpha", "beta", "canary", "edge", "primary", "replica"] as const;
const STATUSES: readonly ServiceStatus[] = ["Healthy", "Degraded", "Maintenance"];

function buildCatalogRows(): CatalogRow[] {
  const rows: CatalogRow[] = [];
  for (let i = 0; i < 60; i++) {
    const prefix = SERVICE_PREFIXES[i % SERVICE_PREFIXES.length];
    const tier = TIERS[Math.floor(i / SERVICE_PREFIXES.length) % TIERS.length];
    const category = CATEGORIES[(i * 5 + 1) % CATEGORIES.length];
    const region = REGIONS[(i * 7 + 2) % REGIONS.length];
    // Deterministic realistic telemetry metrics
    const requestsPerMin = 1200 + ((i * 1973 + 419) % 48800);
    const p95Ms = 6 + ((i * 37 + 11) % 142);
    const statusIdx = i % 19 === 0 ? 2 : i % 9 === 0 ? 1 : 0;
    const status = STATUSES[statusIdx];
    const uptimeBase = status === "Healthy" ? 99.9 : status === "Degraded" ? 98.4 : 97.1;
    const uptimePct = Number((uptimeBase + ((i * 13) % 9) * 0.01).toFixed(2));

    rows.push({
      id: `svc-${String(i + 1).padStart(2, "0")}`,
      service: `${prefix}-${tier}-${String(i + 1).padStart(2, "0")}`,
      category,
      region,
      requestsPerMin,
      p95Ms,
      uptimePct,
      status,
    });
  }
  return rows;
}

export const TABLE_ROWS_DATASET: readonly CatalogRow[] = buildCatalogRows();

const VALID_SORT_FIELDS: readonly SortField[] = [
  "service",
  "category",
  "requestsPerMin",
  "p95Ms",
  "uptimePct",
  "status",
];
const VALID_PAGE_SIZES = [10, 15, 25, 60] as const;

export interface SortableTableContext {
  query: string;
  category: "All" | ServiceCategory;
  sortBy: SortField;
  sortDir: SortDirection;
  pageSize: number;
  page: number;
}

export type SortableTableEvents =
  | { type: "filter-change"; q?: string; category?: string; pageSize?: string }
  | { type: "sort"; field: SortField }
  | { type: "set-page"; page: string }
  | { type: "reset-filters" };

function buildSearchParams(next: SortableTableContext): URLSearchParams {
  const params = new URLSearchParams();
  if (next.query.trim()) params.set("q", next.query.trim());
  if (next.category !== "All") params.set("category", next.category);
  if (next.sortBy !== "requestsPerMin") params.set("sort", next.sortBy);
  if (next.sortDir !== "desc") params.set("dir", next.sortDir);
  if (next.pageSize !== 10) params.set("pageSize", String(next.pageSize));
  if (next.page > 1) params.set("page", String(next.page));
  return params;
}

function parseCategory(raw: string | null | undefined): "All" | ServiceCategory {
  if (!raw) return "All";
  return CATEGORIES.includes(raw as ServiceCategory) ? (raw as ServiceCategory) : "All";
}

function parseSortField(raw: string | null | undefined): SortField {
  return VALID_SORT_FIELDS.includes(raw as SortField) ? (raw as SortField) : "requestsPerMin";
}

function parsePageSize(raw: string | null | undefined): number {
  const parsed = Number.parseInt(raw ?? "", 10);
  return (VALID_PAGE_SIZES as readonly number[]).includes(parsed) ? parsed : 10;
}

function filterAndSortRows(ctx: SortableTableContext): CatalogRow[] {
  const needle = ctx.query.trim().toLowerCase();
  const filtered = TABLE_ROWS_DATASET.filter((row) => {
    if (ctx.category !== "All" && row.category !== ctx.category) return false;
    if (!needle) return true;
    return (
      row.service.toLowerCase().includes(needle) ||
      row.region.toLowerCase().includes(needle) ||
      row.category.toLowerCase().includes(needle) ||
      row.status.toLowerCase().includes(needle)
    );
  });

  const dirMul = ctx.sortDir === "asc" ? 1 : -1;
  return [...filtered].sort((a, b) => {
    const field = ctx.sortBy;
    const av = a[field];
    const bv = b[field];
    if (typeof av === "number" && typeof bv === "number") {
      return (av - bv) * dirMul || a.id.localeCompare(b.id);
    }
    return String(av).localeCompare(String(bv)) * dirMul || a.id.localeCompare(b.id);
  });
}

function statusPillClass(status: ServiceStatus): string {
  if (status === "Healthy") {
    return "border-emerald-200 bg-emerald-50 text-emerald-800";
  }
  if (status === "Degraded") {
    return "border-amber-200 bg-amber-50 text-amber-800";
  }
  return "border-slate-200 bg-slate-100 text-slate-600";
}

export function createTsxSortableTableLiveView(basePath: string = "") {
  const normalizedBase = normalizeBasePath(basePath);
  const tablePath = withBasePath(normalizedBase, "/table");

  return createLiveView<SortableTableContext, SortableTableEvents>({
    mount(socket) {
      socket.assign({
        query: "",
        category: "All",
        sortBy: "requestsPerMin",
        sortDir: "desc",
        pageSize: 10,
        page: 1,
      });
    },
    handleParams(url, socket) {
      const query = url.searchParams.get("q") ?? "";
      const category = parseCategory(url.searchParams.get("category"));
      const sortBy = parseSortField(url.searchParams.get("sort"));
      const sortDir: SortDirection = url.searchParams.get("dir") === "asc" ? "asc" : "desc";
      const pageSize = parsePageSize(url.searchParams.get("pageSize"));
      const rawPage = Number.parseInt(url.searchParams.get("page") ?? "1", 10);
      const page = Number.isFinite(rawPage) && rawPage >= 1 ? rawPage : 1;

      socket.assign({ query, category, sortBy, sortDir, pageSize, page });
    },
    async handleEvent(event, socket) {
      const ctx = socket.context;
      switch (event.type) {
        case "filter-change": {
          const next: SortableTableContext = {
            ...ctx,
            query: typeof event.q === "string" ? event.q : ctx.query,
            category:
              typeof event.category === "string" ? parseCategory(event.category) : ctx.category,
            pageSize:
              typeof event.pageSize === "string" ? parsePageSize(event.pageSize) : ctx.pageSize,
            page: 1,
          };
          socket.assign(next);
          await socket.pushPatch(tablePath, buildSearchParams(next), true);
          break;
        }
        case "sort": {
          if (!VALID_SORT_FIELDS.includes(event.field)) return;
          const sortDir: SortDirection =
            ctx.sortBy === event.field ? (ctx.sortDir === "asc" ? "desc" : "asc") : "asc";
          const next: SortableTableContext = {
            ...ctx,
            sortBy: event.field,
            sortDir,
            page: 1,
          };
          socket.assign(next);
          await socket.pushPatch(tablePath, buildSearchParams(next));
          break;
        }
        case "set-page": {
          const parsed = Number.parseInt(event.page, 10);
          if (!Number.isFinite(parsed) || parsed < 1) return;
          const next: SortableTableContext = { ...ctx, page: parsed };
          socket.assign(next);
          await socket.pushPatch(tablePath, buildSearchParams(next));
          break;
        }
        case "reset-filters": {
          const next: SortableTableContext = {
            query: "",
            category: "All",
            sortBy: "requestsPerMin",
            sortDir: "desc",
            pageSize: 10,
            page: 1,
          };
          socket.assign(next);
          await socket.pushPatch(tablePath, buildSearchParams(next));
          break;
        }
      }
    },
    render(ctx) {
      const sorted = filterAndSortRows(ctx);
      const totalRows = sorted.length;
      const totalPages = Math.max(1, Math.ceil(totalRows / ctx.pageSize));
      const currentPage = Math.min(ctx.page, totalPages);
      const startIndex = (currentPage - 1) * ctx.pageSize;
      const pageRows = sorted.slice(startIndex, startIndex + ctx.pageSize);
      const showingFrom = totalRows === 0 ? 0 : startIndex + 1;
      const showingTo = startIndex + pageRows.length;

      const qs = buildSearchParams({ ...ctx, page: currentPage }).toString();
      const hasActiveFilters =
        ctx.query.trim().length > 0 ||
        ctx.category !== "All" ||
        ctx.sortBy !== "requestsPerMin" ||
        ctx.sortDir !== "desc" ||
        ctx.pageSize !== 10 ||
        currentPage > 1;

      const columns: ReadonlyArray<{ field: SortField; label: string; align?: "right" }> = [
        { field: "service", label: "Service" },
        { field: "category", label: "Category" },
        { field: "requestsPerMin", label: "Req / min", align: "right" },
        { field: "p95Ms", label: "p95 Latency", align: "right" },
        { field: "uptimePct", label: "Uptime", align: "right" },
        { field: "status", label: "Status" },
      ];

      const pageNumbers = Array.from({ length: totalPages }, (_, idx) => idx + 1);

      return (
        <section
          id="tsx-sortable-table"
          className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h1 className="mb-1">Sortable &amp; Paginated Table</h1>
              <p className="m-0 text-sm text-slate-600">
                {TABLE_ROWS_DATASET.length} services synced to the URL via{" "}
                <code className="text-xs">pushPatch</code> with{" "}
                <code className="text-xs">key=&#123;row.id&#125;</code> keyed-move diffing on sort.
              </p>
            </div>
            <span
              id="table-url-preview"
              className="inline-flex items-center rounded-full border border-slate-200 bg-slate-50 px-3 py-1 font-mono text-xs text-slate-600">
              {qs ? `/table?${qs}` : "/table"}
            </span>
          </div>

          <form
            id="table-controls-form"
            phx-change="filter-change"
            className="mt-5 grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4 sm:grid-cols-12">
            <div className="sm:col-span-5">
              <label htmlFor="table-search-input">Search services or regions</label>
              <input
                id="table-search-input"
                type="text"
                name="q"
                value={ctx.query}
                phx-debounce="150"
                placeholder="e.g. socket-router, eu-central-1, Degraded..."
                autocomplete="off"
              />
            </div>

            <div className="sm:col-span-3">
              <label htmlFor="table-category-select">Category</label>
              <select
                id="table-category-select"
                name="category"
                className="block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 shadow-xs focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/25">
                <option value="All" selected={ctx.category === "All"}>
                  All categories
                </option>
                {CATEGORIES.map((cat) => (
                  <option key={cat} value={cat} selected={ctx.category === cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>

            <div className="sm:col-span-2">
              <label htmlFor="table-pagesize-select">Rows / page</label>
              <select
                id="table-pagesize-select"
                name="pageSize"
                className="block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 shadow-xs focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/25">
                {VALID_PAGE_SIZES.map((size) => (
                  <option key={size} value={size} selected={ctx.pageSize === size}>
                    {size} rows
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-end sm:col-span-2">
              <button
                id="table-reset-btn"
                type="button"
                phx-click="reset-filters"
                disabled={!hasActiveFilters}
                className={
                  hasActiveFilters
                    ? "w-full py-2 text-xs font-semibold text-brand-dark hover:border-brand"
                    : "w-full cursor-not-allowed py-2 text-xs opacity-50"
                }>
                Reset
              </button>
            </div>
          </form>

          <div className="mt-4 overflow-x-auto rounded-xl border border-slate-200">
            <table className="w-full border-collapse text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold tracking-wide text-slate-600 uppercase">
                <tr>
                  {columns.map((col) => {
                    const isSorted = ctx.sortBy === col.field;
                    const arrow = isSorted ? (ctx.sortDir === "asc" ? "↑" : "↓") : "↕";
                    return (
                      <th
                        key={col.field}
                        scope="col"
                        className={col.align === "right" ? "px-4 py-3 text-right" : "px-4 py-3"}>
                        <button
                          id={`sort-${col.field}`}
                          type="button"
                          phx-click="sort"
                          phx-value-field={col.field}
                          className={
                            isSorted
                              ? "inline-flex items-center gap-1 border-0 bg-transparent p-0 text-xs font-bold tracking-wide text-brand-dark uppercase shadow-none hover:bg-transparent"
                              : "inline-flex items-center gap-1 border-0 bg-transparent p-0 text-xs font-semibold tracking-wide text-slate-600 uppercase shadow-none hover:bg-transparent hover:text-slate-900"
                          }>
                          <span>{col.label}</span>
                          <span className="font-mono text-[11px]">{arrow}</span>
                        </button>
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody id="sortable-table-body" className="divide-y divide-slate-100 bg-white">
                {pageRows.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-8 text-center text-sm text-slate-500">
                      No services matched your current filter criteria.
                    </td>
                  </tr>
                ) : (
                  pageRows.map((row) => (
                    <tr key={row.id} id={row.id} className="transition hover:bg-slate-50/80">
                      <td className="px-4 py-2.5">
                        <div className="font-mono text-xs font-semibold text-slate-900">
                          {row.service}
                        </div>
                        <div className="text-[11px] text-slate-500">{row.region}</div>
                      </td>
                      <td className="px-4 py-2.5">
                        <span className="rounded-md bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700">
                          {row.category}
                        </span>
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono text-xs text-slate-800">
                        {row.requestsPerMin.toLocaleString("en-US")}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono text-xs text-slate-800">
                        {row.p95Ms} ms
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono text-xs text-slate-800">
                        {row.uptimePct.toFixed(2)}%
                      </td>
                      <td className="px-4 py-2.5">
                        <span
                          className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${statusPillClass(
                            row.status
                          )}`}>
                          {row.status}
                        </span>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-600">
            <span id="table-showing-summary" className="font-mono">
              Showing {showingFrom}–{showingTo} of {totalRows} services (page {currentPage} of{" "}
              {totalPages})
            </span>

            <nav aria-label="Table pagination" className="flex flex-wrap items-center gap-1.5">
              <button
                id="page-prev-btn"
                type="button"
                phx-click="set-page"
                phx-value-page={Math.max(1, currentPage - 1)}
                disabled={currentPage <= 1}
                className={
                  currentPage <= 1
                    ? "cursor-not-allowed px-2.5 py-1 text-xs opacity-50"
                    : "px-2.5 py-1 text-xs"
                }>
                Prev
              </button>
              {pageNumbers.map((pageNum) => (
                <button
                  key={pageNum}
                  type="button"
                  phx-click="set-page"
                  phx-value-page={pageNum}
                  aria-current={pageNum === currentPage ? "page" : undefined}
                  className={
                    pageNum === currentPage
                      ? "border-brand bg-brand px-2.5 py-1 font-mono text-xs font-semibold text-white hover:border-brand-dark hover:bg-brand-dark"
                      : "px-2.5 py-1 font-mono text-xs"
                  }>
                  {pageNum}
                </button>
              ))}
              <button
                id="page-next-btn"
                type="button"
                phx-click="set-page"
                phx-value-page={Math.min(totalPages, currentPage + 1)}
                disabled={currentPage >= totalPages}
                className={
                  currentPage >= totalPages
                    ? "cursor-not-allowed px-2.5 py-1 text-xs opacity-50"
                    : "px-2.5 py-1 text-xs"
                }>
                Next
              </button>
            </nav>
          </div>
        </section>
      );
    },
  });
}

export const tsxSortableTableLiveView = createTsxSortableTableLiveView();
