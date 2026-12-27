import { createLiveView, getConnectParams, staticChanged } from "liveviewjs";

export type StaticTrackingTsxContext = {
  assetsStale: boolean;
  mounts: number;
};

export const tsxStaticTrackingLiveView = createLiveView<StaticTrackingTsxContext>({
  mount(socket) {
    const params = getConnectParams(socket);
    const mounts = typeof params?._mounts === "number" ? params._mounts : 0;
    socket.assign({
      assetsStale: staticChanged(socket),
      mounts,
    });
  },
  render(ctx) {
    return (
      <section className="tsx-static-tracking">
        <h1>Tracked Static Assets</h1>
        <p id="mounts">Reconnect count: {ctx.mounts}</p>
        {ctx.assetsStale ? (
          <div id="reload-banner" role="alert">
            A new version of the app was deployed. Please refresh to load the latest assets.
          </div>
        ) : (
          <p id="assets-ok">Assets are up to date.</p>
        )}
      </section>
    );
  },
});
