export interface PlaygroundTemplate {
  id: string;
  label: string;
  badge: string;
  description: string;
  code: string;
}

export const PLAYGROUND_TEMPLATES: readonly PlaygroundTemplate[] = [
  {
    id: "counter",
    label: "Counter",
    badge: "Reactive State",
    description: "Minimal server-rendered counter with phx-click events and tiny static-hoisted diffs.",
    code: `import { createLiveView } from "liveviewjs";

interface CounterContext {
  count: number;
  history: number[];
}

type CounterEvents =
  | { type: "step"; delta?: string }
  | { type: "reset" };

export default createLiveView<CounterContext, CounterEvents>({
  mount(socket) {
    socket.assign({ count: 0, history: [0] });
  },

  handleEvent(event, socket) {
    if (event.type === "step") {
      const delta = Number.parseInt(event.delta ?? "1", 10);
      const next = socket.context.count + delta;
      socket.assign({
        count: next,
        history: [...socket.context.history.slice(-7), next],
      });
    } else if (event.type === "reset") {
      socket.assign({ count: 0, history: [0] });
    }
  },

  render(ctx) {
    return (
      <main className="pg-card mx-auto max-w-lg rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="flex items-center justify-between gap-2">
          <h1 className="m-0 text-xl font-bold text-slate-900 pg-text">
            LiveViewJS Playground
          </h1>
          <span className="shrink-0 whitespace-nowrap rounded-full border border-teal-500/30 bg-teal-500/10 px-2.5 py-0.5 text-xs font-semibold text-teal-600">
            Zero-Host WASM
          </span>
        </div>

        <p className="mt-2 text-sm text-slate-600 pg-muted">
          Click a button below and watch the tiny JSON diff update in the Wire Telemetry bar.
        </p>

        <div className="pg-subtle my-5 flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-5 py-4">
          <span className="text-xs font-semibold uppercase tracking-wider text-slate-500 pg-muted">
            Current Count
          </span>
          <output
            id="count"
            className="font-mono text-4xl font-bold tabular-nums text-teal-600"
          >
            {ctx.count}
          </output>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            phx-click="step"
            phx-value-delta="-1"
            className="pg-btn rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-800 hover:border-teal-500"
          >
            -1
          </button>
          <button
            type="button"
            phx-click="step"
            phx-value-delta="1"
            className="rounded-lg border border-teal-600 bg-teal-600 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-500"
          >
            +1
          </button>
          <button
            type="button"
            phx-click="step"
            phx-value-delta="5"
            className="pg-btn rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-800 hover:border-teal-500"
          >
            +5
          </button>
          <button
            type="button"
            phx-click="reset"
            className="pg-btn ml-auto rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-600 hover:border-rose-400"
          >
            Reset
          </button>
        </div>

        <div className="mt-5">
          <div className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-500 pg-muted">
            Recent History
          </div>
          <ul className="m-0 flex list-none flex-wrap gap-1.5 p-0">
            {ctx.history.map((value, idx) => (
              <li
                key={idx}
                className="pg-subtle rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 font-mono text-xs font-semibold text-slate-700 pg-text"
              >
                {value}
              </li>
            ))}
          </ul>
        </div>
      </main>
    );
  },
});
`,
  },
  {
    id: "checklist",
    label: "Checklist (CRUD)",
    badge: "Keyed CRUD",
    description: "Add, toggle, filter, and delete tasks with keyed list diffing and zero client state.",
    code: `import { createLiveView } from "liveviewjs";

interface TaskItem {
  id: string;
  title: string;
  done: boolean;
}

type FilterMode = "all" | "active" | "done";

interface ChecklistContext {
  items: TaskItem[];
  filter: FilterMode;
  nextId: number;
}

type ChecklistEvents =
  | { type: "add"; title?: string }
  | { type: "toggle"; id: string }
  | { type: "delete"; id: string }
  | { type: "filter"; mode: FilterMode }
  | { type: "clear-done" };

export default createLiveView<ChecklistContext, ChecklistEvents>({
  mount(socket) {
    socket.assign({
      filter: "all",
      nextId: 4,
      items: [
        { id: "t-1", title: "Compile TSX live with esbuild-wasm", done: true },
        { id: "t-2", title: "Stream static-hoisted diffs over MessagePort", done: false },
        { id: "t-3", title: "Share a snippet via compressed URL hash", done: false },
      ],
    });
  },

  handleEvent(event, socket) {
    const { items, nextId } = socket.context;
    switch (event.type) {
      case "add": {
        const title = (event.title ?? "").trim();
        if (!title) return;
        socket.assign({
          items: [{ id: \`t-\${nextId}\`, title, done: false }, ...items],
          nextId: nextId + 1,
        });
        break;
      }
      case "toggle":
        socket.assign({
          items: items.map((item) =>
            item.id === event.id ? { ...item, done: !item.done } : item
          ),
        });
        break;
      case "delete":
        socket.assign({
          items: items.filter((item) => item.id !== event.id),
        });
        break;
      case "filter":
        socket.assign({ filter: event.mode });
        break;
      case "clear-done":
        socket.assign({ items: items.filter((item) => !item.done) });
        break;
    }
  },

  render(ctx) {
    const visible = ctx.items.filter((item) => {
      if (ctx.filter === "active") return !item.done;
      if (ctx.filter === "done") return item.done;
      return true;
    });
    const remaining = ctx.items.filter((i) => !i.done).length;
    const completed = ctx.items.length - remaining;

    return (
      <main className="pg-card mx-auto max-w-lg rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="flex items-center justify-between gap-2">
          <h1 className="m-0 text-xl font-bold text-slate-900 pg-text">Checklist</h1>
          <span className="font-mono text-xs font-semibold text-teal-600">
            {remaining} open · {completed} done
          </span>
        </div>

        <form phx-submit="add" className="mt-4 flex gap-2">
          <input
            type="text"
            name="title"
            placeholder="Add a task and press Enter..."
            autoComplete="off"
            className="pg-input flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
          />
          <button
            type="submit"
            className="rounded-lg border border-teal-600 bg-teal-600 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-500"
          >
            Add
          </button>
        </form>

        <div className="mt-4 flex items-center justify-between gap-2">
          <div className="flex gap-1.5">
            {(["all", "active", "done"] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                phx-click="filter"
                phx-value-mode={mode}
                className={
                  ctx.filter === mode
                    ? "rounded-md border border-teal-600 bg-teal-600 px-2.5 py-1 text-xs font-semibold capitalize text-white"
                    : "pg-btn rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium capitalize text-slate-600"
                }
              >
                {mode}
              </button>
            ))}
          </div>
          {completed > 0 && (
            <button
              type="button"
              phx-click="clear-done"
              className="border-0 bg-transparent text-xs font-medium text-rose-500 hover:underline"
            >
              Clear completed
            </button>
          )}
        </div>

        <ul className="pg-divide mt-4 divide-y divide-slate-100 p-0 list-none">
          {visible.length === 0 ? (
            <li className="py-6 text-center text-sm text-slate-400">
              No tasks in this view.
            </li>
          ) : (
            visible.map((item) => (
              <li
                key={item.id}
                className="flex items-center justify-between gap-3 py-2.5"
              >
                <button
                  type="button"
                  phx-click="toggle"
                  phx-value-id={item.id}
                  className="flex flex-1 items-center gap-2.5 border-0 bg-transparent p-0 text-left text-sm"
                >
                  <span
                    className={
                      item.done
                        ? "inline-flex h-5 w-5 items-center justify-center rounded border border-teal-600 bg-teal-600 text-xs font-bold text-white"
                        : "pg-input inline-flex h-5 w-5 items-center justify-center rounded border border-slate-300 bg-white text-xs"
                    }
                  >
                    {item.done ? "✓" : ""}
                  </span>
                  <span
                    className={
                      item.done
                        ? "text-slate-400 line-through"
                        : "font-medium text-slate-800 pg-text"
                    }
                  >
                    {item.title}
                  </span>
                </button>
                <button
                  type="button"
                  phx-click="delete"
                  phx-value-id={item.id}
                  aria-label={\`Delete \${item.title}\`}
                  className="rounded border-0 bg-transparent px-2 py-1 text-xs font-semibold text-slate-400 hover:text-rose-500"
                >
                  ✕
                </button>
              </li>
            ))
          )}
        </ul>
      </main>
    );
  },
});
`,
  },
  {
    id: "sortable-table",
    label: "Sortable Keyed Table",
    badge: "km Keyed Moves",
    description: "Click column headers to sort rows and inspect km keyed-move patches in Wire Telemetry.",
    code: `import { createLiveView } from "liveviewjs";

interface ServiceRow {
  id: string;
  service: string;
  region: string;
  reqPerMin: number;
  p95Ms: number;
  status: "Healthy" | "Degraded";
}

type SortKey = "service" | "reqPerMin" | "p95Ms";

interface TableContext {
  query: string;
  sortBy: SortKey;
  sortDir: "asc" | "desc";
}

type TableEvents =
  | { type: "sort"; field: SortKey }
  | { type: "filter"; q?: string };

const SERVICES: readonly ServiceRow[] = [
  { id: "svc-1", service: "socket-router", region: "us-west-2", reqPerMin: 42800, p95Ms: 8, status: "Healthy" },
  { id: "svc-2", service: "diff-engine", region: "us-east-1", reqPerMin: 51200, p95Ms: 6, status: "Healthy" },
  { id: "svc-3", service: "presence-mesh", region: "eu-central-1", reqPerMin: 29400, p95Ms: 14, status: "Healthy" },
  { id: "svc-4", service: "upload-relay", region: "ap-northeast-1", reqPerMin: 18600, p95Ms: 41, status: "Degraded" },
  { id: "svc-5", service: "session-vault", region: "eu-west-1", reqPerMin: 36900, p95Ms: 11, status: "Healthy" },
  { id: "svc-6", service: "stream-broker", region: "us-west-2", reqPerMin: 47100, p95Ms: 9, status: "Healthy" },
];

export default createLiveView<TableContext, TableEvents>({
  mount(socket) {
    socket.assign({ query: "", sortBy: "reqPerMin", sortDir: "desc" });
  },

  handleEvent(event, socket) {
    if (event.type === "filter") {
      socket.assign({ query: event.q ?? "" });
    } else if (event.type === "sort") {
      const same = socket.context.sortBy === event.field;
      socket.assign({
        sortBy: event.field,
        sortDir: same && socket.context.sortDir === "asc" ? "desc" : "asc",
      });
    }
  },

  render(ctx) {
    const q = ctx.query.trim().toLowerCase();
    const mul = ctx.sortDir === "asc" ? 1 : -1;
    const rows = SERVICES.filter(
      (r) => !q || r.service.includes(q) || r.region.includes(q)
    ).sort((a, b) => {
      const av = a[ctx.sortBy];
      const bv = b[ctx.sortBy];
      return typeof av === "number" && typeof bv === "number"
        ? (av - bv) * mul
        : String(av).localeCompare(String(bv)) * mul;
    });

    const arrow = (field: SortKey) =>
      ctx.sortBy === field ? (ctx.sortDir === "asc" ? "↑" : "↓") : "↕";

    return (
      <section className="pg-card mx-auto max-w-2xl rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h1 className="m-0 text-lg font-bold text-slate-900 pg-text">
              Sortable Keyed Table
            </h1>
            <p className="m-0 mt-0.5 text-xs text-slate-500 pg-muted">
              Rows use <code>key=&#123;row.id&#125;</code> — click any column header to emit a compact <code>km</code> move diff.
            </p>
          </div>
          <form phx-change="filter" className="w-48">
            <input
              type="search"
              name="q"
              value={ctx.query}
              placeholder="Filter service..."
              className="pg-input rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
            />
          </form>
        </div>

        <div className="mt-4 overflow-x-auto rounded-xl border border-slate-200 pg-subtle">
          <table className="w-full border-collapse text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 pg-subtle text-[11px] uppercase text-slate-500">
              <tr>
                <th className="px-3 py-2.5">
                  <button
                    id="sort-service"
                    type="button"
                    phx-click="sort"
                    phx-value-field="service"
                    className="border-0 bg-transparent p-0 font-bold uppercase text-inherit"
                  >
                    Service {arrow("service")}
                  </button>
                </th>
                <th className="px-3 py-2.5 text-right">
                  <button
                    id="sort-reqPerMin"
                    type="button"
                    phx-click="sort"
                    phx-value-field="reqPerMin"
                    className="border-0 bg-transparent p-0 font-bold uppercase text-inherit"
                  >
                    Req/min {arrow("reqPerMin")}
                  </button>
                </th>
                <th className="px-3 py-2.5 text-right">
                  <button
                    id="sort-p95Ms"
                    type="button"
                    phx-click="sort"
                    phx-value-field="p95Ms"
                    className="border-0 bg-transparent p-0 font-bold uppercase text-inherit"
                  >
                    p95 {arrow("p95Ms")}
                  </button>
                </th>
                <th className="px-3 py-2.5">Status</th>
              </tr>
            </thead>
            <tbody className="pg-divide divide-y divide-slate-100">
              {rows.map((row) => (
                <tr key={row.id} id={row.id} className="pg-row-hover">
                  <td className="px-3 py-2.5">
                    <div className="font-mono font-semibold text-slate-900 pg-text">
                      {row.service}
                    </div>
                    <div className="text-[11px] text-slate-500 pg-muted">{row.region}</div>
                  </td>
                  <td className="px-3 py-2.5 text-right font-mono tabular-nums pg-text">
                    {row.reqPerMin.toLocaleString("en-US")}
                  </td>
                  <td className="px-3 py-2.5 text-right font-mono tabular-nums pg-text">
                    {row.p95Ms} ms
                  </td>
                  <td className="px-3 py-2.5">
                    <span
                      className={
                        row.status === "Healthy"
                          ? "rounded-full bg-emerald-500/15 px-2 py-0.5 text-[11px] font-semibold text-emerald-600"
                          : "rounded-full bg-amber-500/15 px-2 py-0.5 text-[11px] font-semibold text-amber-600"
                      }
                    >
                      {row.status}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    );
  },
});
`,
  },
  {
    id: "svg-chart",
    label: "Live SVG Chart",
    badge: "Server SVG",
    description: "Interactive server-rendered SVG sparkline & bar chart with zero client charting library.",
    code: `import { createLiveView } from "liveviewjs";

type MetricKey = "traffic" | "latency" | "conversions";

interface ChartContext {
  metric: MetricKey;
  mode: "bars" | "line";
  series: Record<MetricKey, number[]>;
  selectedIndex: number | null;
}

type ChartEvents =
  | { type: "select-metric"; metric: MetricKey }
  | { type: "toggle-mode" }
  | { type: "add-sample" }
  | { type: "randomize" }
  | { type: "select-point"; index: string };

const LABELS: Record<MetricKey, { title: string; unit: string }> = {
  traffic: { title: "Edge Requests / sec", unit: "req/s" },
  latency: { title: "p95 Diff Latency", unit: "µs" },
  conversions: { title: "Live Checkouts", unit: "orders" },
};

export default createLiveView<ChartContext, ChartEvents>({
  mount(socket) {
    socket.assign({
      metric: "traffic",
      mode: "bars",
      selectedIndex: null,
      series: {
        traffic: [38, 52, 46, 68, 61, 79, 74, 92, 85, 96],
        latency: [18, 15, 19, 12, 11, 14, 9, 10, 8, 7],
        conversions: [14, 21, 19, 28, 33, 31, 42, 47, 51, 58],
      },
    });
  },

  handleEvent(event, socket) {
    const { metric, mode, series } = socket.context;
    const current = series[metric];
    switch (event.type) {
      case "select-metric":
        socket.assign({ metric: event.metric, selectedIndex: null });
        break;
      case "toggle-mode":
        socket.assign({ mode: mode === "bars" ? "line" : "bars" });
        break;
      case "add-sample": {
        const last = current[current.length - 1] ?? 40;
        const delta = Math.round((Math.random() - 0.45) * 24);
        const nextVal = Math.max(6, Math.min(100, last + delta));
        const nextArr = [...current.slice(-11), nextVal];
        socket.assign({
          series: { ...series, [metric]: nextArr },
          selectedIndex: nextArr.length - 1,
        });
        break;
      }
      case "randomize": {
        const nextArr = current.map(() => 12 + Math.floor(Math.random() * 84));
        socket.assign({
          series: { ...series, [metric]: nextArr },
          selectedIndex: null,
        });
        break;
      }
      case "select-point":
        socket.assign({ selectedIndex: Number.parseInt(event.index, 10) });
        break;
    }
  },

  render(ctx) {
    const values = ctx.series[ctx.metric];
    const meta = LABELS[ctx.metric];
    const maxVal = Math.max(...values, 10);
    const avg = Math.round(values.reduce((sum, v) => sum + v, 0) / values.length);
    const peak = Math.max(...values);
    const width = 440;
    const height = 160;
    const padX = 16;
    const padY = 16;
    const stepX = (width - padX * 2) / Math.max(1, values.length - 1);

    const points = values.map((v, i) => {
      const x = padX + i * stepX;
      const y = height - padY - (v / maxVal) * (height - padY * 2);
      return { x: Number(x.toFixed(1)), y: Number(y.toFixed(1)), value: v, index: i };
    });

    const polyline = points.map((p) => \`\${p.x},\${p.y}\`).join(" ");
    const areaPath = \`M \${padX},\${height - padY} L \${polyline} L \${points[points.length - 1].x},\${height - padY} Z\`;
    const barW = Math.max(12, Math.floor((width - padX * 2) / values.length) - 8);

    return (
      <section className="pg-card mx-auto max-w-xl rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h1 className="m-0 text-lg font-bold text-slate-900 pg-text">
              {meta.title}
            </h1>
            <p className="m-0 mt-0.5 text-xs text-slate-500 pg-muted">
              100% server-rendered SVG · avg <strong>{avg} {meta.unit}</strong> · peak <strong>{peak} {meta.unit}</strong>
            </p>
          </div>
          <div className="flex gap-1">
            {(["traffic", "latency", "conversions"] as const).map((key) => (
              <button
                key={key}
                type="button"
                phx-click="select-metric"
                phx-value-metric={key}
                className={
                  ctx.metric === key
                    ? "rounded-md border border-teal-600 bg-teal-600 px-2.5 py-1 text-xs font-semibold capitalize text-white"
                    : "pg-btn rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium capitalize text-slate-600"
                }
              >
                {key}
              </button>
            ))}
          </div>
        </div>

        <div className="pg-subtle mt-4 rounded-xl border border-slate-200 bg-slate-50 p-3">
          <svg
            id="live-svg-chart"
            viewBox={\`0 0 \${width} \${height}\`}
            className="h-44 w-full overflow-visible"
            role="img"
            aria-label={meta.title}
          >
            <line x1={padX} y1={height - padY} x2={width - padX} y2={height - padY} stroke="#94a3b8" strokeOpacity="0.3" />
            <line x1={padX} y1={height / 2} x2={width - padX} y2={height / 2} stroke="#94a3b8" strokeOpacity="0.2" strokeDasharray="4 4" />

            {ctx.mode === "bars" ? (
              points.map((p) => {
                const barH = Math.max(4, height - padY - p.y);
                const selected = ctx.selectedIndex === p.index;
                return (
                  <rect
                    key={p.index}
                    x={p.x - barW / 2}
                    y={p.y}
                    width={barW}
                    height={barH}
                    rx="4"
                    fill={selected ? "#22d3ee" : "#0cafba"}
                    fillOpacity={selected ? "1" : "0.85"}
                    phx-click="select-point"
                    phx-value-index={p.index}
                    style="cursor:pointer"
                  />
                );
              })
            ) : (
              <>
                <path d={areaPath} fill="#0cafba" fillOpacity="0.16" />
                <polyline
                  points={polyline}
                  fill="none"
                  stroke="#0cafba"
                  strokeWidth="3"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                {points.map((p) => (
                  <circle
                    key={p.index}
                    cx={p.x}
                    cy={p.y}
                    r={ctx.selectedIndex === p.index ? "6" : "4"}
                    fill={ctx.selectedIndex === p.index ? "#22d3ee" : "#09909a"}
                    stroke="#ffffff"
                    strokeWidth="2"
                    phx-click="select-point"
                    phx-value-index={p.index}
                    style="cursor:pointer"
                  />
                ))}
              </>
            )}
          </svg>
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-2">
          <button
            type="button"
            phx-click="add-sample"
            className="rounded-lg border border-teal-600 bg-teal-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-teal-500"
          >
            + Add Sample
          </button>
          <button
            type="button"
            phx-click="randomize"
            className="pg-btn rounded-lg border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-semibold text-slate-700"
          >
            Randomize
          </button>
          <button
            type="button"
            phx-click="toggle-mode"
            className="pg-btn rounded-lg border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-semibold text-slate-700"
          >
            Switch to {ctx.mode === "bars" ? "Sparkline" : "Bars"}
          </button>
          {ctx.selectedIndex !== null && values[ctx.selectedIndex] !== undefined && (
            <span className="ml-auto font-mono text-xs font-semibold text-teal-600">
              Sample #{ctx.selectedIndex + 1}: {values[ctx.selectedIndex]} {meta.unit}
            </span>
          )}
        </div>
      </section>
    );
  },
});
`,
  },
  {
    id: "form-validation",
    label: "Form Validation",
    badge: "Zod + Changeset",
    description: "Server-validated Zod form with phx-change live validation, recovery, and typed submissions.",
    code: `import { createFormFactory, createLiveView, Form, Input, type LiveForm } from "liveviewjs";
import { z } from "zod";

const signupSchema = z.object({
  name: z.string().min(2, "Name must be at least 2 characters"),
  email: z.string().email("Please enter a valid email address"),
  role: z.string().min(2, "Role is required"),
});

type Signup = z.infer<typeof signupSchema>;

const signupForm = createFormFactory(signupSchema, { as: "signup" });

interface FormContext {
  form: LiveForm<Signup>;
  submissions: Signup[];
}

type FormEvents =
  | { type: "validate"; signup?: Record<string, unknown> }
  | { type: "save"; signup?: Record<string, unknown> };

export default createLiveView<FormContext, FormEvents>({
  mount(socket) {
    socket.assign({
      form: signupForm.empty(),
      submissions: [],
    });
  },

  handleEvent(event, socket) {
    if (event.type === "validate") {
      socket.assign({ form: signupForm.validate(event) });
    } else if (event.type === "save") {
      const form = signupForm.submit(event);
      if (form.result) {
        socket.assign({
          form: signupForm.empty(),
          submissions: [form.result, ...socket.context.submissions],
        });
      } else {
        socket.assign({ form });
      }
    }
  },

  render(ctx, meta) {
    return (
      <main className="pg-card mx-auto max-w-lg rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <h1 className="m-0 text-xl font-bold text-slate-900 pg-text">
          Zod Form Validation
        </h1>
        <p className="mt-1 mb-5 text-sm text-slate-600 pg-muted">
          Type into the fields to trigger real-time server validation over WebSockets.
        </p>

        <Form
          id="signup-form"
          for={ctx.form}
          csrfToken={meta.csrfToken}
          novalidate
          phx-change="validate"
          phx-auto-recover="validate"
          phx-submit="save"
          className="flex flex-col gap-3.5"
        >
          <Input for={ctx.form} name="name" label="Full Name" placeholder="Ada Lovelace" />
          <Input for={ctx.form} name="email" type="email" label="Work Email" placeholder="ada@analytical.io" />
          <Input for={ctx.form} name="role" label="Role" placeholder="Staff Engineer" />

          <div className="pt-1">
            <button
              type="submit"
              className="rounded-lg border border-teal-600 bg-teal-600 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-500"
            >
              Create Account
            </button>
          </div>
        </Form>

        {ctx.submissions.length > 0 && (
          <div className="mt-5">
            <div className="mb-2 text-xs font-semibold uppercase tracking-wider text-teal-600">
              Saved Submissions ({ctx.submissions.length})
            </div>
            <ul className="m-0 flex list-none flex-col gap-2 p-0">
              {ctx.submissions.map((entry, idx) => (
                <li
                  key={idx}
                  className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-700"
                >
                  <strong>{entry.name}</strong> · {entry.email} ({entry.role})
                </li>
              ))}
            </ul>
          </div>
        )}
      </main>
    );
  },
});
`,
  },
];

export const DEFAULT_TEMPLATE = PLAYGROUND_TEMPLATES[0];

export function findTemplateById(id: string | null | undefined): PlaygroundTemplate | undefined {
  if (!id) return undefined;
  return PLAYGROUND_TEMPLATES.find((t) => t.id === id);
}
