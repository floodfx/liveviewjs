import React, { useCallback, useEffect, useId, useRef, useState } from "react";
import styles from "../../pages/index.module.css";

type BenchTabId = "row-update" | "sort-filter" | "server-speed" | "client-bundle";

interface PillarItem {
  title: string;
  body: string;
}

interface KpiTile {
  value: string;
  label: string;
  detail: string;
}

interface ByteRaceBar {
  id: string;
  label: string;
  sublabel?: string;
  bytes: number;
  visualPct: number;
  finishMs: number;
  multiplier?: string;
  accent?: boolean;
}

interface SpeedGroupBar {
  runtime: string;
  formatted: string;
  sublabel?: string;
  pct: number;
  accent?: boolean;
}

interface SpeedGroup {
  id: string;
  title: string;
  unitNote: string;
  bars: readonly SpeedGroupBar[];
}

interface TableRow {
  label: string;
  cells: readonly string[];
  accent?: boolean;
}

interface BenchTabMeta {
  id: BenchTabId;
  label: string;
  hasReplay?: boolean;
  rightNote?: string;
}

const RACE_DURATION_MS = 1400;

const ARCHITECTURE_PILLARS: readonly PillarItem[] = [
  {
    title: "Less complex",
    body: "One server model. No API layer, client store, or cache sync.",
  },
  {
    title: "Smaller",
    body: "Only changed data leaves the server (130 B vs. 28 KB HTML or 20 KB JSON).",
  },
  {
    title: "Faster",
    body: "Diffs patch straight into the DOM on a fixed 46 KB client (7.3 µs server updates).",
  },
];

const KPI_TILES: readonly KpiTile[] = [
  {
    value: "215×",
    label: "smaller vs HTML",
    detail: "28,048 B → 130 B",
  },
  {
    value: "158×",
    label: "smaller vs JSON",
    detail: "20,567 B → 130 B",
  },
  {
    value: "12.3×",
    label: "smaller vs unkeyed",
    detail: "23,668 B → 1,925 B",
  },
  {
    value: "7.3 µs",
    label: "server update",
    detail: "~137k/s Node · 6.1 µs Bun",
  },
];

const BENCH_TABS: readonly BenchTabMeta[] = [
  { id: "row-update", label: "Row update", hasReplay: true },
  { id: "sort-filter", label: "Sort + filter", hasReplay: true },
  { id: "server-speed", label: "Server speed", rightNote: "p50 · lower is faster" },
  { id: "client-bundle", label: "Client bundle", rightNote: "gzip · fixed runtime" },
];

const ROW_UPDATE_BARS: readonly ByteRaceBar[] = [
  {
    id: "lv-km",
    label: "LiveViewJS",
    sublabel: "km diff",
    bytes: 130,
    visualPct: 1.4,
    finishMs: 85,
    multiplier: "baseline",
    accent: true,
  },
  {
    id: "json-api",
    label: "JSON API",
    bytes: 20567,
    visualPct: 73.3,
    finishMs: 1030,
    multiplier: "158× larger",
  },
  {
    id: "full-html",
    label: "Full HTML",
    bytes: 28048,
    visualPct: 100,
    finishMs: 1400,
    multiplier: "215× larger",
  },
];

const ROW_UPDATE_TABLE: readonly TableRow[] = [
  { label: "LiveViewJS (km diff)", cells: ["130 B", "1.0×", "−99.5% vs HTML"], accent: true },
  { label: "JSON API", cells: ["20,567 B", "158×", "−26.7% vs HTML"] },
  { label: "Full HTML", cells: ["28,048 B", "215×", "baseline"] },
];

const SORT_FILTER_BARS: readonly ByteRaceBar[] = [
  {
    id: "keyed-km",
    label: "Keyed km diff",
    sublabel: "LiveViewJS",
    bytes: 1925,
    visualPct: 6.9,
    finishMs: 145,
    multiplier: "baseline",
    accent: true,
  },
  {
    id: "sort-json",
    label: "JSON API",
    bytes: 20567,
    visualPct: 73.3,
    finishMs: 1030,
    multiplier: "10.7× larger",
  },
  {
    id: "sort-unkeyed",
    label: "Unkeyed diff",
    bytes: 23668,
    visualPct: 84.4,
    finishMs: 1185,
    multiplier: "12.3× larger",
  },
  {
    id: "sort-html",
    label: "Full HTML",
    bytes: 28048,
    visualPct: 100,
    finishMs: 1400,
    multiplier: "14.6× larger",
  },
];

