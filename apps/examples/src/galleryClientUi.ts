/**
 * Shared browser UI controller for the Examples Gallery "Live Demo | TSX Source" tabs.
 * Stores active tab mode on `document.documentElement` (outside `[data-phx-main]`) so
 * toggling to TSX Source and back never unmounts or disconnects the running LiveView.
 */
export function initGalleryTabsUi(): void {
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
    const target = event.target instanceof Element ? event.target.closest<HTMLButtonElement>("[data-gallery-tab]") : null;
    if (!target) return;
    const mode = target.dataset.galleryTab === "source" ? "source" : "live";
    setMode(mode);
  });

  let lastPathname = window.location.pathname;
  window.addEventListener("phx:page-loading-stop", () => {
    if (window.location.pathname !== lastPathname) {
      lastPathname = window.location.pathname;
      setMode("live");
    }
  });
}
