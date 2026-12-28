import React from "react";
import styles from "../../pages/index.module.css";

interface KpiCard {
  value: string;
  label: string;
}

interface BarDatum {
  label: string;
  formatted: string;
  pct: number;
  accent?: boolean;
  pill?: string;
}

const KPI_CARDS: readonly KpiCard[] = [
  { value: "130 B", label: "Row diff" },
  { value: "7.3 µs", label: "Server update" },
  { value: "5.65 KB", label: "Per socket" },
  { value: "46 KB", label: "Client runtime" },
];

const SINGLE_ROW_BARS: readonly BarDatum[] = [
  { label: "HTML", formatted: "28,048 B", pct: 100 },
  { label: "JSON", formatted: "20,567 B", pct: 73.3 },
  {
    label: "LiveViewJS",
    formatted: "130 B",
    pct: 0.46,
    accent: true,
    pill: "−99.5%",
  },
];

const SORT_FILTER_BARS: readonly BarDatum[] = [
  { label: "Unkeyed", formatted: "23,668 B", pct: 100 },
  {
    label: "Keyed",
    formatted: "1,925 B",
    pct: 8.13,
    accent: true,
    pill: "12.3× smaller",
  },
];

function BarChartCard({
  title,
  bars,
}: {
  title: string;
  bars: readonly BarDatum[];
}): JSX.Element {
  return (
    <div className={styles.chartCard}>
      <h3 className={styles.chartTitle}>{title}</h3>
      <div className={styles.barList}>
        {bars.map((bar) => (
          <div key={bar.label} className={styles.barRow}>
            <div className={styles.barMeta}>
              <span className={bar.accent ? styles.barLabelAccent : styles.barLabel}>
                {bar.label}
              </span>
              <span className={styles.barValueGroup}>
                <strong className={bar.accent ? styles.barValueAccent : styles.barValue}>
                  {bar.formatted}
                </strong>
                {bar.pill ? <span className={styles.barPill}>{bar.pill}</span> : null}
              </span>
            </div>
            <div className={styles.barTrack} aria-hidden="true">
              <div
                className={bar.accent ? styles.barFillAccent : styles.barFillMuted}
                style={{ width: `${Math.max(bar.pct, 1.5)}%` }}
              />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export default function BenchmarksSection(): JSX.Element {
  return (
    <section className={styles.section}>
      <div className={styles.container}>
        <div className={styles.sectionHeader}>
          <h2 id="verified-benchmarks" className={styles.sectionTitle}>
            Wire efficiency.
          </h2>
        </div>

        <div className={styles.kpiGrid}>
          {KPI_CARDS.map((card) => (
            <div key={card.label} className={styles.kpiCard}>
              <div className={styles.kpiValue}>{card.value}</div>
              <div className={styles.kpiLabel}>{card.label}</div>
            </div>
          ))}
        </div>

        <div className={styles.chartsGrid}>
          <BarChartCard title="200-row table update" bars={SINGLE_ROW_BARS} />
          <BarChartCard title="200-row sort + filter" bars={SORT_FILTER_BARS} />
        </div>

        <p className={styles.benchFootnote}>
          Apple M1 Pro · Node 24 ·{" "}
          <a
            className={styles.footnoteLink}
            href="https://github.com/floodfx/liveviewjs/blob/main/benchmarks/results.json"
            target="_blank"
            rel="noopener noreferrer"
          >
            npm run bench ↗
          </a>
        </p>
      </div>
    </section>
  );
}