const SORT_FILTER_TABLE: readonly TableRow[] = [
  { label: "Keyed km diff", cells: ["1,925 B", "1.0×", "−91.9% vs unkeyed"], accent: true },
  { label: "JSON API", cells: ["20,567 B", "10.7×", "−13.1% vs unkeyed"] },
  { label: "Unkeyed diff", cells: ["23,668 B", "12.3×", "baseline"] },
  { label: "Full HTML", cells: ["28,048 B", "14.6×", "+18.5% vs unkeyed"] },
];

const SERVER_SPEED_GROUPS: readonly SpeedGroup[] = [
  {
    id: "counter-step",
    title: "Counter step",
    unitNote: "p50 event → diff",
    bars: [
      { runtime: "Bun 1.3.11", formatted: "6.1 µs", sublabel: "~164k/s", pct: 83.6, accent: true },
      { runtime: "Node v24.12.0", formatted: "7.3 µs", sublabel: "~137k/s", pct: 100 },
    ],
  },
  {
    id: "row-update-200",
    title: "200-row single update",
    unitNote: "p50 event → diff",
    bars: [
      { runtime: "Node v24.12.0", formatted: "1.47 ms", pct: 78.2, accent: true },
      { runtime: "Bun 1.3.11", formatted: "1.88 ms", pct: 100 },
    ],
  },
  {
    id: "sort-filter-200",
    title: "200-row sort + filter",
    unitNote: "p50 event → diff",
    bars: [
      { runtime: "Node v24.12.0", formatted: "1.48 ms", pct: 76.3, accent: true },
      { runtime: "Bun 1.3.11", formatted: "1.94 ms", pct: 100 },
    ],
  },
  {
    id: "idle-heap",
    title: "Idle heap / 1,000 sockets",
    unitNote: "connected memory",
    bars: [
      { runtime: "Bun 1.3.11", formatted: "4.78 MB", sublabel: "4.90 KB/sock", pct: 86.6, accent: true },
      { runtime: "Node v24.12.0", formatted: "5.52 MB", sublabel: "5.65 KB/sock", pct: 100 },
    ],
  },
];

const SERVER_SPEED_TABLE: readonly TableRow[] = [
  { label: "Counter step (p50)", cells: ["7.3 µs", "6.1 µs", "p95: 10.8 / 10.9 µs"], accent: true },
  { label: "200-row single update (p50)", cells: ["1.47 ms", "1.88 ms", "p95: 1.70 / 2.09 ms"] },
  { label: "200-row sort + filter (p50)", cells: ["1.48 ms", "1.94 ms", "p95: 1.71 / 2.13 ms"] },
  { label: "Idle heap / 1,000 sockets", cells: ["5.52 MB", "4.78 MB", "5.65 / 4.90 KB/sock"] },
];

const CLIENT_BUNDLE_TABLE: readonly TableRow[] = [
  { label: "phoenix.min.js", cells: ["25.0 KB", "7.7 KB", "measured"] },
  { label: "phoenix_live_view.min.js", cells: ["123.3 KB", "38.3 KB", "measured"] },
  { label: "LiveViewJS total (fixed)", cells: ["148.2 KB", "46.0 KB", "measured"], accent: true },
  { label: "React + Next.js baseline", cells: ["—", "85–130 KB", "reference · before app code"] },
];

function formatBytes(bytes: number): string {
  return `${bytes.toLocaleString("en-US")} B`;
}

