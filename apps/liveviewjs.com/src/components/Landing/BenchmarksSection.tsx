import React, { useCallback, useEffect, useId, useRef, useState } from "react";
import styles from "../../pages/index.module.css";

type BenchTabId = "row-update" | "sort-filter" | "server-speed" | "client-bundle";

interface ByteRaceBar {
  id: string;
  label: string;
  sublabel?: string;
  value: number;
  unit: "B" | "KB";
  visualPct: number;
  finishMs: number;
  multiplier: string;
  accent?: boolean;
}

interface SpeedGroupBar {
  runtime: string;
  numericValue: number;
  decimals: number;
  unitSuffix: string;
  sublabel?: string;
  pct: number;
  finishMs: number;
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
}

const RACE_DURATION_MS = 1400;

const BENCH_TABS: readonly BenchTabMeta[] = [
  { id: "row-update", label: "ROW UPDATE" },
  { id: "sort-filter", label: "SORT + FILTER" },
  { id: "server-speed", label: "SERVER SPEED" },
  { id: "client-bundle", label: "CLIENT BUNDLE" },
];

const ROW_UPDATE_BARS: readonly ByteRaceBar[] = [
  {
    id: "lv-km",
    label: "LiveViewJS",
    sublabel: "km diff",
    value: 130,
    unit: "B",
    visualPct: 1.8,
    finishMs: 85,
    multiplier: "215× smaller",
    accent: true,
  },
  {
    id: "json-api",
    label: "JSON API",
    value: 20567,
    unit: "B",
    visualPct: 73.3,
    finishMs: 1030,
    multiplier: "158× larger",
  },
  {
    id: "full-html",
    label: "Full HTML",
    value: 28048,
    unit: "B",
    visualPct: 100,
    finishMs: 1400,
    multiplier: "215× larger",
  },
];

const ROW_UPDATE_TABLE: readonly TableRow[] = [
  { label: "LiveViewJS (km diff)", cells: ["130 B", "1.0×", "-99.5% vs HTML"], accent: true },
  { label: "JSON API", cells: ["20,567 B", "158×", "-26.7% vs HTML"] },
  { label: "Full HTML", cells: ["28,048 B", "215×", "baseline"] },
];

const SORT_FILTER_BARS: readonly ByteRaceBar[] = [
  {
    id: "keyed-km",
    label: "Keyed km diff",
    sublabel: "LiveViewJS",
    value: 1925,
    unit: "B",
    visualPct: 6.9,
    finishMs: 145,
    multiplier: "12.3× smaller",
    accent: true,
  },
  {
    id: "sort-json",
    label: "JSON API",
    value: 20567,
    unit: "B",
    visualPct: 73.3,
    finishMs: 1030,
    multiplier: "10.7× larger",
  },
  {
    id: "sort-unkeyed",
    label: "Unkeyed diff",
    value: 23668,
    unit: "B",
    visualPct: 84.4,
    finishMs: 1185,
    multiplier: "12.3× larger",
  },
  {
    id: "sort-html",
    label: "Full HTML",
    value: 28048,
    unit: "B",
    visualPct: 100,
    finishMs: 1400,
    multiplier: "14.6× larger",
  },
];

const SORT_FILTER_TABLE: readonly TableRow[] = [
  { label: "Keyed km diff", cells: ["1,925 B", "1.0×", "-91.9% vs unkeyed"], accent: true },
  { label: "JSON API", cells: ["20,567 B", "10.7×", "-13.1% vs unkeyed"] },
  { label: "Unkeyed diff", cells: ["23,668 B", "12.3×", "baseline"] },
  { label: "Full HTML", cells: ["28,048 B", "14.6×", "+18.5% vs unkeyed"] },
];

