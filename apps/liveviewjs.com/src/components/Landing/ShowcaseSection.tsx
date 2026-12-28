import React from "react";
import Link from "@docusaurus/Link";
import styles from "../../pages/index.module.css";

interface ShowcaseItem {
  title: string;
  label: string;
  href: string;
  featured?: boolean;
}

const SHOWCASE_ITEMS: readonly ShowcaseItem[] = [
  {
    title: "Agent Chat",
    label: "Streaming",
    href: "pathname:///examples/showcase/agent-chat/",
  },
  {
    title: "Presence",
    label: "Multiplayer",
    href: "pathname:///examples/showcase/presence-room/",
  },
  {
    title: "HackerNews",
    label: "Live feed",
    href: "pathname:///examples/showcase/hacker-news/",
  },
  {
    title: "Wikimedia",
    label: "Firehose",
    href: "pathname:///examples/showcase/live-dashboard/",
  },
  {
    title: "Storefront",
    label: "Shopify",
    href: "pathname:///examples/showcase/shop/",
  },
  {
    title: "SQLite",
    label: "Notebook",
    href: "pathname:///examples/showcase/sqlite-studio/",
  },
  {
    title: "TodoMVC",
    label: "Tasks",
    href: "pathname:///examples/showcase/todos/",
  },
  {
    title: "+20 Patterns",
    label: "Gallery",
    href: "pathname:///examples/",
    featured: true,
  },
];

export default function ShowcaseSection(): JSX.Element {
  return (
    <section className={`${styles.section} ${styles.sectionSubtle}`}>
      <div className={styles.container}>
        <div className={styles.sectionHeaderRow}>
          <h2 id="examples" className={styles.sectionTitle}>
            Examples
          </h2>
          <Link
            className={styles.headerActionLink}
            to="pathname:///examples/"
            target="_self"
          >
            View all 27 →
          </Link>
        </div>

        <ul className={styles.showcaseGrid} role="list">
          {SHOWCASE_ITEMS.map((item) => (
            <li key={item.title} className={styles.showcaseListItem}>
              <Link
                to={item.href}
                target="_self"
                className={
                  item.featured
                    ? `${styles.showcaseCard} ${styles.showcaseCardMore}`
                    : styles.showcaseCard
                }
              >
                <div className={styles.showcaseCardBody}>
                  <h3 className={styles.showcaseTitle}>{item.title}</h3>
                  <span
                    className={
                      item.featured
                        ? styles.showcaseLabelAccent
                        : styles.showcaseLabel
                    }
                  >
                    {item.label}
                  </span>
                </div>
                <span
                  className={
                    item.featured
                      ? styles.showcaseArrowAccent
                      : styles.showcaseArrow
                  }
                  aria-hidden="true"
                >
                  →
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
