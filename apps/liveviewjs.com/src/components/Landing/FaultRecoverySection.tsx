import React, { useEffect, useRef, useState } from "react";
import styles from "../../pages/index.module.css";

type ConnState = "connected" | "dropped" | "rejoining" | "recovered";

export default function FaultRecoverySection(): JSX.Element {
  const [title, setTitle] = useState("API latency spike in us-east");
  const [notes, setNotes] = useState("Rolling back gateway pool and checking p95 queue depth.");
  const [connState, setConnState] = useState<ConnState>("connected");
  const [socketId, setSocketId] = useState("lv:8f2a");
  const [logLine, setLogLine] = useState("Socket connected. Form changes are buffered automatically.");
  const timersRef = useRef<number[]>([]);

  useEffect(() => {
    return () => {
      timersRef.current.forEach((t) => window.clearTimeout(t));
    };
  }, []);

  const handleDrop = () => {
    timersRef.current.forEach((t) => window.clearTimeout(t));
    timersRef.current = [];
    setConnState("dropped");
    setLogLine("Socket dropped (simulating deploy restart). Draft input stays intact in DOM...");

    const t1 = window.setTimeout(() => {
      setConnState("rejoining");
      setLogLine("Rejoining server and replaying phx-auto-recover payload...");
    }, 650);

    const t2 = window.setTimeout(() => {
      const nextId = `lv:${Math.floor(0x1000 + Math.random() * 0xefff).toString(16)}`;
      setSocketId(nextId);
      setConnState("recovered");
      setLogLine(
        `phx-auto-recover replayed on ${nextId}: {"title":${JSON.stringify(title)},"notes":${JSON.stringify(notes)}}`
      );
    }, 1150);

    timersRef.current.push(t1, t2);
  };

  const statusBadge =
    connState === "dropped" ? (
      <span className={styles.statusError}>○ Socket dropped</span>
    ) : connState === "rejoining" ? (
      <span className={styles.statusWarn}>◐ Rejoining...</span>
    ) : connState === "recovered" ? (
      <span className={styles.statusOk} data-testid="recovery-status">
        ● Reconnected ({socketId}) · 2 dirty fields restored
      </span>
    ) : (
      <span className={styles.statusOk} data-testid="recovery-status">
        ● Connected · socket {socketId}
      </span>
    );

  return (
    <section id="fault-recovery" className={styles.editorialSection}>
      <div className={`${styles.container} ${styles.editorialGrid}`}>
        <div className={styles.rail}>
          <h2 className={styles.railTitle}>FAULT RECOVERY</h2>
          <p className={styles.railCopy}>
            When a mobile connection drops or a deploy restarts a server, active forms reconnect
            and recover typed input automatically.
          </p>
        </div>

        <div className={styles.stage}>
          <p className={styles.microPrompt}>
            <span className={styles.promptCaret}>▸</span>
            edit the draft fields below, then drop the connection.
          </p>

          <div className={styles.recoveryBox}>
            <div className={styles.recoveryHeader}>
              {statusBadge}
              <button
                type="button"
                className={styles.secondaryBtn}
                onClick={handleDrop}
                disabled={connState === "dropped" || connState === "rejoining"}
              >
                ⚡ Drop Connection
              </button>
            </div>

            <div
              className={styles.recoveryBody}
              data-offline={connState === "dropped" || connState === "rejoining" ? "true" : undefined}
            >
              <div className={styles.formField}>
                <label className={styles.formLabel} htmlFor="recovery-title">
                  Incident title
                </label>
                <input
                  id="recovery-title"
                  type="text"
                  className={styles.darkInput}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                />
              </div>

              <div className={styles.formField} style={{ marginBottom: 0 }}>
                <label className={styles.formLabel} htmlFor="recovery-notes">
                  Notes
                </label>
                <textarea
                  id="recovery-notes"
                  className={styles.darkInput}
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                />
              </div>

              <div className={styles.recoveryLog} data-testid="recovery-log">
                {logLine}
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
