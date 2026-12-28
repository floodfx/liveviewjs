import { createLiveView, Link } from "liveviewjs";

export type NavigationHistoryPopstateContext = {
  connection: "connected" | "disconnected";
  step: string;
  patchLabel: string;
};

export type NavigationHistoryPopstateEvents =
  | { type: "server-patch-two" }
  | { type: "navigate-detail" };

export const navigationHistoryPopstateLiveView = createLiveView<
  NavigationHistoryPopstateContext,
  NavigationHistoryPopstateEvents
>({
  mount(socket) {
    socket.assign({
      connection: socket.connected ? "connected" : "disconnected",
      step: "start",
      patchLabel: "Patch Step One",
    });
  },
  handleParams(url, socket) {
    const step = url.searchParams.get("step") ?? "start";
    socket.assign({ step });
    socket.pageTitle(`History: ${step}`);
  },
  async handleEvent(event, socket) {
    if (event.type === "server-patch-two") {
      await socket.pushPatch("/scenarios/navigation.history.popstate", new URLSearchParams({ step: "two" }));
    } else if (event.type === "navigate-detail") {
      await socket.pushNavigate(
        "/scenarios/navigation.history.detail",
        new URLSearchParams({ from: socket.context.step })
      );
    }
  },
  render(ctx) {
    return (
      <main id="oracle-root" data-capability-id="navigation.patch-and-redirect">
        <h1>History popstate</h1>
        <p id="connection-state">{ctx.connection}</p>
        <p id="history-view" data-oracle-state="view">
          source
        </p>
        <p id="history-step" data-oracle-state="step">
          {ctx.step}
        </p>
        <Link id="patch-step-one" patch="/scenarios/navigation.history.popstate?step=one">
          <span>{ctx.patchLabel}</span>
        </Link>
        <button id="server-patch-two" type="button" phx-click="server-patch-two">
          Server Patch Two
        </button>
        <button id="navigate-detail" type="button" phx-click="navigate-detail">
          Navigate Detail
        </button>
      </main>
    );
  },
});

export type NavigationHistoryDetailContext = {
  connection: "connected" | "disconnected";
  from: string;
};

export const navigationHistoryDetailLiveView = createLiveView<NavigationHistoryDetailContext>({
  mount(socket) {
    socket.assign({
      connection: socket.connected ? "connected" : "disconnected",
      from: "direct",
    });
  },
  handleParams(url, socket) {
    const from = url.searchParams.get("from") ?? "direct";
    socket.assign({ from });
    socket.pageTitle(`History Detail: ${from}`);
  },
  render(ctx) {
    return (
      <main id="oracle-root" data-capability-id="navigation.patch-and-redirect">
        <h1>History detail</h1>
        <p id="connection-state">{ctx.connection}</p>
        <p id="history-view" data-oracle-state="view">
          detail
        </p>
        <p id="history-from" data-oracle-state="from">
          {ctx.from}
        </p>
      </main>
    );
  },
});
