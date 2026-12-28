import React, { useMemo, useState } from "react";
import styles from "../../pages/playground.module.css";

export interface WireFrameRecord {
  id: number;
  direction: "in" | "out";
  event: string;
  bytes: number;
  payload: unknown;
  raw: string;
  hasKeyedMove: boolean;
  timestamp: number;
}

export interface WireTelemetryBarProps {
  frames: readonly WireFrameRecord[];
  connected: boolean;
  compileMs: number | null;
  staticHoisted: boolean;
  onClear: () => void;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  return `${(bytes / 1024).toFixed(2)} KB`;
}

function summarizePayload(frame: WireFrameRecord): string {
  if (frame.direction === "in" && frame.event === "phx_reply" && frame.payload && typeof frame.payload === "object") {
    const resp = (frame.payload as { response?: Record<string, unknown> }).response;
    if (resp && typeof resp === "object") {
      if ("diff" in resp) {
        return JSON.stringify({ diff: resp.diff });
      }
      if ("rendered" in resp) {
        return JSON.stringify({ rendered: resp.rendered });
      }
    }
  }
  if (frame.payload !== undefined) {
    try {
      return JSON.stringify(frame.payload);
    } catch {
      return frame.raw;
    }
  }
  return frame.raw;
}

export default function WireTelemetryBar({
  frames,
  connected,
  compileMs,
  staticHoisted,
  onClear,
}: WireTelemetryBarProps): JSX.Element {
  const [expanded, setExpanded] = useState(true);
  const [selectedId, setSelectedId] = useState<number | null>(null);

  const latestDiffFrame = useMemo(() => {
    for (let i = frames.length - 1; i >= 0; i--) {
      const f = frames[i];
      if (f.direction === "in" && (f.event === "diff" || f.event === "phx_reply")) {
        return f;
      }
    }
    return frames.length > 0 ? frames[frames.length - 1] : null;
  }, [frames]);

  const activeFrame = useMemo(() => {
    if (selectedId !== null) {
      const found = frames.find((f) => f.id === selectedId);
      if (found) return found;
    }
    return latestDiffFrame;
  }, [frames, latestDiffFrame, selectedId]);

  const activeSummary = useMemo(
    () => (activeFrame ? summarizePayload(activeFrame) : "Waiting for LiveView WebSocket frames…"),
    [activeFrame]
  );

  const recentFrames = useMemo(() => frames.slice(-8).reverse(), [frames]);

  return (
    <section className={styles.telemetryBar} aria-label="Live Wire Diff Telemetry">
      <div className={styles.telemetryHeader}>
        <div className={styles.telemetryStats}>
          <span
            className={
              connected ? `${styles.statusBadge} ${styles.statusConnected}` : styles.statusBadge
            }
            data-testid="playground-connection-status"
          >
            <span className={styles.statusDot} aria-hidden="true" />
            {connected ? "Connected" : "Connecting"}
          </span>

          <span className={styles.metricChip} data-testid="wire-last-bytes">
            <span className={styles.metricLabel}>Diff</span>
            <strong className={styles.metricValue}>
              {latestDiffFrame ? formatBytes(latestDiffFrame.bytes) : "—"}
            </strong>
          </span>

          <span className={styles.metricChip} data-testid="wire-frame-count">
            <span className={styles.metricLabel}>Frames</span>
            <strong className={styles.metricValue}>{frames.length}</strong>
          </span>

          {compileMs !== null && (
            <span className={styles.metricChip} title={staticHoisted ? "Static-hoisted template" : undefined}>
              <span className={styles.metricLabel}>Build</span>
              <strong className={styles.metricValue}>{compileMs} ms</strong>
            </span>
          )}

          {activeFrame?.hasKeyedMove && (
            <span className={styles.kmBadge} data-testid="wire-km-badge">
              km keyed move
            </span>
          )}
        </div>

        <div className={styles.telemetryActions}>
          <button
            type="button"
            className={styles.telemetryActionBtn}
            onClick={onClear}
            disabled={frames.length === 0}
          >
            Clear
          </button>
          <button
            type="button"
            className={styles.telemetryActionBtn}
            onClick={() => setExpanded((prev) => !prev)}
            aria-expanded={expanded}
          >
            {expanded ? "Hide JSON" : "Wire JSON"}
          </button>
        </div>
      </div>

      {expanded && (
        <div className={styles.telemetryBody}>
          <div className={styles.wirePayloadWrap}>
            <div className={styles.wirePayloadMeta}>
              <span>
                {activeFrame
                  ? `${activeFrame.direction === "in" ? "← Server" : "→ Client"} · ${activeFrame.event} · ${formatBytes(activeFrame.bytes)}`
                  : "Wire Diff Frame"}
              </span>
            </div>
            <pre className={styles.wirePayloadCode} data-testid="wire-diff-json">
              {activeSummary}
            </pre>
          </div>

          {recentFrames.length > 0 && (
            <div className={styles.frameHistory} role="list" aria-label="Recent WebSocket frames">
              {recentFrames.map((frame) => {
                const isSelected = activeFrame?.id === frame.id;
                return (
                  <button
                    key={frame.id}
                    type="button"
                    role="listitem"
                    onClick={() => setSelectedId(frame.id)}
                    className={
                      isSelected
                        ? `${styles.framePill} ${styles.framePillActive}`
                        : styles.framePill
                    }
                    title={frame.raw}
                  >
                    <span className={styles.frameDir}>
                      {frame.direction === "in" ? "←" : "→"}
                    </span>
                    <span className={styles.frameEvent}>{frame.event}</span>
                    <span className={styles.frameBytes}>{formatBytes(frame.bytes)}</span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
