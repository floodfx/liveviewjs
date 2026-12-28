import React from "react";
import Link from "@docusaurus/Link";
import styles from "../../pages/index.module.css";

export default function DeveloperExperienceSection(): JSX.Element {
  return (
    <section
      className={`${styles.section} ${styles.sectionSubtle}`}
      aria-labelledby="developer-simplicity"
    >
      <div className={styles.container}>
        <div className={styles.sectionHeader}>
          <span className={styles.eyebrow}>Engineered for Clarity</span>
          <h2 id="developer-simplicity" className={styles.sectionTitle}>
            Developer simplicity first — with strict contracts everywhere.
          </h2>
        </div>

        <div className={styles.dxGrid}>
          <div className={styles.dxCard}>
            <div className={styles.dxIconWrap} aria-hidden="true">
              <svg
                viewBox="0 0 24 24"
                width="20"
                height="20"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <polyline points="16 18 22 12 16 6" />
                <polyline points="8 6 2 12 8 18" />
              </svg>
            </div>
            <h3 className={styles.dxTitle}>End-to-End TypeScript</h3>
            <p className={styles.dxBody}>
              Strictly typed assigns, events, info messages, route params,{" "}
              <code>defineHooks()</code>, and Zod form changesets keep refactors safe from{" "}
              <code>mount()</code> straight through <code>render()</code>.
            </p>
            <Link className={styles.inlineLink} to="/docs/overview/introduction">
              Explore the TSX API →
            </Link>
          </div>

          <div className={styles.dxCard}>
            <div className={styles.dxIconWrap} aria-hidden="true">
              <svg
                viewBox="0 0 24 24"
                width="20"
                height="20"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
                <polyline points="9 12 11 14 15 10" />
              </svg>
            </div>
            <h3 className={styles.dxTitle}>Phoenix 1.2.18 Wire Parity</h3>
            <p className={styles.dxBody}>
              Differentially oracle-tested against the live Phoenix LiveView <code>1.2.18</code>{" "}
              server across 21 browser scenarios and 3 runtimes (Node, Bun, <code>workerd</code>)
              with zero console or protocol errors.
            </p>
            <Link className={styles.inlineLink} to="/docs/misc/protocol-and-compatibility">
              Protocol &amp; Compatibility ledger →
            </Link>
          </div>

          <div className={styles.dxCard}>
            <div className={styles.dxIconWrap} aria-hidden="true">
              <svg
                viewBox="0 0 24 24"
                width="20"
                height="20"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                <polyline points="14 2 14 8 20 8" />
                <line x1="8" y1="13" x2="16" y2="13" />
                <line x1="8" y1="17" x2="13" y2="17" />
              </svg>
            </div>
            <h3 className={styles.dxTitle}>IDE &amp; Agent Ready</h3>
            <p className={styles.dxBody}>
              Because every view lives in a single typed file, strict TypeScript contracts,{" "}
              <code>AGENTS.md</code>, <code>llms.txt</code>, <code>llms-full.txt</code>, and 66
              clean <code>.md</code> doc mirrors make LiveViewJS naturally friendly to IDEs and
              coding agents too.
            </p>
            <Link className={styles.inlineLink} to="pathname:///llms.txt" target="_self">
              View llms.txt index →
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}
