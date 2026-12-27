import { createLiveView, getConnectParams, staticChanged } from "liveviewjs";

export type StaticTrackingTsxContext = {
  assetsStale: boolean;
  mounts: number;
  assetMode?: "latest" | "stale";
};

export type StaticTrackingTsxEvents =
  | { type: "stage-stale" }
  | { type: "stage-latest" }
  | { type: "trigger-reconnect" };

export const tsxStaticTrackingLiveView = createLiveView<
  StaticTrackingTsxContext,
  StaticTrackingTsxEvents
>({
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
      await socket.pushPatch("/static-tracking", new URLSearchParams({ asset: "stale" }));
    } else if (event.type === "stage-latest") {
      await socket.pushPatch("/static-tracking", new URLSearchParams({ asset: "latest" }));
    } else if (event.type === "trigger-reconnect") {
      socket.pushEvent({ type: "trigger-reconnect" });
    }
  },
  render(ctx) {
    const mode = ctx.assetMode ?? "latest";
    const trackedHref =
      mode === "stale" ? "/assets/demo-theme-v1.css" : "/assets/demo-theme-v2.css";
    return (
      <section className="tsx-static-tracking">
        <h1>Tracked Static Assets</h1>
        <link id="demo-tracked-css" phx-track-static rel="stylesheet" href={trackedHref} />
        <p id="mounts">Reconnect count: {ctx.mounts}</p>
        <p id="asset-mode">
          Staged asset: <strong>{mode}</strong> (<code>{trackedHref}</code>)
        </p>
        {ctx.assetsStale ? (
          <div id="reload-banner" role="alert">
            A new version of the app was deployed. Please refresh to load the latest assets.
          </div>
        ) : (
          <p id="assets-ok">Assets are up to date.</p>
        )}
        <div className="controls">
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
