import type { LiveViewFC } from "liveviewjs";
import { TOP_WIKIS_LIMIT } from "./stream";
import type { WikiCountEntry } from "./types";

function buildSparklineGeometry(buckets: number[]) {
  const width = 600;
  const height = 152;
  const padLeft = 36;
  const padRight = 14;
  const padTop = 14;
  const padBottom = 24;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const maxVal = Math.max(5, ...buckets);
  const niceMax = Math.ceil(maxVal / 5) * 5;
  const stepX = buckets.length > 1 ? plotW / (buckets.length - 1) : plotW;

  const coords = buckets.map((val, idx) => {
    const x = padLeft + idx * stepX;
    const ratio = Math.min(1, val / niceMax);
    const y = padTop + plotH - ratio * plotH;
    return { x, y, val };
  });

  const linePath = coords
    .map((pt, idx) => `${idx === 0 ? "M" : "L"}${pt.x.toFixed(1)},${pt.y.toFixed(1)}`)
    .join(" ");

  const baselineY = (padTop + plotH).toFixed(1);
  const areaPath =
    coords.length > 0
      ? `${linePath} L${coords[coords.length - 1].x.toFixed(1)},${baselineY} L${coords[0].x.toFixed(
          1
        )},${baselineY} Z`
      : "";

  const last = coords[coords.length - 1] ?? { x: padLeft, y: padTop + plotH, val: 0 };

  return {
    width,
    height,
    padLeft,
    padRight,
    padTop,
    padBottom,
    plotW,
    plotH,
    niceMax,
    linePath,
    areaPath,
    last,
  };
}

function renderThroughputSparklineSvg(buckets: number[]) {
  const geo = buildSparklineGeometry(buckets);
  const midY = geo.padTop + geo.plotH / 2;
  const baseY = geo.padTop + geo.plotH;
  const rightX = geo.width - geo.padRight;

  return (
    <svg
      id="wiki-sparkline-svg"
      viewBox={`0 0 ${geo.width} ${geo.height}`}
      class="h-40 w-full overflow-visible"
      role="img"
      aria-label="Wikimedia edits per second over the last 30 seconds">
      <line
        x1={geo.padLeft}
        y1={geo.padTop}
        x2={rightX}
        y2={geo.padTop}
        stroke="#e2e8f0"
        strokeWidth="1"
      />
      <line
        x1={geo.padLeft}
        y1={midY}
        x2={rightX}
        y2={midY}
        stroke="#e2e8f0"
        strokeWidth="1"
        style="stroke-dasharray: 4 4;"
      />
      <line x1={geo.padLeft} y1={baseY} x2={rightX} y2={baseY} stroke="#cbd5e1" strokeWidth="1" />

      <text
        x={geo.padLeft - 6}
        y={geo.padTop + 4}
        fill="#64748b"
        style="font-size: 10px; text-anchor: end; font-family: ui-monospace, monospace;">
        {geo.niceMax}
      </text>
      <text
        x={geo.padLeft - 6}
        y={midY + 4}
        fill="#64748b"
        style="font-size: 10px; text-anchor: end; font-family: ui-monospace, monospace;">
        {Math.round(geo.niceMax / 2)}
      </text>
      <text
        x={geo.padLeft - 6}
        y={baseY + 4}
        fill="#64748b"
        style="font-size: 10px; text-anchor: end; font-family: ui-monospace, monospace;">
        0
      </text>

      {geo.areaPath ? <path d={geo.areaPath} fill="#0cafba" opacity="0.14" /> : null}
      {geo.linePath ? (
        <path
          d={geo.linePath}
          fill="none"
          stroke="#0cafba"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      ) : null}

      <circle
        cx={geo.last.x.toFixed(1)}
        cy={geo.last.y.toFixed(1)}
        r="5.5"
        fill="#0cafba"
        opacity="0.22"
      />
      <circle
        cx={geo.last.x.toFixed(1)}
        cy={geo.last.y.toFixed(1)}
        r="3.2"
        fill="#09909a"
        stroke="#ffffff"
        strokeWidth="1.5"
      />

      <text
        x={geo.padLeft}
        y={geo.height - 6}
        fill="#94a3b8"
        style="font-size: 10px; font-family: ui-monospace, monospace;">
        -30s
      </text>
      <text
        x={geo.padLeft + geo.plotW / 3}
        y={geo.height - 6}
        fill="#94a3b8"
        style="font-size: 10px; text-anchor: middle; font-family: ui-monospace, monospace;">
        -20s
      </text>
      <text
        x={geo.padLeft + (geo.plotW * 2) / 3}
        y={geo.height - 6}
        fill="#94a3b8"
        style="font-size: 10px; text-anchor: middle; font-family: ui-monospace, monospace;">
        -10s
      </text>
      <text
        x={rightX}
        y={geo.height - 6}
        fill="#09909a"
        style="font-size: 10px; text-anchor: end; font-weight: 600; font-family: ui-monospace, monospace;">
        now
      </text>
    </svg>
  );
}

