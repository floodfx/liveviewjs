import { createLiveComponent, createLiveView, JSXChild, LiveViewFC } from "liveviewjs";

export type CounterCardContext = {
  cardId: string;
  title: string;
  clicks: number;
  note: string;
};

export type CounterCardEvents = { type: "bump" } | { type: "notify" };

export type ComponentsDemoInfo = {
  type: "card_notified";
  cardId: string;
  clicks: number;
};

/**
 * Stateless TSX function component with typed props, default children, and named JSX slot props.
 */
export const Panel: LiveViewFC<{ title: string; header?: JSXChild; footer?: JSXChild }> = ({
  title,
  header,
  footer,
  children,
}) => (
  <section class="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
    <header class="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-5 py-3.5">
      <h2 class="m-0">{title}</h2>
      {header}
    </header>
    <div class="p-5">{children}</div>
    {footer && (
      <footer class="border-t border-slate-200 bg-slate-50 px-5 py-3 text-xs text-slate-500">
        {footer}
      </footer>
    )}
  </section>
);

/**
 * Stateful LiveComponent authored in native TSX with preload, update(socket, assigns),
 * phx-target={meta.myself}, and child-to-parent sendParentInfo.
 */
export const tsxCounterCardComponent = createLiveComponent<
  CounterCardContext,
  CounterCardEvents,
  ComponentsDemoInfo
>({
  preload(assignsList) {
    return assignsList.map((assigns) => ({
      ...assigns,
      note: assigns.note ?? "ready",
    }));
  },
  mount(socket) {
    socket.assign({ clicks: 0, note: socket.context.note ?? "ready" });
  },
  update(socket, assigns) {
    if (assigns) {
      socket.assign(assigns);
    }
  },
  handleEvent(event, socket) {
    if (event.type === "bump") {
      socket.assign((ctx) => ({ clicks: ctx.clicks + 1 }));
    } else if (event.type === "notify") {
      socket.sendParentInfo({
        type: "card_notified",
        cardId: socket.context.cardId,
        clicks: socket.context.clicks,
      });
    }
  },
  render(ctx, meta) {
    return (
      <article
        id={`card-${ctx.cardId}`}
        class="rounded-xl border border-slate-200 bg-slate-50 p-5 shadow-xs">
        <h3>{ctx.title}</h3>
        <output
          id={`clicks-${ctx.cardId}`}
          class="my-3 block font-mono text-4xl font-extrabold tracking-tight text-slate-900">
          {ctx.clicks}
        </output>
        <p class="mb-3 text-sm text-slate-600" id={`note-${ctx.cardId}`}>
          {ctx.note}
        </p>
        <div class="flex flex-wrap gap-2">
          <button type="button" phx-click="bump" phx-target={meta.myself}>
            Bump
          </button>
          <button type="button" phx-click="notify" phx-target={meta.myself}>
            Notify Parent
          </button>
        </div>
      </article>
    );
  },
});

export type TsxComponentsContext = {
  lastEvent: string;
  betaNote: string;
};

export const tsxComponentsLiveView = createLiveView<
  TsxComponentsContext,
  never,
  ComponentsDemoInfo
>({
  mount(socket) {
    socket.assign({
      lastEvent: "none",
      betaNote: "ready",
    });
  },
  async handleInfo(info, socket) {
    if (info.type === "card_notified") {
      const summary = `${info.cardId}:${info.clicks}`;
      socket.assign({ lastEvent: summary, betaNote: `synced:${summary}` });
      await socket.sendUpdate(tsxCounterCardComponent, {
        id: "beta",
        note: `synced:${summary}`,
      });
    }
  },
  async render(ctx, meta) {
    const cards = await meta.live_components!(tsxCounterCardComponent, [
      { id: "alpha", cardId: "alpha", title: "Alpha", note: "ready" },
      { id: "beta", cardId: "beta", title: "Beta", note: ctx.betaNote },
    ]);
    return (
      <main
        id="tsx-components-demo"
        class="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <Panel
          title="LiveComponent + TSX Composition"
          header={<span class="badge">{ctx.lastEvent}</span>}
          footer={
            <small>Stateful LiveComponents with isolated diffs and parent-child messaging</small>
          }>
          <div class="grid gap-4 sm:grid-cols-2">{cards}</div>
        </Panel>
      </main>
    );
  },
});
