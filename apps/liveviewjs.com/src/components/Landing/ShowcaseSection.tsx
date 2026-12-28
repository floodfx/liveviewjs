import React from "react";
import Link from "@docusaurus/Link";
import styles from "../../pages/index.module.css";

interface ShowcaseItem {
  title: string;
  category: string;
  href: string;
  summary: string;
  tags: readonly string[];
}

const FLAGSHIP_APPS: readonly ShowcaseItem[] = [
  {
    title: "AI Agent Chat Studio",
    category: "AI & Streaming",
    href: "pathname:///examples/showcase/agent-chat/",
    summary:
      "Streaming LLM assistant with human-in-the-loop tool approvals, cancellation, BYOK, and WebGPU mode.",
    tags: ["startAsync", "Tool Approval", "PubSub"],
  },
  {
    title: "Multiplayer Presence Arena",
    category: "Multiplayer",
    href: "pathname:///examples/showcase/presence-room/",
    summary:
      "Live presence roster, typing indicators, workspace cards, reactions, and peer client views.",
    tags: ["PubSub", "Presence", "Multi-Client"],
  },
  {
    title: "HackerNews Live",
    category: "Live Feed",
    href: "pathname:///examples/showcase/hacker-news/",
    summary:
      "Real-time Firebase HN feed with URL-synced tabs, keyed rank movement diffs, and lazy comments.",
    tags: ["Keyed km", "assignAsync", "pushPatch"],
  },
  {
    title: "Wikipedia Firehose",
    category: "Telemetry",
    href: "pathname:///examples/showcase/live-dashboard/",
    summary:
      "Live Wikimedia SSE stream with O(1) bounded DOM streams, bot filter, pause/resume, and SVG sparkline.",
    tags: ["Streams", "Live SSE", "SVG"],
  },
  {
    title: "Shopify Storefront",
    category: "E-Commerce",
    href: "pathname:///examples/showcase/shop/",
    summary:
      "Live mock.shop GraphQL storefront with collection filters, quick-view variants, cart drawer, and Zod checkout.",
    tags: ["GraphQL", "assignAsync", "Zod"],
  },
  {
    title: "SQLite Query Notebook",
    category: "Data Tools",
    href: "pathname:///examples/showcase/sqlite-studio/",
    summary:
      "Interactive SQL editor running real SQLite WASM in-browser with preset queries, charts, and CSV uploads.",
    tags: ["SQLite WASM", "CSV Uploads", "Keyed Rows"],
  },
  {
    title: "Classic TodoMVC",
    category: "Productivity",
    href: "pathname:///examples/showcase/todos/",
    summary:
      "URL-synced filter tabs, keyed priority sorting, inline editing, and OPFS SQLite WASM persistence.",
    tags: ["SQLite OPFS", "Keyed Sort", "pushPatch"],
  },
];

export default function ShowcaseSection(): JSX.Element {
  return (
    <section
      className={`${styles.section} ${styles.sectionSubtle}`}
      aria-labelledby="flagship-apps"
    >
      <div className={styles.container}>
        <div className={styles.sectionHeaderRow}>
          <div className={styles.sectionHeader}>
            <span className={styles.eyebrow}>7 Flagship Showcase Apps</span>
            <h2 id="flagship-apps" className={styles.sectionTitle}>
              Real applications — live in your browser right now.
            </h2>
            <p className={styles.sectionSubtitle}>
              Every showcase below runs the full LiveViewJS engine inside a browser Web Worker via{" "}
              <code>liveviewjs/wasm</code> — complete with syntax-highlighted TSX source tabs.
            </p>
          </div>
          <Link
            className={styles.headerActionLink}
            to="pathname:///examples/"
            target="_self"
          >
            Browse all 20 interactive TSX patterns →
          </Link>
        </div>

        <div className={styles.showcaseGrid}>
          {FLAGSHIP_APPS.map((app) => (
            <Link
              key={app.href}
              to={app.href}
              target="_self"
              className={styles.showcaseCard}
            >
              <div className={styles.showcaseTop}>
                <span className={styles.showcaseCategory}>{app.category}</span>
                <span className={styles.showcaseArrow} aria-hidden="true">
                  →
                </span>
              </div>
              <h3 className={styles.showcaseTitle}>{app.title}</h3>
              <p className={styles.showcaseSummary}>{app.summary}</p>
              <div className={styles.showcaseTags}>
                {app.tags.map((tag) => (
                  <span key={tag} className={styles.showcaseTag}>
                    {tag}
                  </span>
                ))}
              </div>
            </Link>
          ))}

          <Link
            to="pathname:///examples/"
            target="_self"
            className={`${styles.showcaseCard} ${styles.showcaseCardMore}`}
          >
            <div className={styles.showcaseTop}>
              <span className={styles.showcaseCategoryAccent}>Pattern Library</span>
              <span className={styles.showcaseArrowAccent} aria-hidden="true">
                →
              </span>
            </div>
            <h3 className={styles.showcaseTitle}>+ 20 Interactive TSX Patterns</h3>
            <p className={styles.showcaseSummary}>
              Explore Forms &amp; Zod, Streams, Async, JS Commands, Client Hooks, Chunked Uploads,
              PubSub, QR Codes, Maps, and Typed Routing — all interactive in WASM.
            </p>
            <span className={styles.showcaseMoreCta}>Open Examples Gallery →</span>
          </Link>
        </div>
      </div>
    </section>
  );
}
