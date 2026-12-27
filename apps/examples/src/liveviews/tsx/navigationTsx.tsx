import { createLiveView, Link } from "liveviewjs";

export type TsxNavigationContext = {
  tab: string;
};

export type TsxNavigationEvents =
  | { type: "save-and-patch" }
  | { type: "go-summary" };

export const tsxNavigationLiveView = createLiveView<TsxNavigationContext, TsxNavigationEvents>({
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
      await socket.pushPatch("/workspace", new URLSearchParams({ tab: "saved" }));
    } else if (event.type === "go-summary") {
      await socket.putFlash("info", "Navigated to summary");
      await socket.pushNavigate("/workspace/summary");
    }
  },
  render(ctx, meta) {
    return (
      <main id="tsx-navigation">
        <h1>Workspace ({ctx.tab})</h1>
        {meta.flash?.info && (
          <div class="flash-banner" role="alert">
            <span>{meta.flash.info}</span>
            <button type="button" phx-click="lv:clear-flash" phx-value-key="info">
              Dismiss
            </button>
          </div>
        )}
        <nav>
          <Link id="tab-overview" patch="/workspace?tab=overview">
            Overview
          </Link>
          <Link id="tab-settings" patch="/workspace?tab=settings">
            Settings
          </Link>
          <Link id="go-summary-link" navigate="/workspace/summary">
            Summary
          </Link>
        </nav>
        <button id="save-btn" type="button" phx-click="save-and-patch">
          Save &amp; Patch
        </button>
        <button id="nav-btn" type="button" phx-click="go-summary">
          Navigate with Flash
        </button>
      </main>
    );
  },
});
