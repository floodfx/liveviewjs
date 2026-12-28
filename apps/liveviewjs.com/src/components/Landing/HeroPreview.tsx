import React, { useRef, useState } from "react";
import Link from "@docusaurus/Link";
import LiveExample from "@site/src/components/LiveExample";
import styles from "../../pages/index.module.css";

interface HeroDemoItem {
  id: string;
  label: string;
  path: string;
  title: string;
}

const HERO_DEMOS: readonly HeroDemoItem[] = [
  {
    id: "counter",
    label: "Counter",
    path: "/counter",
    title: "LiveViewJS Counter live preview",
  },
  {
    id: "qr-code",
    label: "QR Code",
    path: "/qr-code",
    title: "LiveViewJS QR Code live preview",
  },
  {
    id: "table",
    label: "Table",
    path: "/table",
    title: "LiveViewJS Table live preview",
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
          aria-label="Live previews"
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
        <Link
          className={styles.previewOpenLink}
          to={`pathname:///examples${activeDemo.path}/`}
          target="_self"
          aria-label={`Open ${activeDemo.label} demo`}
        >
          Open ↗
        </Link>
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
          height={360}
          loading="eager"
          bare
        />
      </div>
    </div>
  );
}
