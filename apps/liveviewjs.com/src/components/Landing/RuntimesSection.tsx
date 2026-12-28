import React from "react";
import Link from "@docusaurus/Link";
import styles from "../../pages/index.module.css";

interface RuntimeItem {
  name: string;
  pkg: string;
}

const RUNTIMES: readonly RuntimeItem[] = [
  { name: "Node.js", pkg: "liveviewjs/node" },
  { name: "Bun", pkg: "liveviewjs/bun" },
  { name: "Cloudflare Workers", pkg: "liveviewjs/workerd" },
  { name: "Browser WASM", pkg: "liveviewjs/wasm" },
];

export default function RuntimesSection(): JSX.Element {
  return (
    <section className={`${styles.section} ${styles.sectionSubtle} ${styles.sectionCompact}`}>
      <div className={styles.container}>
        <div className={styles.sectionHeaderRow}>
          <h2 id="runtimes" className={styles.sectionTitle}>
            Runtimes
          </h2>
          <Link className={styles.headerActionLink} to="/docs/overview/runtimes">
            Docs →
          </Link>
        </div>

        <ul className={styles.runtimeStrip} role="list">
          {RUNTIMES.map((rt) => (
            <li key={rt.pkg} className={styles.runtimePill}>
              <span className={styles.runtimeName}>{rt.name}</span>
              <code className={styles.runtimePkg}>{rt.pkg}</code>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
