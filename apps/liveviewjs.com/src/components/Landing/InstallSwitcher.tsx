import React, { useCallback, useEffect, useId, useRef, useState } from "react";
import styles from "../../pages/index.module.css";

type InstallMode = "agent" | "terminal";

interface InstallModeSpec {
  id: InstallMode;
  label: string;
  prompt: string;
  command: string;
  copyLabel: string;
}

const INSTALL_MODES: readonly InstallModeSpec[] = [
  {
    id: "agent",
    label: "agent",
    prompt: "›",
    command:
      "Set up LiveViewJS from https://github.com/floodfx/liveviewjs and install its skill at skills/liveviewjs/SKILL.md.",
    copyLabel: "Copy agent setup prompt",
  },
  {
    id: "terminal",
    label: "terminal",
    prompt: "$",
    command: "npx create-liveviewjs@latest my-app && cd my-app && npm start",
    copyLabel: "Copy terminal install command",
  },
];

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

export default function InstallSwitcher(): JSX.Element {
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
      announce(legacyCopyText(text) ? "copied" : "failed");
    } catch {
      announce(legacyCopyText(text) ? "copied" : "failed");
    }
  }, [activeMode.command, announce]);

  return (
    <div className={styles.installSwitcher}>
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
        <code className={styles.commandText}>{activeMode.command}</code>
        <span className={styles.copyControl}>
          <button
            type="button"
            className={styles.copyButton}
            onClick={handleCopy}
            aria-label={activeMode.copyLabel}
            data-copied={status === "copied" ? "" : undefined}
          >
            {status === "copied" ? "copied" : status === "failed" ? "failed" : "copy"}
          </button>
          <span className={styles.srOnlyStatus} role="status" aria-live="polite">
            {announcement}
          </span>
        </span>
      </div>
    </div>
  );
}
