import React from "react";
import Link from "@docusaurus/Link";
import styles from "../../pages/index.module.css";

interface RuntimeCardItem {
  name: string;
  version: string;
  subpath: string;
  primitives: string;
  description: string;
}

const RUNTIMES: readonly RuntimeCardItem[] = [
  {
    name: "Node.js",
    version: "v24+",
    subpath: "liveviewjs/node",
    primitives: "serveNode · Express · RedisPubSub",
    description:
      "Production HTTP + ws server, filesystem route discovery, and optional RedisPubSub for horizontal scale.",
  },
  {
    name: "Bun",
    version: "v1.3.11+",
    subpath: "liveviewjs/bun",
    primitives: "serveBun · BunWebSocketAdaptor",
    description:
      "Runs directly on native Bun.serve WebSockets with 6.1 µs p50 counter diffs and 4.9 KB heap/socket.",
  },
  {
    name: "Cloudflare Workers",
    version: "workerd",
    subpath: "liveviewjs/workerd",
    primitives: "WebSocketPair · Durable Objects",
    description:
      "Zero-Node Web Standards core with WebCrypto HMAC sessions and edge Durable Object routing helpers.",
  },
  {
    name: "Browser WASM",
    version: "Web Worker",
    subpath: "liveviewjs/wasm",
    primitives: "BroadcastChannelPubSub · renderStaticRoutes",
    description:
      "Host the entire LiveViewJS engine client-side for static sites, offline-first apps, and zero-host demos.",
  },
];

export default function RuntimesSection(): JSX.Element {
  return (
    <section className={styles.section} aria-labelledby="run-anywhere">
      <div className={styles.container}>
        <div className={styles.sectionHeaderRow}>
          <div className={styles.sectionHeader}>
            <span className={styles.eyebrow}>Run Anywhere</span>
            <h2 id="run-anywhere" className={styles.sectionTitle}>
              Same LiveView TSX. Four production runtimes.
            </h2>
            <p className={styles.sectionSubtitle}>
              The core engine and Web Standard handler (<code>liveviewjs/web</code>) have zero
              Node-only dependencies. Swap the adapter and PubSub (<code>BroadcastChannelPubSub</code>{" "}
              or <code>RedisPubSub</code>) without touching your LiveViews.
            </p>
          </div>
          <Link className={styles.headerActionLink} to="/docs/overview/runtimes">
            Packages &amp; Runtimes guide →
          </Link>
        </div>

        <div className={styles.runtimeGrid}>
          {RUNTIMES.map((rt) => (
            <div key={rt.subpath} className={styles.runtimeCard}>
              <div className={styles.runtimeTop}>
                <h3 className={styles.runtimeName}>{rt.name}</h3>
                <span className={styles.runtimeVersion}>{rt.version}</span>
              </div>
              <code className={styles.runtimeSubpath}>{rt.subpath}</code>
              <p className={styles.runtimeDescription}>{rt.description}</p>
              <div className={styles.runtimePrimitives}>{rt.primitives}</div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