const SERVER_SPEED_GROUPS: readonly SpeedGroup[] = [
  {
    id: "counter-step",
    title: "Counter step",
    unitNote: "p50 event → diff",
    bars: [
      {
        runtime: "Bun 1.3.11",
        numericValue: 6.1,
        decimals: 1,
        unitSuffix: " µs",
        sublabel: "~164k/s",
        pct: 83.6,
        finishMs: 780,
        accent: true,
      },
      {
        runtime: "Node v24.12.0",
        numericValue: 7.3,
        decimals: 1,
        unitSuffix: " µs",
        sublabel: "~137k/s",
        pct: 100,
        finishMs: 960,
      },
    ],
  },
  {
    id: "row-update-200",
    title: "200-row single update",
    unitNote: "p50 event → diff",
    bars: [
      {
        runtime: "Node v24.12.0",
        numericValue: 1.47,
        decimals: 2,
        unitSuffix: " ms",
        pct: 78.2,
        finishMs: 820,
        accent: true,
      },
      {
        runtime: "Bun 1.3.11",
        numericValue: 1.88,
        decimals: 2,
        unitSuffix: " ms",
        pct: 100,
        finishMs: 1080,
      },
    ],
  },
  {
    id: "sort-filter-200",
    title: "200-row sort + filter",
    unitNote: "p50 event → diff",
    bars: [
      {
        runtime: "Node v24.12.0",
        numericValue: 1.48,
        decimals: 2,
        unitSuffix: " ms",
        pct: 76.3,
        finishMs: 840,
        accent: true,
      },
      {
        runtime: "Bun 1.3.11",
        numericValue: 1.94,
        decimals: 2,
        unitSuffix: " ms",
        pct: 100,
        finishMs: 1120,
      },
    ],
  },
  {
    id: "idle-heap",
    title: "Idle heap / 1,000 sockets",
    unitNote: "connected memory",
    bars: [
      {
        runtime: "Bun 1.3.11",
        numericValue: 4.78,
        decimals: 2,
        unitSuffix: " MB",
        sublabel: "4.90 KB/sock",
        pct: 86.6,
        finishMs: 960,
        accent: true,
      },
      {
        runtime: "Node v24.12.0",
        numericValue: 5.52,
        decimals: 2,
        unitSuffix: " MB",
        sublabel: "5.65 KB/sock",
        pct: 100,
        finishMs: 1200,
      },
    ],
  },
];

const SERVER_SPEED_TABLE: readonly TableRow[] = [
  { label: "Counter step (p50)", cells: ["7.3 µs", "6.1 µs", "p95: 10.8 / 10.9 µs"], accent: true },
  { label: "200-row single update (p50)", cells: ["1.47 ms", "1.88 ms", "p95: 1.70 / 2.09 ms"] },
  { label: "200-row sort + filter (p50)", cells: ["1.48 ms", "1.94 ms", "p95: 1.71 / 2.13 ms"] },
  { label: "Idle heap / 1,000 sockets", cells: ["5.52 MB", "4.78 MB", "5.65 / 4.90 KB/sock"] },
];

const CLIENT_BUNDLE_BARS: readonly ByteRaceBar[] = [
  {
    id: "bundle-lv",
    label: "LiveViewJS",
    sublabel: "1 or 300 routes · fixed",
    value: 46,
    unit: "KB",
    visualPct: 10.2,
    finishMs: 145,
    multiplier: "up to 9.8× smaller",
    accent: true,
  },
  {
    id: "bundle-shell",
    label: "Next.js / React shell",
    sublabel: "empty baseline · 0 features",
    value: 115,
    unit: "KB",
    visualPct: 25.6,
    finishMs: 365,
    multiplier: "2.5× larger",
  },
  {
    id: "bundle-saas",
    label: "Typical React SaaS",
    sublabel: "+ router, query cache, forms, Zod",
    value: 285,
    unit: "KB",
    visualPct: 63.3,
    finishMs: 890,
    multiplier: "6.2× larger",
  },
  {
    id: "bundle-enterprise",
    label: "Large Next.js / SPA",
    sublabel: "grows with every client route",
    value: 450,
    unit: "KB",
    visualPct: 100,
    finishMs: 1400,
    multiplier: "9.8× larger",
  },
];

const CLIENT_BUNDLE_TABLE: readonly TableRow[] = [
  { label: "LiveViewJS (phoenix + live_view)", cells: ["46.0 KB", "1.0×", "Fixed O(1) forever"], accent: true },
  { label: "Next.js / React empty shell", cells: ["~115 KB", "2.5× larger", "Before any app code"] },
  { label: "Typical React SaaS (20+ routes)", cells: ["~285 KB", "6.2× larger", "Grows with UI + libs"] },
  { label: "Large SPA / enterprise dashboard", cells: ["~450+ KB", "9.8×+ larger", "1.2+ MB raw JS parse"] },
];

