/**
 * Shared browser UI controller for the Examples Gallery "Live Demo | TSX Source" tabs
 * and the 1-click "Copy TSX" button.
 * Stores active tab mode on `document.documentElement` (outside `[data-phx-main]`) so
 * toggling to TSX Source and back never unmounts or disconnects the running LiveView.
 */
async function copyTextToClipboard(text: string): Promise<boolean> {
  if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fallback below when clipboard permission is unavailable
    }
  }
  try {
    const textarea = document.createElement("textarea");
    textarea.value = text;
    textarea.setAttribute("readonly", "");
    textarea.style.position = "fixed";
    textarea.style.opacity = "0";
    textarea.style.pointerEvents = "none";
    document.body.appendChild(textarea);
    textarea.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

export function initGalleryTabsUi(): void {
  const copyTimers = new WeakMap<HTMLButtonElement, number>();

  const setMode = (mode: "live" | "source") => {
    const isSource = mode === "source";
    document.documentElement.classList.toggle("gallery-mode-source", isSource);
    document.querySelectorAll<HTMLButtonElement>("[data-gallery-tab]").forEach((btn) => {
      const active = btn.dataset.galleryTab === mode;
      btn.setAttribute("aria-selected", active ? "true" : "false");
      btn.classList.toggle("is-active", active);
    });
  };

  document.addEventListener("click", (event) => {
    if (!(event.target instanceof Element)) return;

    const tabTarget = event.target.closest<HTMLButtonElement>("[data-gallery-tab]");
    if (tabTarget) {
      const mode = tabTarget.dataset.galleryTab === "source" ? "source" : "live";
      setMode(mode);
      return;
    }

    const copyBtn = event.target.closest<HTMLButtonElement>("#copy-tsx-btn");
    if (copyBtn) {
      const panel = copyBtn.closest("#tsx-source-panel");
      const rawSource =
        copyBtn.dataset.rawSource ?? panel?.querySelector("code")?.textContent ?? "";
      if (!rawSource) return;

      void copyTextToClipboard(rawSource).then((copied) => {
        if (!copied) return;
        const label = copyBtn.querySelector<HTMLElement>("[data-copy-label]");
        if (label) {
          label.textContent = "Copied!";
        } else {
          copyBtn.textContent = "Copied!";
        }
        copyBtn.classList.add("is-copied");
        const existingTimer = copyTimers.get(copyBtn);
        if (existingTimer !== undefined) {
          window.clearTimeout(existingTimer);
        }
        const timer = window.setTimeout(() => {
          if (label) {
            label.textContent = "Copy TSX";
          } else {
            copyBtn.textContent = "Copy TSX";
          }
          copyBtn.classList.remove("is-copied");
          copyTimers.delete(copyBtn);
        }, 2000);
        copyTimers.set(copyBtn, timer);
      });
    }
  });

  let lastPathname = window.location.pathname;
  window.addEventListener("phx:page-loading-stop", () => {
    if (window.location.pathname !== lastPathname) {
      lastPathname = window.location.pathname;
      setMode("live");
    }
  });
}