function ByteRaceBars({
  bars,
  raceElapsedMs,
}: {
  bars: readonly ByteRaceBar[];
  raceElapsedMs: number | null;
}): JSX.Element {
  return (
    <div className={styles.raceBarList}>
      {bars.map((bar) => {
        const isReplaying = raceElapsedMs !== null;
        const progress = isReplaying ? Math.min(1, raceElapsedMs / bar.finishMs) : 1;
        const isDownloading = isReplaying && raceElapsedMs < bar.finishMs;
        const displayedBytes = isDownloading
          ? Math.max(1, Math.round(bar.bytes * progress))
          : bar.bytes;

        return (
          <div key={bar.id} className={styles.raceBarRow}>
            <div className={styles.raceBarMeta}>
              <span className={styles.raceBarLabelGroup}>
                <span className={bar.accent ? styles.barLabelAccent : styles.barLabel}>
                  {bar.label}
                </span>
                {bar.sublabel ? (
                  <span className={styles.barSublabel}>{bar.sublabel}</span>
                ) : null}
                <span
                  className={styles.stillDownloading}
                  data-active={isDownloading ? "true" : undefined}
                  aria-hidden={!isDownloading}
                >
                  still downloading…
                </span>
              </span>

              <span className={styles.raceBarValueGroup}>
                <strong
                  className={bar.accent ? styles.barValueAccent : styles.barValue}
                  data-race-value={bar.id}
                >
                  {formatBytes(displayedBytes)}
                </strong>
                {bar.multiplier ? (
                  <span
                    className={
                      bar.accent ? styles.barPill : styles.barPillMuted
                    }
                  >
                    {bar.multiplier}
                  </span>
                ) : null}
              </span>
            </div>

            <div className={styles.raceBarTrack} aria-hidden="true">
              <div
                className={styles.raceBarExtent}
                style={{ width: `${bar.visualPct}%` }}
              >
                <div
                  className={
                    bar.accent ? styles.raceBarFillAccent : styles.raceBarFillMuted
                  }
                  style={{
                    transform: `scaleX(${progress})`,
                  }}
                />
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}

function BenchDataTable({
  caption,
  headers,
  rows,
}: {
  caption: string;
  headers: readonly string[];
  rows: readonly TableRow[];
}): JSX.Element {
  return (
    <div
      className={styles.benchTableWrap}
      role="region"
      aria-label={caption}
      tabIndex={0}
    >
      <table className={styles.benchTable}>
        <thead>
          <tr>
            {headers.map((header, idx) => (
              <th
                key={header}
                scope="col"
                className={idx === 0 ? styles.benchThLeft : styles.benchThRight}
              >
                {header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr
              key={row.label}
              className={row.accent ? styles.benchTrAccent : undefined}
            >
              <th scope="row" className={styles.benchTdLeft}>
                {row.label}
              </th>
              {row.cells.map((cell, idx) => (
                <td key={`${row.label}-${idx}`} className={styles.benchTdRight}>
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default function BenchmarksSection(): JSX.Element {
  const baseId = useId();
  const [activeIndex, setActiveIndex] = useState(0);
  const [raceElapsedMs, setRaceElapsedMs] = useState<number | null>(null);
  const [replayAnnouncement, setReplayAnnouncement] = useState("");
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const rafRef = useRef<number | null>(null);

  const activeTab = BENCH_TABS[activeIndex];
  const isReplaying = raceElapsedMs !== null;

  const stopReplay = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    setRaceElapsedMs(null);
  }, []);

  useEffect(() => {
    return () => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
      }
    };
  }, []);

  const selectTab = useCallback(
    (nextIndex: number) => {
      stopReplay();
      setActiveIndex(nextIndex);
      tabRefs.current[nextIndex]?.scrollIntoView({
        block: "nearest",
        inline: "nearest",
      });
    },
    [stopReplay]
  );

  const handleTabKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    const count = BENCH_TABS.length;
    let nextIndex = activeIndex;

    if (event.key === "ArrowRight") {
      nextIndex = (activeIndex + 1) % count;
    } else if (event.key === "ArrowLeft") {
      nextIndex = (activeIndex - 1 + count) % count;
    } else if (event.key === "Home") {
      nextIndex = 0;
    } else if (event.key === "End") {
      nextIndex = count - 1;
    } else {
      return;
    }

    event.preventDefault();
    selectTab(nextIndex);
    tabRefs.current[nextIndex]?.focus();
  };

  const handleReplay = useCallback(() => {
    if (typeof window === "undefined") {
      return;
    }
    const reducedMotion = window.matchMedia?.(
      "(prefers-reduced-motion: reduce)"
    )?.matches;

    if (reducedMotion) {
      stopReplay();
      setReplayAnnouncement("Showing final benchmark values (reduced motion enabled).");
      return;
    }

    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }

    setReplayAnnouncement("Replaying payload transfer comparison.");
    const startedAt = performance.now();
    setRaceElapsedMs(0);

    const step = (now: number) => {
      const elapsed = now - startedAt;
      if (elapsed >= RACE_DURATION_MS) {
        rafRef.current = null;
        setRaceElapsedMs(null);
        setReplayAnnouncement("Payload transfer comparison complete.");
        return;
      }
      setRaceElapsedMs(elapsed);
      rafRef.current = requestAnimationFrame(step);
    };

    rafRef.current = requestAnimationFrame(step);
  }, [stopReplay]);

  return (
    <section className={styles.section}>
      <div className={styles.container}>
        <div className={styles.sectionHeader}>
          <h2 id="verified-benchmarks" className={styles.sectionTitle}>
            Verified benchmarks.
          </h2>
        </div>

        <ul className={styles.pillarsGrid} role="list">
          {ARCHITECTURE_PILLARS.map((pillar) => (
            <li key={pillar.title} className={styles.pillarCard}>
              <h3 className={styles.pillarTitle}>{pillar.title}</h3>
              <p className={styles.pillarBody}>{pillar.body}</p>
            </li>
          ))}
        </ul>

        <div className={styles.kpiGrid}>
          {KPI_TILES.map((tile) => (
            <div key={tile.label} className={styles.kpiCard}>
              <div className={styles.kpiValue}>{tile.value}</div>
              <div className={styles.kpiLabel}>{tile.label}</div>
              <div className={styles.kpiDetail}>{tile.detail}</div>
            </div>
          ))}
        </div>

        <div className={styles.benchCard}>
          <div className={styles.benchCardHeader}>
            <div
              className={styles.benchTabList}
              role="tablist"
              aria-label="Benchmark suites"
              onKeyDown={handleTabKeyDown}
            >
              {BENCH_TABS.map((tab, index) => {
                const selected = index === activeIndex;
                return (
                  <button
                    key={tab.id}
                    ref={(el) => {
                      tabRefs.current[index] = el;
                    }}
                    id={`${baseId}-tab-${tab.id}`}
                    type="button"
                    role="tab"
                    aria-selected={selected}
                    tabIndex={selected ? 0 : -1}
                    className={styles.benchTab}
                    onClick={() => selectTab(index)}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>

            <div className={styles.benchHeaderAction}>
              {activeTab.hasReplay ? (
                <button
                  type="button"
                  className={styles.replayButton}
                  onClick={handleReplay}
                  data-replaying={isReplaying ? "true" : undefined}
                >
                  <svg
                    className={styles.replayIcon}
                    viewBox="0 0 16 16"
                    width="14"
                    height="14"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.8"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <path d="M2.5 8a5.5 5.5 0 1 0 1.4-3.67L2.5 5.75" />
                    <polyline points="2.5 2.5 2.5 5.75 5.75 5.75" />
                  </svg>
                  <span>Replay</span>
                </button>
              ) : (
                <span className={styles.benchHeaderNote}>{activeTab.rightNote}</span>
              )}
              <span className={styles.srOnlyStatus} role="status" aria-live="polite">
                {replayAnnouncement}
              </span>
            </div>
          </div>

          <div
            className={styles.benchPanel}
            role="tabpanel"
            aria-labelledby={`${baseId}-tab-${activeTab.id}`}
          >
            {activeTab.id === "row-update" ? (
              <>
                <div className={styles.benchHeadlineRow}>
                  <h3 className={styles.benchHeadline}>
                    <span className={styles.benchHeadlineAccent}>215×</span> smaller than HTML
                  </h3>
                  <p className={styles.benchSubcaption}>
                    Updating one row in a 200-row table vs full JSON or HTML payloads.
                  </p>
                </div>

                <ByteRaceBars bars={ROW_UPDATE_BARS} raceElapsedMs={raceElapsedMs} />

                <BenchDataTable
                  caption="200-row single cell update payload comparison"
                  headers={["Transport", "Bytes", "Multiplier", "Savings"]}
                  rows={ROW_UPDATE_TABLE}
                />
              </>
            ) : null}

            {activeTab.id === "sort-filter" ? (
              <>
                <div className={styles.benchHeadlineRow}>
                  <h3 className={styles.benchHeadline}>
                    <span className={styles.benchHeadlineAccent}>12.3×</span> smaller than unkeyed
                  </h3>
                  <p className={styles.benchSubcaption}>
                    Re-sorting and filtering 200 rows with LiveView 1.2.18 keyed-map (km) diffs.
                  </p>
                </div>

                <ByteRaceBars bars={SORT_FILTER_BARS} raceElapsedMs={raceElapsedMs} />

                <BenchDataTable
                  caption="200-row sort and filter payload comparison"
                  headers={["Transport", "Bytes", "Multiplier", "Delta vs unkeyed"]}
                  rows={SORT_FILTER_TABLE}
                />
              </>
            ) : null}

            {activeTab.id === "server-speed" ? (
              <>
                <div className={styles.benchHeadlineRow}>
                  <h3 className={styles.benchHeadline}>
                    <span className={styles.benchHeadlineAccent}>7.3 µs</span> event → diff
                  </h3>
                  <p className={styles.benchSubcaption}>
                    p50 server event-to-diff latency and idle socket heap across Node v24.12.0 and Bun 1.3.11.
                  </p>
                </div>

                <div className={styles.speedGroupsGrid}>
                  {SERVER_SPEED_GROUPS.map((group) => (
                    <div key={group.id} className={styles.speedGroupCard}>
                      <div className={styles.speedGroupHeader}>
                        <span className={styles.speedGroupTitle}>{group.title}</span>
                        <span className={styles.speedGroupUnit}>{group.unitNote}</span>
                      </div>
                      <div className={styles.speedBarList}>
                        {group.bars.map((bar) => (
                          <div key={`${group.id}-${bar.runtime}`} className={styles.speedBarRow}>
                            <div className={styles.speedBarMeta}>
                              <span className={bar.accent ? styles.barLabelAccent : styles.barLabel}>
                                {bar.runtime}
                              </span>
                              <span className={styles.raceBarValueGroup}>
                                {bar.sublabel ? (
                                  <span className={styles.speedSubValue}>{bar.sublabel}</span>
                                ) : null}
                                <strong className={bar.accent ? styles.barValueAccent : styles.barValue}>
                                  {bar.formatted}
                                </strong>
                              </span>
                            </div>
                            <div className={styles.speedBarTrack} aria-hidden="true">
                              <div
                                className={
                                  bar.accent ? styles.raceBarFillAccent : styles.raceBarFillMuted
                                }
                                style={{ width: `${bar.pct}%` }}
                              />
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>

                <BenchDataTable
                  caption="Node v24.12.0 vs Bun 1.3.11 server latency and heap"
                  headers={["Benchmark", "Node v24.12.0", "Bun 1.3.11", "Notes"]}
                  rows={SERVER_SPEED_TABLE}
                />
              </>
            ) : null}

            {activeTab.id === "client-bundle" ? (
              <>
                <div className={styles.benchHeadlineRow}>
                  <h3 className={styles.benchHeadline}>
                    <span className={styles.benchHeadlineAccent}>46 KB</span> gzip, fixed
                  </h3>
                  <p className={styles.benchSubcaption}>
                    Fixed Phoenix LiveView client runtime regardless of how many views your app ships.
                  </p>
                </div>

                <div className={styles.raceBarList}>
                  <div className={styles.raceBarRow}>
                    <div className={styles.raceBarMeta}>
                      <span className={styles.raceBarLabelGroup}>
                        <span className={styles.barLabelAccent}>
                          LiveViewJS (phoenix + live_view)
                        </span>
                        <span className={styles.barSublabel}>
                          7.7 KB + 38.3 KB
                        </span>
                      </span>
                      <span className={styles.raceBarValueGroup}>
                        <strong className={styles.barValueAccent}>46 KB</strong>
                        <span className={styles.barPill}>gzip · fixed</span>
                      </span>
                    </div>
                    <div className={styles.raceBarTrack} aria-hidden="true">
                      <div
                        className={styles.raceBarFillAccent}
                        style={{ width: "35.4%" }}
                      />
                    </div>
                  </div>

                  <div className={styles.raceBarRow}>
                    <div className={styles.raceBarMeta}>
                      <span className={styles.raceBarLabelGroup}>
                        <span className={styles.barLabel}>
                          React + Next.js baseline
                        </span>
                        <span className={styles.barSublabel}>before app code</span>
                      </span>
                      <span className={styles.raceBarValueGroup}>
                        <strong className={styles.barValue}>85–130 KB</strong>
                        <span className={styles.barPillMuted}>reference</span>
                      </span>
                    </div>
                    <div className={styles.raceBarTrack} aria-hidden="true">
                      <div className={styles.rangeBarBase} style={{ width: "65.4%" }} />
                      <div
                        className={styles.rangeBarSpan}
                        style={{ insetInlineStart: "65.4%", width: "34.6%" }}
                      />
                    </div>
                  </div>
                </div>

                <BenchDataTable
                  caption="Client JavaScript transfer size comparison"
                  headers={["Bundle", "Raw", "Gzip", "Source"]}
                  rows={CLIENT_BUNDLE_TABLE}
                />
              </>
            ) : null}
          </div>

          <div className={styles.benchCardFooter}>
            <span className={styles.benchFooterMeta}>
              Apple M1 Pro · Node v24.12.0 · Bun 1.3.11 ·{" "}
              <code className={styles.benchFooterCode}>npm run bench</code> ·{" "}
              <a
                className={styles.footnoteLink}
                href="https://github.com/floodfx/liveviewjs/blob/main/benchmarks/results.json"
                target="_blank"
                rel="noopener noreferrer"
              >
                reproduce ↗
              </a>
            </span>
          </div>
        </div>
      </div>
    </section>
  );
}
