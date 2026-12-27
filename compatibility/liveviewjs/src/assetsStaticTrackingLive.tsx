import { createLiveView, getConnectParams, staticChanged } from "liveviewjs";

export type AssetsStaticTrackingContext = {
  connection: "connected" | "disconnected";
  staticChanged: boolean;
  reloadBanner: string;
  mounts: number;
  assetMode: string;
  assetHref: string | null;
};

export type AssetsStaticTrackingEvents =
  | { type: "inject-stale-asset" }
  | { type: "use-latest-asset" };

export const assetsStaticTrackingLiveView = createLiveView<
  AssetsStaticTrackingContext,
  AssetsStaticTrackingEvents
>({
  mount(socket) {
    const connectParams = getConnectParams(socket);
    const rawMounts = connectParams?._mounts;
    const mounts = typeof rawMounts === "number" ? rawMounts : Number(rawMounts ?? 0);
    const changed = staticChanged(socket);

    socket.assign({
      connection: socket.connected ? "connected" : "disconnected",
      staticChanged: changed,
      reloadBanner: changed ? "New assets available" : "",
      mounts: Number.isFinite(mounts) ? mounts : 0,
      assetMode: "none",
      assetHref: null,
    });
  },

  handleParams(url, socket) {
    const assetMode = url.searchParams.get("asset") ?? "none";
    const assetHref =
      assetMode === "stale"
        ? "/assets/oracle-track-v1.css"
        : assetMode === "latest"
          ? "/assets/oracle-track-v2.css"
          : null;
    socket.assign({ assetMode, assetHref });
  },

  async handleEvent(event, socket) {
    if (event.type === "inject-stale-asset") {
      await socket.pushPatch("/scenarios/assets.static.tracking", new URLSearchParams({ asset: "stale" }));
    } else if (event.type === "use-latest-asset") {
      await socket.pushPatch("/scenarios/assets.static.tracking", new URLSearchParams({ asset: "latest" }));
    }
  },

  render(ctx) {
    return (
      <main id="oracle-root" data-capability-id="assets.static-change-tracking">
        <h1>Tracked static assets</h1>
        <p id="connection-state">{ctx.connection}</p>
        <p id="static-changed" data-oracle-state="staticChanged">
          {String(ctx.staticChanged)}
        </p>
        <p id="mount-count" data-oracle-state="mounts">
          {ctx.mounts}
        </p>
        <p id="asset-mode" data-oracle-state="assetMode">
          {ctx.assetMode}
        </p>
        {ctx.assetHref ? (
          <link id="tracked-extra-css" phx-track-static rel="stylesheet" href={ctx.assetHref} />
        ) : (
          ""
        )}
        {ctx.staticChanged ? (
          <div id="reload-static" data-oracle-state="reloadBanner">
            {ctx.reloadBanner}
          </div>
        ) : (
          ""
        )}
        <button id="inject-stale-asset" type="button" phx-click="inject-stale-asset">
          Inject Stale Asset
        </button>
        <button id="use-latest-asset" type="button" phx-click="use-latest-asset">
          Use Latest Asset
        </button>
      </main>
    );
  },
});
