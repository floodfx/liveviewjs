import React, { useCallback, useEffect, useId, useRef, useState } from "react";
import styles from "../../pages/index.module.css";

interface CopyCommandPillProps {
  command?: string;
  label?: string;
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
  textarea.style.cssText = "position:fixed;inset-block-start:0;opacity:0;pointer-events:none;";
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

export default function CopyCommandPill({
  command = "npx create-liveviewjs",
  label = "Copy scaffold command",
  variant = "hero",
}: CopyCommandPillProps): JSX.Element {
  const codeId = useId();
  const [status, setStatus] = useState<"idle" | "copied" | "failed">("idle");
  const [announcement, setAnnouncement] = useState("");
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastAnnouncementRef = useRef("");

  useEffect(() => {
    return () => {
      if (timerRef.current) {
        clearTimeout(timerRef.current);
      }
    };
  }, []);

  const announce = useCallback((nextStatus: "copied" | "failed") => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
    }
    setStatus(nextStatus);
    let message = nextStatus === "copied" ? "Copied!" : "Copy failed";
    if (message === lastAnnouncementRef.current) {
      // Differentiate consecutive identical announcements for VoiceOver live regions.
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
    try {
      if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(command);
        announce("copied");
        return;
      }
      if (legacyCopyText(command)) {
        announce("copied");
        return;
      }
      announce("failed");
    } catch {
      if (legacyCopyText(command)) {
        announce("copied");
      } else {
        announce("failed");
      }
    }
  }, [announce, command]);

  return (
    <div
      className={
        variant === "cta" ? `${styles.commandPill} ${styles.commandPillCta}` : styles.commandPill
      }
    >
      <span className={styles.commandPrompt} aria-hidden="true">
        $
      </span>
      <code id={codeId} className={styles.commandText}>
        {command}
      </code>
      <span className={styles.copyControl}>
        <button
          type="button"
          className={styles.copyButton}
          onClick={handleCopy}
          aria-label={label}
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
              <span>Copied!</span>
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
  );
}
