import React, { useEffect, useRef, useState } from "react";
import Link from "@docusaurus/Link";
import styles from "../../pages/index.module.css";

export default function ZeroLatencySection(): JSX.Element {
  const [modalOpen, setModalOpen] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [shaking, setShaking] = useState(false);
  const [lastCmd, setLastCmd] = useState('JS.show("#modal").transition("fade-in")');
  const shakeTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (shakeTimerRef.current) window.clearTimeout(shakeTimerRef.current);
    };
  }, []);

  const triggerShake = () => {
    setShaking(false);
    setLastCmd('JS.transition("#badge", "shake", { time: 380 })');
    if (shakeTimerRef.current) window.clearTimeout(shakeTimerRef.current);
    window.requestAnimationFrame(() => {
      setShaking(true);
      shakeTimerRef.current = window.setTimeout(() => setShaking(false), 420);
    });
  };

  return (
    <section id="zero-latency-ui" className={styles.editorialSection}>
      <div className={`${styles.container} ${styles.editorialGrid}`}>
        <div className={styles.rail}>
          <h2 className={styles.railTitle}>ZERO-LATENCY UI</h2>
          <p className={styles.railCopy}>
            Open modals, slide drawers, and toggle classes instantaneously on the client without a
            server round-trip.
          </p>
          <Link className={styles.railLink} to="/docs/js-commands/overview">
            JS commands docs ↗
          </Link>
        </div>

        <div className={styles.stage}>
          <p className={styles.microPrompt}>
            <span className={styles.promptCaret}>▸</span>
            trigger client UI commands and watch the network meter.
          </p>

          <div className={styles.jsStage}>
            <div className={styles.jsToolbar}>
              <div className={styles.jsButtons}>
                <button
                  type="button"
                  className={styles.secondaryBtn}
                  onClick={() => {
                    setModalOpen(true);
                    setLastCmd('JS.show("#modal", { transition: "fade-in" })');
                  }}
                >
                  JS.show(&quot;#modal&quot;)
                </button>
                <button
                  type="button"
                  className={styles.secondaryBtn}
                  onClick={() => {
                    setDrawerOpen((open) => !open);
                    setLastCmd('JS.toggle("#drawer", { in: "slide-in", out: "slide-out" })');
                  }}
                >
                  JS.toggle(&quot;#drawer&quot;)
                </button>
                <button type="button" className={styles.secondaryBtn} onClick={triggerShake}>
                  JS.transition(&quot;#badge&quot;, &quot;shake&quot;)
                </button>
              </div>

              <div className={styles.zeroMeter} data-testid="zero-latency-meter">
                <span>Network traffic: 0 B sent · 0 ms server wait</span>
              </div>
            </div>

            <div className={styles.jsViewport}>
              <div className={styles.jsMockContent}>
                <div>
                  <div style={{ fontFamily: "var(--mono)", fontSize: "0.75rem", color: "var(--ink-dim)" }}>
                    PREVIEW VIEWPORT
                  </div>
                  <div style={{ fontSize: "0.95rem", fontWeight: 600, color: "#f8fafc", marginTop: "0.2rem" }}>
                    Server state stays untouched while client UI responds immediately.
                  </div>
                </div>
                <span
                  id="js-demo-badge"
                  className={styles.jsPulseBadge}
                  data-shake={shaking ? "true" : undefined}
                >
                  <span className={styles.heroDot} />
                  status: live
                </span>
              </div>

              <div
                style={{
                  fontFamily: "var(--mono)",
                  fontSize: "0.76rem",
                  color: "var(--teal-bright)",
                  borderTop: "1px solid var(--border)",
                  paddingTop: "0.75rem",
                }}
              >
                last command: <code>{lastCmd}</code>
              </div>

              {drawerOpen ? (
                <aside className={styles.jsDrawer} data-testid="js-demo-drawer">
                  <div>
                    <div className={styles.paneLabelRow} style={{ marginBottom: "0.65rem" }}>
                      <span>#drawer</span>
                      <span className={styles.statusOk}>0 B</span>
                    </div>
                    <p style={{ margin: 0, fontSize: "0.84rem", color: "var(--ink-muted)" }}>
                      Opened synchronously on the client via <code>JS.toggle</code>.
                    </p>
                  </div>
                  <button
                    type="button"
                    className={styles.secondaryBtn}
                    onClick={() => {
                      setDrawerOpen(false);
                      setLastCmd('JS.hide("#drawer")');
                    }}
                  >
                    Close drawer
                  </button>
                </aside>
              ) : null}

              {modalOpen ? (
                <div className={styles.jsModalBackdrop} data-testid="js-demo-modal">
                  <div className={styles.jsModalCard} role="dialog" aria-label="JS.show modal">
                    <div className={styles.paneLabelRow} style={{ marginBottom: "0.65rem" }}>
                      <span>#modal</span>
                      <span className={styles.statusOk}>0 ms</span>
                    </div>
                    <p style={{ margin: "0 0 1rem", fontSize: "0.86rem", color: "var(--ink-muted)" }}>
                      Rendered in place with zero network request and zero server latency.
                    </p>
                    <button
                      type="button"
                      className={styles.primaryBtn}
                      onClick={() => {
                        setModalOpen(false);
                        setLastCmd('JS.hide("#modal")');
                      }}
                    >
                      Dismiss
                    </button>
                  </div>
                </div>
              ) : null}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
