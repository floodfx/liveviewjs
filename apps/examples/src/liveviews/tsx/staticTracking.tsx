import { createLiveView, getConnectParams, staticChanged } from "liveviewjs";
import { normalizeBasePath, withBasePath } from "../../galleryBasePath";

export type StaticTrackingTsxContext = {
  assetsStale: boolean;
  mounts: number;
  assetMode?: "latest" | "stale";
};

export type StaticTrackingTsxEvents =
  | { type: "stage-stale" }
  | { type: "stage-latest" }
  | { type: "trigger-reconnect" };

export function createTsxStaticTrackingLiveView(basePath: string = "") {
  const normalizedBase = normalizeBasePath(basePath);
  const routePath = withBasePath(normalizedBase, "/static-tracking");
  const staleCssHref = withBasePath(normalizedBase, "/assets/demo-theme-v1.css");
  const latestCssHref = withBasePath(normalizedBase, "/assets/demo-theme-v2.css");

  return createLiveView<StaticTrackingTsxContext, StaticTrackingTsxEvents>({
    mount(socket) {
      const params = getConnectParams(socket);
      const rawMounts = params?._mounts;
      const mounts = typeof rawMounts === "number" ? rawMounts : Number(rawMounts ?? 0);
      socket.assign({
        assetsStale: staticChanged(socket),
        mounts: Number.isFinite(mounts) ? mounts : 0,
        assetMode: "latest",
      });
    },
    handleParams(url, socket) {
      const assetMode = url.searchParams.get("asset") === "stale" ? "stale" : "latest";
      socket.assign({ assetMode });
    },
    async handleEvent(event, socket) {
      if (event.type === "stage-stale") {
        await socket.pushPatch(routePath, new URLSearchParams({ asset: "stale" }));
      } else if (event.type === "stage-latest") {
        await socket.pushPatch(routePath, new URLSearchParams({ asset: "latest" }));
      } else if (event.type === "trigger-reconnect") {
        socket.pushEvent({ type: "trigger-reconnect" });
      }
    },
    render(ctx) {
      const mode = ctx.assetMode ?? "latest";
      const trackedHref = mode === "stale" ? staleCssHref : latestCssHref;
      return (
        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <h1>Tracked Static Assets</h1>
          <link id="demo-tracked-css" phx-track-static rel="stylesheet" href={trackedHref} />
          <p id="mounts" className="text-sm text-slate-600">
            Reconnect count: {ctx.mounts}
          </p>
          <p id="asset-mode" className="mt-1 mb-4 text-sm text-slate-700">
            Staged asset: <strong>{mode}</strong> (
            <code className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-xs">
              {trackedHref}
            </code>
            )
          </p>
          {ctx.assetsStale ? (
            <div
              id="reload-banner"
              role="alert"
              className="mb-4 flex items-center justify-between rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm font-medium text-amber-900">
              A new version of the app was deployed. Please refresh to load the latest assets.
            </div>
          ) : (
            <p id="assets-ok" className="mb-4 text-sm font-medium text-emerald-700">
              Assets are up to date.
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            <button id="stage-stale-btn" type="button" phx-click="stage-stale">
              Stage stale asset (v1)
            </button>
            <button id="stage-latest-btn" type="button" phx-click="stage-latest">
              Use latest asset (v2)
            </button>
            <button id="reconnect-btn" type="button" phx-click="trigger-reconnect">
              Reconnect WebSocket
            </button>
          </div>
        </section>
      );
    },
  });
}

export const tsxStaticTrackingLiveView = createTsxStaticTrackingLiveView();
