import React, { useCallback, useEffect, useId, useRef, useState } from "react";
import styles from "../../pages/index.module.css";

type InstallMode = "terminal" | "agent";

interface InstallModeSpec {
  id: InstallMode;
  label: string;
  prompt: string;
  command: string;
  copyLabel: string;
}

const INSTALL_MODES: readonly InstallModeSpec[] = [
  {
    id: "terminal",
    label: "terminal",
    prompt: "$",
    command: "npx create-liveviewjs",
    copyLabel: "Copy terminal install command",
  },
  {
    id: "agent",
    label: "agent",
    prompt: "›",
    command: "Set up LiveViewJS in this project using https://liveviewjs.com/llms.txt",
    copyLabel: "Copy agent setup prompt",
  },
];

interface InstallSwitcherProps {
  variant?: "hero" | "cta";
}

function legacyCopyText(text: string): boolean {
  if (typeof document === "undefined") {
    return false;
  }
  const previousFocus = document.activeElement as HTMLElement | null;
  const textarea = document.createElement("textarea");
  textarea.value = text;
  textarea.setAttribute("readonly", "");
  textarea.style.cssText =
    "position:fixed;inset-block-start:0;opacity:0;pointer-events:none;";
  document.body.append(textarea);
  textarea.select();
  try {
    return document.execCommand("copy");
  } catch {
    return false;
  } finally {
    textarea.remove();
    previousFocus?.focus?.({ preventScroll: true });
  }
}

export default function InstallSwitcher({
  variant = "hero",
}: InstallSwitcherProps): JSX.Element {
  const baseId = useId();
  const [activeIndex, setActiveIndex] = useState(0);
  const [status, setStatus] = useState<"idle" | "copied" | "failed">("idle");
  const [announcement, setAnnouncement] = useState("");
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastAnnouncementRef = useRef("");

  const activeMode = INSTALL_MODES[activeIndex];

  useEffect(() => {
    return () => {
      if (timerRef.current) {
        clearTimeout(timerRef.current);
      }
    };
  }, []);

  const selectIndex = useCallback((nextIndex: number) => {
    setActiveIndex(nextIndex);
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    setStatus("idle");
    setAnnouncement("");
  }, []);

  const handleTabKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    const count = INSTALL_MODES.length;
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
    selectIndex(nextIndex);
    tabRefs.current[nextIndex]?.focus();
  };

  const announce = useCallback((nextStatus: "copied" | "failed") => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
    }
    setStatus(nextStatus);
    let message = nextStatus === "copied" ? "Copied to clipboard" : "Copy failed";
    if (message === lastAnnouncementRef.current) {
      message += "\u00A0";
    }
    lastAnnouncementRef.current = message;
    setAnnouncement(message);

    timerRef.current = setTimeout(() => {
      setStatus("idle");
      setAnnouncement("");
    }, 2000);
  }, []);

  const handleCopy = useCallback(async () => {
    const text = activeMode.command;
    try {
      if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
        announce("copied");
        return;
      }
      if (legacyCopyText(text)) {
        announce("copied");
        return;
      }
      announce("failed");
    } catch {
      if (legacyCopyText(text)) {
        announce("copied");
      } else {
        announce("failed");
      }
    }
  }, [activeMode.command, announce]);

  return (
    <div
      className={
        variant === "cta"
          ? `${styles.installSwitcher} ${styles.installSwitcherCta}`
          : styles.installSwitcher
      }
    >
      <div
        className={styles.installTabList}
        role="tablist"
        aria-label="Install mode"
        onKeyDown={handleTabKeyDown}
      >
        {INSTALL_MODES.map((mode, index) => {
          const selected = index === activeIndex;
          return (
            <button
              key={mode.id}
              ref={(el) => {
                tabRefs.current[index] = el;
              }}
              id={`${baseId}-tab-${mode.id}`}
              type="button"
              role="tab"
              aria-selected={selected}
              tabIndex={selected ? 0 : -1}
              className={styles.installTab}
              onClick={() => selectIndex(index)}
            >
              {mode.label}
            </button>
          );
        })}
      </div>

      <div
        className={styles.installBody}
        role="tabpanel"
        aria-labelledby={`${baseId}-tab-${activeMode.id}`}
      >
        <span className={styles.commandPrompt} aria-hidden="true">
          {activeMode.prompt}
        </span>
        <code
          className={
            activeMode.id === "agent"
              ? `${styles.commandText} ${styles.commandTextAgent}`
              : styles.commandText
          }
        >
          {activeMode.command}
        </code>
        <span className={styles.copyControl}>
          <button
            type="button"
            className={styles.copyButton}
            onClick={handleCopy}
            aria-label={activeMode.copyLabel}
            data-copied={status === "copied" ? "" : undefined}
            data-failed={status === "failed" ? "" : undefined}
          >
            {status === "copied" ? (
              <>
                <svg
                  className={styles.copyIcon}
                  viewBox="0 0 16 16"
                  width="14"
                  height="14"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <polyline points="3.5 8.5 6.5 11.5 12.5 4.5" />
                </svg>
                <span>Copied</span>
              </>
            ) : status === "failed" ? (
              <span>Failed</span>
            ) : (
              <>
                <svg
                  className={styles.copyIcon}
                  viewBox="0 0 16 16"
                  width="14"
                  height="14"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.7"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <rect x="5.5" y="5.5" width="8" height="8" rx="1.5" />
                  <path d="M3.5 10.5H3A1.5 1.5 0 0 1 1.5 9V3A1.5 1.5 0 0 1 3 1.5h6A1.5 1.5 0 0 1 10.5 3v.5" />
                </svg>
                <span>Copy</span>
              </>
            )}
          </button>
          <span className={styles.srOnlyStatus} role="status" aria-live="polite">
            {announcement}
          </span>
        </span>
      </div>
    </div>
  );
}
