import { formatCellValue, roundNumber } from "./sqlEngine";
import type { ChartConfig, KeyedSqlRow } from "./types";

export function buildChartConfig(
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

// ---------------------------------------------------------------------------
// Zero-JS Server-Rendered SVG Bar + Sparkline Component
// ---------------------------------------------------------------------------

export function SqlSvgChart({ chart }: { chart: ChartConfig }) {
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
