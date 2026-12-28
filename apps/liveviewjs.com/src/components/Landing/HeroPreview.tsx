import React, { useRef, useState } from "react";
import Link from "@docusaurus/Link";
import LiveExample from "@site/src/components/LiveExample";
import styles from "../../pages/index.module.css";

interface HeroDemoItem {
  id: string;
  label: string;
  path: string;
  title: string;
  badge: string;
  fileLabel: string;
}

const HERO_DEMOS: readonly HeroDemoItem[] = [
  {
    id: "counter",
    label: "Counter",
    path: "/counter",
    title: "LiveViewJS Counter live WASM preview",
    badge: "93 B diff · live WASM",
    fileLabel: "counterTsx.tsx",
  },
  {
    id: "qr-code",
    label: "QR Code",
    path: "/qr-code",
    title: "LiveViewJS Live SVG QR Code WASM preview",
    badge: "Live SVG · live WASM",
    fileLabel: "qrCodeTsx.tsx",
  },
  {
    id: "table",
    label: "Sortable Table",
    path: "/table",
    title: "LiveViewJS Sortable Table keyed diff WASM preview",
    badge: "Keyed km · live WASM",
    fileLabel: "sortableTableTsx.tsx",
  },
];

export default function HeroPreview(): JSX.Element {
  const [activeIndex, setActiveIndex] = useState(0);
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const activeDemo = HERO_DEMOS[activeIndex];

  const handleKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    const count = HERO_DEMOS.length;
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
    setActiveIndex(nextIndex);
    tabRefs.current[nextIndex]?.focus();
  };

  return (
    <div className={styles.previewShell}>
      <div className={styles.previewHeader}>
        <div
          className={styles.previewTabs}
          role="tablist"
          aria-label="Interactive WASM previews"
          onKeyDown={handleKeyDown}
        >
          {HERO_DEMOS.map((demo, index) => {
            const selected = index === activeIndex;
            return (
              <button
                key={demo.id}
                ref={(el) => {
                  tabRefs.current[index] = el;
                }}
                id={`hero-preview-tab-${demo.id}`}
                type="button"
                role="tab"
                aria-selected={selected}
                tabIndex={selected ? 0 : -1}
                className={styles.previewTab}
                onClick={() => setActiveIndex(index)}
              >
                {demo.label}
              </button>
            );
          })}
        </div>
        <span className={styles.previewBadge}>
          <span className={styles.liveDot} aria-hidden="true" />
          {activeDemo.badge}
        </span>
      </div>

      <div
        className={styles.previewViewport}
        role="tabpanel"
        aria-labelledby={`hero-preview-tab-${activeDemo.id}`}
      >
        <LiveExample
          key={activeDemo.id}
          path={activeDemo.path}
          title={activeDemo.title}
          height={355}
          loading="eager"
          bare
        />
      </div>

      <div className={styles.previewFooter}>
        <span className={styles.previewFooterMeta}>
          Running <code>{activeDemo.fileLabel}</code> in a local Web Worker · Zero backend
        </span>
        <Link
          className={styles.previewFooterLink}
          to="pathname:///examples/"
          target="_self"
        >
          All 27 demos →
        </Link>
      </div>
    </div>
  );
}
