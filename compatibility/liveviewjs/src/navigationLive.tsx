import { createLiveView, Link } from "liveviewjs";

export type NavigationSourceContext = {
  connection: "connected" | "disconnected";
  tab: string;
  detailsLabel: string;
};

export type NavigationSourceEvents =
  | { type: "server-patch-flash" }
  | { type: "navigate-dest" };

export const navigationPatchRedirectLiveView = createLiveView<
  NavigationSourceContext,
  NavigationSourceEvents
>({
  mount(socket) {
    socket.assign({
      connection: socket.connected ? "connected" : "disconnected",
      tab: "overview",
      detailsLabel: "Go to details",
    });
  },
  handleParams(url, socket) {
    const tab = url.searchParams.get("tab") ?? "overview";
    socket.assign({ tab });
    socket.pageTitle(`Navigation: ${tab}`);
  },
  async handleEvent(event, socket) {
    if (event.type === "server-patch-flash") {
      await socket.putFlash("info", "Saved");
      await socket.pushPatch("/scenarios/navigation.patch.redirect", new URLSearchParams({ tab: "saved" }));
    } else if (event.type === "navigate-dest") {
      await socket.putFlash("info", "Moved");
      await socket.pushNavigate("/scenarios/navigation.destination");
    }
  },
  render(ctx, meta) {
    return (
      <main id="oracle-root" data-capability-id="navigation.patch-and-redirect">
        <h1>Live navigation</h1>
        <p id="connection-state">{ctx.connection}</p>
        <p id="active-tab" data-oracle-state="tab">
          {ctx.tab}
        </p>
        <p id="flash-info" data-oracle-state="flashInfo">
          {meta.flash?.info ?? ""}
        </p>
        <Link id="link-patch" patch="/scenarios/navigation.patch.redirect?tab=details">
          <span>{ctx.detailsLabel}</span>
        </Link>
        <button id="server-patch-flash" type="button" phx-click="server-patch-flash">
          Patch and Flash
        </button>
        <button id="clear-flash" type="button" phx-click="lv:clear-flash" phx-value-key="info">
          Clear Flash
        </button>
        <button id="navigate-dest" type="button" phx-click="navigate-dest">
          Navigate Destination
        </button>
      </main>
    );
  },
});

export type NavigationDestinationContext = {
  connection: "connected" | "disconnected";
  destination: string;
};

export const navigationDestinationLiveView = createLiveView<NavigationDestinationContext>({
  mount(socket) {
    socket.assign({
      connection: socket.connected ? "connected" : "disconnected",
      destination: "arrived",
    });
    socket.pageTitle("Navigation: destination");
  },
  render(ctx, meta) {
    return (
      <main id="oracle-root" data-capability-id="navigation.patch-and-redirect">
        <h1>Navigation destination</h1>
        <p id="connection-state">{ctx.connection}</p>
        <p id="dest-status" data-oracle-state="destination">
          {ctx.destination}
        </p>
        <p id="dest-flash" data-oracle-state="flashInfo">
          {meta.flash?.info ?? ""}
        </p>
      </main>
    );
  },
});