function formatBarValue(value: number, unit: "B" | "KB"): string {
  return `${value.toLocaleString("en-US")} ${unit}`;
}

function HatchedRaceRows({
  bars,
  raceElapsedMs,
  hasEnteredView,
}: {
  bars: readonly ByteRaceBar[];
  raceElapsedMs: number | null;
  hasEnteredView: boolean;
}): JSX.Element {
  return (
    <div className={styles.hatchList}>
      {bars.map((bar) => {
        const isReplaying = raceElapsedMs !== null;
        const progress = !hasEnteredView
          ? 0
          : isReplaying
          ? Math.min(1, raceElapsedMs / bar.finishMs)
          : 1;
        const isDownloading = hasEnteredView && isReplaying && raceElapsedMs < bar.finishMs;
        const displayedValue = !hasEnteredView
          ? 0
          : isDownloading
          ? Math.max(1, Math.round(bar.value * progress))
          : bar.value;

        return (
          <div key={bar.id} className={styles.hatchRow}>
            <div className={styles.hatchLabel}>
              <span className={bar.accent ? styles.hatchNameAccent : styles.hatchName}>
                {bar.label}
              </span>
              <span
                className={styles.downloadingTag}
                data-active={isDownloading ? "true" : undefined}
                aria-hidden={!isDownloading}
              >
                {isDownloading ? "still downloading..." : bar.sublabel ?? "\u00A0"}
              </span>
            </div>

            <div className={styles.hatchTrack} aria-hidden="true">
              <div className={styles.hatchExtent} style={{ width: `${bar.visualPct}%` }}>
                <div
                  className={bar.accent ? styles.hatchFillAccent : styles.hatchFillMuted}
                  style={{ transform: `scaleX(${progress})` }}
                />
              </div>
            </div>

            <span className={bar.accent ? styles.hatchMultiplierAccent : styles.hatchMultiplier}>
              {bar.multiplier}
            </span>

            <span
              className={bar.accent ? styles.hatchValueAccent : styles.hatchValue}
              data-race-value={bar.id}
            >
              {formatBarValue(displayedValue, bar.unit)}
            </span>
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
    <div className={styles.benchTableWrap} role="region" aria-label={caption} tabIndex={0}>
      <table className={styles.benchTable}>
        <thead>
          <tr>
            {headers.map((header) => (
              <th key={header} scope="col">
                {header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.label} className={row.accent ? styles.benchRowAccent : undefined}>
              <th scope="row">{row.label}</th>
              {row.cells.map((cell, idx) => (
                <td key={`${row.label}-${idx}`}>{cell}</td>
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
  const [hasEnteredView, setHasEnteredView] = useState(true);
  const [raceElapsedMs, setRaceElapsedMs] = useState<number | null>(null);
  const [replayAnnouncement, setReplayAnnouncement] = useState("");
  const sectionRef = useRef<HTMLElement | null>(null);
  const hasTriggeredRef = useRef(false);
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const rafRef = useRef<number | null>(null);

  const activeTab = BENCH_TABS[activeIndex];

  const stopRace = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    setRaceElapsedMs(null);
  }, []);

  const startRace = useCallback(
    (announcement: string) => {
      if (typeof window === "undefined") return;
      if (window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches) {
        stopRace();
        setHasEnteredView(true);
        setReplayAnnouncement("Showing final benchmark values (reduced motion enabled).");
        return;
      }
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
      }
      setHasEnteredView(true);
      setReplayAnnouncement(announcement);
      const startedAt = performance.now();
      setRaceElapsedMs(0);
      const step = (now: number) => {
        const elapsed = now - startedAt;
        if (elapsed >= RACE_DURATION_MS) {
          rafRef.current = null;
          setRaceElapsedMs(null);
          setReplayAnnouncement("Benchmark animation complete.");
          return;
        }
        setRaceElapsedMs(elapsed);
        rafRef.current = requestAnimationFrame(step);
      };
      rafRef.current = requestAnimationFrame(step);
    },
    [stopRace]
  );

  useEffect(() => {
    const el = sectionRef.current;
    if (typeof window === "undefined" || !el) return;
    if (
      window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches ||
      typeof IntersectionObserver === "undefined"
    ) {
      hasTriggeredRef.current = true;
      setHasEnteredView(true);
      return;
    }

    // Hold bars at 0 until the section scrolls into view.
    setHasEnteredView(false);

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting) && !hasTriggeredRef.current) {
          hasTriggeredRef.current = true;
          observer.disconnect();
          startRace("Running benchmark animation.");
        }
      },
      { threshold: 0.22 }
    );
    observer.observe(el);

    return () => {
      observer.disconnect();
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, [startRace]);

  const selectTab = useCallback(
    (nextIndex: number) => {
      hasTriggeredRef.current = true;
      setActiveIndex(nextIndex);
      startRace(`Animating ${BENCH_TABS[nextIndex].label} comparison.`);
    },
    [startRace]
  );

  const handleTabKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    const count = BENCH_TABS.length;
    let nextIndex = activeIndex;
    if (event.key === "ArrowRight") nextIndex = (activeIndex + 1) % count;
    else if (event.key === "ArrowLeft") nextIndex = (activeIndex - 1 + count) % count;
    else if (event.key === "Home") nextIndex = 0;
    else if (event.key === "End") nextIndex = count - 1;
    else return;
    event.preventDefault();
    selectTab(nextIndex);
    tabRefs.current[nextIndex]?.focus();
  };

  const handleReplay = useCallback(() => {
    hasTriggeredRef.current = true;
    startRace("Replaying benchmark comparison.");
  }, [startRace]);

  return (
    <section
      id="super-fast"
      ref={sectionRef}
      className={styles.editorialSection}
      data-entered-view={hasEnteredView ? "true" : "false"}
    >
      <div className={`${styles.container} ${styles.editorialGrid}`}>
        <div className={styles.rail}>
          <h2 className={styles.railTitle}>SUPER FAST</h2>
          <p className={styles.railCopy}>
            <span className={styles.stampSmall}>215×</span> smaller updates than HTML and{" "}
            <span className={styles.stampSmall}>7.3 µs</span> server diffs. Only changed values
            cross the wire.
          </p>
          <a
            className={styles.railLink}
            href="https://github.com/floodfx/liveviewjs/blob/main/benchmarks/results.json"
            target="_blank"
            rel="noopener noreferrer"
          >
            full results ↗
          </a>
        </div>

        <div className={styles.stage}>
          <div className={styles.stageBar}>
            <div
              className={styles.underlineTabs}
              role="tablist"
              aria-label="Benchmark suites"
              onKeyDown={handleTabKeyDown}
            >
              {BENCH_TABS.map((tab, index) => (
                <button
                  key={tab.id}
                  ref={(el) => {
                    tabRefs.current[index] = el;
                  }}
                  id={`${baseId}-tab-${tab.id}`}
                  type="button"
                  role="tab"
                  aria-selected={index === activeIndex}
                  tabIndex={index === activeIndex ? 0 : -1}
                  className={styles.underlineTab}
                  onClick={() => selectTab(index)}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <button type="button" className={styles.stageActionBtn} onClick={handleReplay}>
              ↻ replay
            </button>
            <span className={styles.srOnlyStatus} role="status" aria-live="polite">
              {replayAnnouncement}
            </span>
          </div>

          <div role="tabpanel" aria-labelledby={`${baseId}-tab-${activeTab.id}`}>
            {activeTab.id === "row-update" ? (
              <>
                <h3 className={styles.benchHeadline}>
                  <span className={styles.stampSmall}>215×</span> smaller than HTML on a 200-row
                  update.
                </h3>
                <p className={styles.benchSubcaption}>
                  130 B diff vs 20,567 B JSON (158× smaller) vs 28,048 B full HTML.
                </p>
                <HatchedRaceRows
                  bars={ROW_UPDATE_BARS}
                  raceElapsedMs={raceElapsedMs}
                  hasEnteredView={hasEnteredView}
                />
                <BenchDataTable
                  caption="200-row single cell update comparison"
                  headers={["Transport", "Bytes", "Multiplier", "Savings"]}
                  rows={ROW_UPDATE_TABLE}
                />
              </>
            ) : null}

            {activeTab.id === "sort-filter" ? (
              <>
                <h3 className={styles.benchHeadline}>
                  <span className={styles.stampSmall}>12.3×</span> smaller than unkeyed diffing.
                </h3>
                <p className={styles.benchSubcaption}>
                  Re-sorting and filtering 200 rows with keyed-map (km) move instructions.
                </p>
                <HatchedRaceRows
                  bars={SORT_FILTER_BARS}
                  raceElapsedMs={raceElapsedMs}
                  hasEnteredView={hasEnteredView}
                />
                <BenchDataTable
                  caption="200-row sort and filter comparison"
                  headers={["Transport", "Bytes", "Multiplier", "Delta vs unkeyed"]}
                  rows={SORT_FILTER_TABLE}
                />
              </>
            ) : null}

            {activeTab.id === "server-speed" ? (
              <>
                <h3 className={styles.benchHeadline}>
                  <span className={styles.stampSmall}>7.3 µs</span> server event to diff.
                </h3>
                <p className={styles.benchSubcaption}>
                  p50 latency and connected heap across Node v24.12.0 and Bun 1.3.11. Lower is faster.
                </p>
                <div className={styles.speedGrid}>
                  {SERVER_SPEED_GROUPS.map((group) => (
                    <div key={group.id} className={styles.speedGroup}>
                      <div className={styles.speedGroupHead}>
                        <span className={styles.speedGroupTitle}>{group.title}</span>
                        <span className={styles.speedGroupUnit}>{group.unitNote}</span>
                      </div>
                      {group.bars.map((bar) => {
                        const isReplaying = raceElapsedMs !== null;
                        const progress = !hasEnteredView
                          ? 0
                          : isReplaying
                          ? Math.min(1, raceElapsedMs / bar.finishMs)
                          : 1;
                        const displayNum = (bar.numericValue * progress).toFixed(bar.decimals);
                        return (
                          <div key={`${group.id}-${bar.runtime}`} className={styles.speedBarRow}>
                            <div className={styles.speedBarMeta}>
                              <span className={bar.accent ? styles.hatchNameAccent : styles.hatchName}>
                                {bar.runtime}
                              </span>
                              <span
                                className={bar.accent ? styles.hatchValueAccent : styles.hatchValue}
                                data-speed-value={`${group.id}-${bar.runtime}`}
                              >
                                {bar.sublabel ? `${bar.sublabel} · ` : ""}
                                {displayNum}
                                {bar.unitSuffix}
                              </span>
                            </div>
                            <div className={styles.speedTrack} aria-hidden="true">
                              <div className={styles.hatchExtent} style={{ width: `${bar.pct}%` }}>
                                <div
                                  className={bar.accent ? styles.hatchFillAccent : styles.hatchFillMuted}
                                  style={{ transform: `scaleX(${progress})` }}
                                />
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  ))}
                </div>
                <BenchDataTable
                  caption="Node v24.12.0 vs Bun 1.3.11 server speed"
                  headers={["Benchmark", "Node v24.12.0", "Bun 1.3.11", "Notes"]}
                  rows={SERVER_SPEED_TABLE}
                />
              </>
            ) : null}

            {activeTab.id === "client-bundle" ? (
              <>
                <h3 className={styles.benchHeadline}>
                  <span className={styles.stampSmall}>6× to 10×</span> smaller JS than a real React
                  or Next.js app.
                </h3>
                <p className={styles.benchSubcaption}>
                  46 KB gzip fixed forever. Templates, validation schemas, and app logic stay on the
                  server instead of growing with every route.
                </p>
                <HatchedRaceRows
                  bars={CLIENT_BUNDLE_BARS}
                  raceElapsedMs={raceElapsedMs}
                  hasEnteredView={hasEnteredView}
                />
                <BenchDataTable
                  caption="Client JavaScript transfer size comparison"
                  headers={["Bundle / App", "Gzip JS", "Multiplier", "Scaling"]}
                  rows={CLIENT_BUNDLE_TABLE}
                />
              </>
            ) : null}
          </div>

          <p className={styles.benchFooter}>
            Apple M1 Pro · Node v24.12.0 · Bun 1.3.11 ·{" "}
            <code className={styles.inlineCode}>npm run bench</code>
          </p>
        </div>
      </div>
    </section>
  );
}
