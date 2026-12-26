import { createLiveView } from "liveviewjs";

export type LifecycleCallbacksContext = {
  connection: "connected" | "disconnected";
  tab: string;
  score: number;
  infoStatus: string;
};

export type LifecycleCallbacksEvents = { type: "step"; delta?: string };
export type LifecycleCallbacksInfos = { type: "sync_score"; score: number };
export type LifecycleCallbacksParams = { tab?: string };

export const lifecycleCallbacksLiveView = createLiveView<
  LifecycleCallbacksContext,
  LifecycleCallbacksEvents,
  LifecycleCallbacksInfos,
  LifecycleCallbacksParams
>({
  mount(socket, _session, params) {
    socket.assign({
      connection: socket.connected ? "connected" : "disconnected",
      tab: params.tab ?? "default",
      score: 0,
      infoStatus: "idle",
    });
  },
  handleParams(url, socket) {
    const tab = url.searchParams.get("tab");
    if (tab !== null) {
      socket.assign({ tab });
    }
  },
  handleEvent(event, socket) {
    if (event.type === "step") {
      const delta = Number.parseInt(String(event.delta ?? "1"), 10);
      const nextScore = socket.context.score + delta;
      socket.assign({ score: nextScore });
      socket.sendInfo({ type: "sync_score", score: nextScore });
    }
  },
  handleInfo(info, socket) {
    if (info.type === "sync_score") {
      socket.assign({ infoStatus: `synced:${info.score}` });
    }
  },
  render(ctx) {
    return (
      <main id="oracle-root" data-capability-id="lifecycle.callbacks.core">
        <h1>Lifecycle callbacks</h1>
        <p id="connection-state">{ctx.connection}</p>
        <p id="active-tab" data-oracle-state="tab">
          {ctx.tab}
        </p>
        <output id="score" data-oracle-state="score">
          {ctx.score}
        </output>
        <p id="info-status" data-oracle-state="infoStatus">
          {ctx.infoStatus}
        </p>
        <button id="step-plus-two" type="button" phx-click="step" phx-value-delta="2">
          Step +2
        </button>
      </main>
    );
  },
});