function renderTopWikisChartSvg(topWikis: WikiCountEntry[], totalEvents: number) {
  const width = 520;
  const rowHeight = 28;
  const height = Math.max(rowHeight * TOP_WIKIS_LIMIT, topWikis.length * rowHeight);
  const labelWidth = 112;
  const valueWidth = 74;
  const barMaxWidth = width - labelWidth - valueWidth - 12;
  const maxCount = Math.max(1, topWikis[0]?.count ?? 1);

  return (
    <svg
      id="wiki-top-projects-svg"
      viewBox={`0 0 ${width} ${height}`}
      class="w-full overflow-visible"
      role="img"
      aria-label="Top active Wikimedia projects bar chart">
      {topWikis.map((entry, idx) => {
        const y = idx * rowHeight + 4;
        const barWidth = Math.max(4, (entry.count / maxCount) * barMaxWidth);
        const pct = totalEvents > 0 ? Math.round((entry.count / totalEvents) * 100) : 0;
        const fill = idx === 0 ? "#09909a" : idx < 3 ? "#0cafba" : "#5eead4";

        return (
          <g key={entry.wiki}>
            <text
              x={labelWidth - 8}
              y={y + 14}
              fill="#334155"
              style="font-size: 11px; text-anchor: end; font-weight: 600; font-family: ui-monospace, monospace;">
              {entry.label.length > 14 ? `${entry.label.slice(0, 13)}…` : entry.label}
            </text>
            <rect x={labelWidth} y={y + 3} width={barMaxWidth} height="14" rx="4" fill="#f1f5f9" />
            <rect
              x={labelWidth}
              y={y + 3}
              width={barWidth.toFixed(1)}
              height="14"
              rx="4"
              fill={fill}
            />
            <text
              x={labelWidth + barMaxWidth + 8}
              y={y + 14}
              fill="#475569"
              style="font-size: 11px; font-family: ui-monospace, monospace;">
              {entry.count} ({pct}%)
            </text>
          </g>
        );
      })}
    </svg>
  );
}

export const DashboardChartsSection: LiveViewFC<{
  sparklineBuckets: number[];
  topWikis: WikiCountEntry[];
  totalEvents: number;
}> = ({ sparklineBuckets, topWikis, totalEvents }) => (
  <section class="grid grid-cols-1 gap-5 lg:grid-cols-12">
    <article class="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-xs lg:col-span-7">
      <div class="mb-3 flex items-center justify-between gap-2">
        <div>
          <h2 class="m-0 font-display text-base font-semibold text-slate-900">
            Throughput Sparkline (Last 30s)
          </h2>
          <p class="m-0 text-xs text-slate-500">
            Pure server-rendered SVG updated via LiveView diffs — zero client charting JS.
          </p>
        </div>
        <span class="rounded-full bg-teal-50 px-2.5 py-0.5 font-mono text-xs font-semibold text-brand-dark">
          {sparklineBuckets[sparklineBuckets.length - 1] ?? 0} /s
        </span>
      </div>
      {renderThroughputSparklineSvg(sparklineBuckets)}
    </article>

    <article class="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-xs lg:col-span-5">
      <div class="mb-3 flex items-center justify-between gap-2">
        <div>
          <h2 class="m-0 font-display text-base font-semibold text-slate-900">Top Active Wikis</h2>
          <p class="m-0 text-xs text-slate-500">
            Server-rendered SVG distribution across Wikimedia projects.
          </p>
        </div>
        <span class="shrink-0 whitespace-nowrap rounded-full bg-slate-100 px-2.5 py-0.5 font-mono text-xs font-medium text-slate-600">
          Top {TOP_WIKIS_LIMIT}
        </span>
      </div>
      {topWikis.length === 0 ? (
        <div class="flex h-44 items-center justify-center rounded-xl border border-dashed border-slate-200 bg-slate-50/70 text-xs text-slate-500">
          Waiting for live Wikimedia events...
        </div>
      ) : (
        renderTopWikisChartSvg(topWikis, totalEvents)
      )}
    </article>
  </section>
);
