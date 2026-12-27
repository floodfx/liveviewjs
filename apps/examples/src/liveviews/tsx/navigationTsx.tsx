import { createLiveView, Link } from "liveviewjs";
import { normalizeBasePath, withBasePath } from "../../galleryBasePath";

export type TsxNavigationContext = {
  tab: string;
};

export type TsxNavigationEvents =
  | { type: "save-and-patch" }
  | { type: "go-summary" };

export function createTsxNavigationLiveView(basePath: string = "") {
  const normalizedBase = normalizeBasePath(basePath);
  const workspacePath = withBasePath(normalizedBase, "/workspace");
  const summaryPath = withBasePath(normalizedBase, "/workspace/summary");

  return createLiveView<TsxNavigationContext, TsxNavigationEvents>({
    mount(socket) {
      socket.assign({ tab: "overview" });
    },
    handleParams(url, socket) {
      const tab = url.searchParams.get("tab") ?? "overview";
      socket.assign({ tab });
      socket.pageTitle(`Workspace: ${tab}`);
    },
    async handleEvent(event, socket) {
      if (event.type === "save-and-patch") {
        await socket.putFlash("info", "Changes saved");
        await socket.pushPatch(workspacePath, new URLSearchParams({ tab: "saved" }));
      } else if (event.type === "go-summary") {
        await socket.putFlash("info", "Navigated to summary");
        await socket.pushNavigate(summaryPath);
      }
    },
    render(ctx, meta) {
      return (
        <main id="tsx-navigation" class="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <h1>Workspace ({ctx.tab})</h1>
          {meta.flash?.info && (
            <div
              class="flash-banner mb-4 flex items-center justify-between rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-900"
              role="alert"
            >
              <span>{meta.flash.info}</span>
              <button type="button" phx-click="lv:clear-flash" phx-value-key="info">
                Dismiss
              </button>
            </div>
          )}
          <nav class="my-4 flex flex-wrap gap-2">
            <Link
              id="tab-overview"
              patch={`${workspacePath}?tab=overview`}
              class="rounded-full border border-blue-200 bg-blue-50 px-3.5 py-1.5 text-sm font-semibold text-blue-700 no-underline transition hover:bg-blue-100"
            >
              Overview
            </Link>
            <Link
              id="tab-settings"
              patch={`${workspacePath}?tab=settings`}
              class="rounded-full border border-blue-200 bg-blue-50 px-3.5 py-1.5 text-sm font-semibold text-blue-700 no-underline transition hover:bg-blue-100"
            >
              Settings
            </Link>
            <Link
              id="go-summary-link"
              navigate={summaryPath}
              class="rounded-full border border-blue-200 bg-blue-50 px-3.5 py-1.5 text-sm font-semibold text-blue-700 no-underline transition hover:bg-blue-100"
            >
              Summary
            </Link>
          </nav>
          <div class="flex flex-wrap gap-2">
            <button id="save-btn" type="button" phx-click="save-and-patch">
              Save &amp; Patch
            </button>
            <button id="nav-btn" type="button" phx-click="go-summary">
              Navigate with Flash
            </button>
          </div>
        </main>
      );
    },
  });
}

export const tsxNavigationLiveView = createTsxNavigationLiveView();
