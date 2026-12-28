import React, { useEffect, useRef, useState } from "react";
import Link from "@docusaurus/Link";
import LiveExample from "@site/src/components/LiveExample";
import styles from "../../pages/index.module.css";

const HERO_EMBED_COMPACT_CSS = `
.gallery-content {
  margin-top: 0.75rem !important;
  margin-bottom: 0.75rem !important;
  padding-left: 0.85rem !important;
  padding-right: 0.85rem !important;
}
#gallery-view-tabs {
  margin-bottom: 0.65rem !important;
}
#tsx-qr-code {
  padding: 1.05rem !important;
}
#tsx-qr-code h1 {
  font-size: 1.15rem !important;
}
#tsx-qr-code > .grid {
  margin-top: 0.75rem !important;
  gap: 0.85rem !important;
}
#tsx-qr-code form > * + * {
  margin-top: 0.6rem !important;
}
#tsx-qr-code #qr-code-svg {
  width: 178px !important;
  height: 178px !important;
}
@media (min-width: 460px) {
  #tsx-qr-code > .grid {
    grid-template-columns: minmax(0, 1.12fr) minmax(0, 0.88fr) !important;
    align-items: center !important;
  }
  #tsx-qr-code > .grid > div:last-child {
    padding: 0.9rem !important;
  }
}
@media (max-width: 459px) {
  #tsx-qr-code > .grid {
    display: flex !important;
    flex-direction: column-reverse !important;
  }
  #tsx-qr-code > .grid > div:last-child {
    padding: 0.75rem !important;
  }
  #tsx-qr-code #qr-code-svg {
    width: 156px !important;
    height: 156px !important;
  }
}
`;

interface HeroDemoItem {
  id: string;
  label: string;
  path: string;
  title: string;
}

const HERO_DEMOS: readonly HeroDemoItem[] = [
  {
    id: "qr-code",
    label: "QR Code",
    path: "/qr-code",
    title: "LiveViewJS QR Code live preview",
  },
  {
    id: "todos",
    label: "Todos",
    path: "/showcase/todos",
    title: "LiveViewJS Todos live preview",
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
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const activeDemo = HERO_DEMOS[activeIndex];

  useEffect(() => {
    const iframe = viewportRef.current?.querySelector("iframe");
    if (!iframe) {
      return;
    }

    const injectCompactCss = () => {
      try {
        const doc = iframe.contentDocument;
        if (!doc?.head || doc.getElementById("lv-hero-compact-css")) {
          return;
        }
        const styleEl = doc.createElement("style");
        styleEl.id = "lv-hero-compact-css";
        styleEl.textContent = HERO_EMBED_COMPACT_CSS;
        doc.head.appendChild(styleEl);
      } catch {
        // Ignore cross-origin access errors if ever hosted externally.
      }
    };

    iframe.addEventListener("load", injectCompactCss);
    if (iframe.contentDocument?.readyState === "complete") {
      injectCompactCss();
    }
    return () => {
      iframe.removeEventListener("load", injectCompactCss);
    };
  }, [activeDemo.id]);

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
        ref={viewportRef}
        className={styles.previewViewport}
        role="tabpanel"
        aria-labelledby={`hero-preview-tab-${activeDemo.id}`}
      >
        <LiveExample
          key={activeDemo.id}
          path={activeDemo.path}
          title={activeDemo.title}
          height={440}
          loading="eager"
          bare
        />
      </div>
    </div>
  );
}
