import { createLiveComponent, createLiveView, LiveViewFC } from "liveviewjs";

export type CounterCardContext = {
  cardId: string;
  title: string;
  clicks: number;
  note: string;
};

export type CounterCardEvents = { type: "bump" } | { type: "notify-parent" };

export type ComponentsParentInfo = {
  type: "card-notified";
  cardId: string;
  clicks: number;
};

export const counterCardComponent = createLiveComponent<
  CounterCardContext,
  CounterCardEvents,
  ComponentsParentInfo
>({
  mount(socket) {
    socket.assign({ clicks: 0, note: socket.context.note ?? "none" });
  },
  update(socket, assigns) {
    if (assigns) {
      socket.assign(assigns);
    }
  },
  handleEvent(event, socket) {
    if (event.type === "bump") {
      socket.assign((ctx) => ({ clicks: ctx.clicks + 1 }));
    } else if (event.type === "notify-parent") {
      socket.sendParentInfo({
        type: "card-notified",
        cardId: socket.context.cardId,
        clicks: socket.context.clicks,
      });
    }
  },
  render(ctx, meta) {
    return (
      <article id={`card-${ctx.cardId}`} class="counter-card">
        <h3>{ctx.title}</h3>
        <output id={`clicks-${ctx.cardId}`} data-oracle-state={`clicks-${ctx.cardId}`}>
          {ctx.clicks}
        </output>
        <p id={`note-${ctx.cardId}`} data-oracle-state={`note-${ctx.cardId}`}>
          {ctx.note}
        </p>
        <button id={`bump-${ctx.cardId}`} type="button" phx-click="bump" phx-target={meta.myself}>
          Bump
        </button>
        <button
          id={`notify-${ctx.cardId}`}
          type="button"
          phx-click="notify-parent"
          phx-target={meta.myself}
        >
          Notify
        </button>
      </article>
    );
  },
});

const Panel: LiveViewFC<{ title: string; badge: string }> = ({ title, badge, children }) => (
  <section class="panel">
    <header class="panel-header">
      <h2>{title}</h2>
      <span class="panel-badge">{badge}</span>
    </header>
    <div class="panel-body">{children}</div>
  </section>
);

export type ComponentsStatefulContext = {
  connection: "connected" | "disconnected";
  lastNotified: string;
  cardBNote: string;
  panelSummary: string;
};

export const componentsStatefulLiveView = createLiveView<
  ComponentsStatefulContext,
  never,
  ComponentsParentInfo
>({
  mount(socket) {
    socket.assign({
      connection: socket.connected ? "connected" : "disconnected",
      lastNotified: "none",
      cardBNote: "idle",
      panelSummary: "Two stateful counter cards",
    });
  },
  handleInfo(info, socket) {
    if (info.type === "card-notified") {
      socket.assign({
        lastNotified: `${info.cardId}:${info.clicks}`,
        cardBNote: `synced:${info.cardId}:${info.clicks}`,
      });
    }
  },
  async render(ctx, meta) {
    return (
      <main id="oracle-root" data-capability-id="components.stateful-and-stateless">
        <h1>Stateful and stateless components</h1>
        <p id="connection-state">{ctx.connection}</p>
        <p id="last-notified" data-oracle-state="lastNotified">
          {ctx.lastNotified}
        </p>
        <Panel title="Cards" badge="live">
          <p class="panel-summary">{ctx.panelSummary}</p>
        </Panel>
        <div id="cards">
          {await meta.live_component(counterCardComponent, {
            id: "alpha",
            cardId: "alpha",
            title: "Alpha",
            note: "idle",
          })}
          {await meta.live_component(counterCardComponent, {
            id: "beta",
            cardId: "beta",
            title: "Beta",
            note: ctx.cardBNote,
          })}
        </div>
      </main>
    );
  },
});
