import React from "react";
import styles from "../../pages/index.module.css";

interface KpiCard {
  value: string;
  label: string;
  detail: string;
}

interface BarDatum {
  label: string;
  bytes: number;
  formatted: string;
  pct: number;
  accent?: boolean;
  pill?: string;
}

const KPI_CARDS: readonly KpiCard[] = [
  {
    value: "130 B",
    label: "Single-row update (200 rows)",
    detail: "−99.54% vs. 28,048 B HTML · −99.37% vs. 20,567 B JSON",
  },
  {
    value: "1,925 B",
    label: "200-row sort + filter diff",
    detail: "−93.14% vs. HTML · −90.64% vs. JSON · 12.3× smaller via km",
  },
  {
    value: "7.3 µs",
    label: "Counter event → diff (p50)",
    detail: "Node 24 · 6.1 µs on Bun 1.3.11 · 93 B WebSocket frame",
  },
  {
    value: "5.65 KB",
    label: "Heap / idle socket (1,000)",
    detail: "Node 24 · 4.9 KB/socket on Bun · clean GC on disconnect",
  },
  {
    value: "46 KB",
    label: "Fixed client runtime (gzip)",
    detail: "phoenix + live_view vs. 85–130 KB typical React/Next.js",
  },
];

const SINGLE_ROW_BARS: readonly BarDatum[] = [
  {
    label: "Full HTML response",
    bytes: 28048,
    formatted: "28,048 B",
    pct: 100,
  },
  {
    label: "JSON API payload",
    bytes: 20567,
    formatted: "20,567 B",
    pct: 73.3,
  },
  {
    label: "LiveViewJS km diff",
    bytes: 130,
    formatted: "130 B",
    pct: 0.46,
    accent: true,
    pill: "−99.54%",
  },
];

const SORT_FILTER_BARS: readonly BarDatum[] = [
  {
    label: "Full HTML response",
    bytes: 28048,
    formatted: "28,048 B",
    pct: 100,
  },
  {
    label: "Unkeyed diff (pre-km)",
    bytes: 23668,
    formatted: "23,668 B",
    pct: 84.4,
  },
  {
    label: "JSON API payload",
    bytes: 20567,
    formatted: "20,567 B",
    pct: 73.3,
  },
  {
    label: "Keyed km diff",
    bytes: 1925,
    formatted: "1,925 B",
    pct: 6.86,
    accent: true,
    pill: "−91.87% · 12.3× smaller",
  },
];

function BarChartCard({
  title,
  subtitle,
  bars,
}: {
  title: string;
  subtitle: string;
  bars: readonly BarDatum[];
}): JSX.Element {
  return (
    <div className={styles.chartCard}>
      <div className={styles.chartHeader}>
        <h3 className={styles.chartTitle}>{title}</h3>
        <p className={styles.chartSubtitle}>{subtitle}</p>
      </div>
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
                style={{ width: `${Math.max(bar.pct, 1.4)}%` }}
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
    <section className={styles.section} aria-labelledby="verified-benchmarks">
      <div className={styles.container}>
        <div className={styles.sectionHeader}>
          <span className={styles.eyebrow}>Verified Performance &amp; Wire Efficiency</span>
          <h2 id="verified-benchmarks" className={styles.sectionTitle}>
            Tiny keyed diffs on the wire. Microsecond updates on the server.
          </h2>
          <p className={styles.sectionSubtitle}>
            Compile-time static hoisting strips repeated markup from every frame, and Phoenix{" "}
            <code>1.2.18</code> keyed-move (<code>km</code>) diffing sends only row moves and
            changed slots — not full HTML or JSON arrays.
          </p>
        </div>

        <div className={styles.kpiGrid}>
          {KPI_CARDS.map((card) => (
            <div key={card.label} className={styles.kpiCard}>
              <div className={styles.kpiValue}>{card.value}</div>
              <div className={styles.kpiLabel}>{card.label}</div>
              <p className={styles.kpiDetail}>{card.detail}</p>
            </div>
          ))}
        </div>

        <div className={styles.chartsGrid}>
          <BarChartCard
            title="200-Row Table · Single-Row Update"
            subtitle="UTF-8 wire payload bytes per user mutation"
            bars={SINGLE_ROW_BARS}
          />
          <BarChartCard
            title="200-Row Table · Sort + Filter"
            subtitle="Keyed km move parity cut sort/filter diffs from 23,668 B to 1,925 B"
            bars={SORT_FILTER_BARS}
          />
        </div>

        <div className={styles.benchFooter}>
          <p className={styles.benchFootnote}>
            Measured on Apple M1 Pro · Node v24.12.0 &amp; Bun 1.3.11 · Phoenix LiveView protocol
            1.2.18 (<code>npm run bench</code>). React/Next.js client bundle range (85–130 KB gzip)
            is an illustrative reference baseline before app code.
          </p>
          <a
            className={styles.inlineLink}
            href="https://github.com/floodfx/liveviewjs/tree/main/benchmarks"
            target="_blank"
            rel="noopener noreferrer"
          >
            Inspect benchmarks/results.json on GitHub ↗
          </a>
        </div>
      </div>
    </section>
  );
}
