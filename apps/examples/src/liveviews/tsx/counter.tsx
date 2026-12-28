import { createLiveView } from "liveviewjs";

export interface TsxCounterContext {
  count: number;
  history: number[];
}

export type TsxCounterEvents = { type: "step"; delta?: string } | { type: "reset" };

export const tsxCounterLiveView = createLiveView<TsxCounterContext, TsxCounterEvents>({
  mount(socket) {
    socket.assign({
      count: 0,
      history: [0],
    });
  },
  handleEvent(event, socket) {
    if (event.type === "step") {
      const delta = Number.parseInt(event.delta ?? "1", 10);
      const next = socket.context.count + delta;
      socket.assign({
        count: next,
        history: [...socket.context.history, next],
      });
    } else if (event.type === "reset") {
      socket.assign({ count: 0, history: [0] });
    }
  },
  render(ctx) {
    return (
      <main id="tsx-counter" className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <h1 className="m-0 text-center">Counter</h1>
        <div className="mt-4 flex flex-col items-center">
          <output id="count">{ctx.count}</output>
          <div className="my-4 flex flex-wrap justify-center gap-2">
            <button type="button" phx-click="step" phx-value-delta="-1">
              -1
            </button>
            <button type="button" phx-click="step" phx-value-delta="1">
              +1
            </button>
            <button type="button" phx-click="step" phx-value-delta="5">
              +5
            </button>
            <button type="button" phx-click="reset">
              Reset
            </button>
          </div>
          <ul id="history" className="mt-3 flex list-none flex-wrap justify-center gap-1.5 p-0">
            {ctx.history.map((entry) => (
              <li className="history-entry">{entry}</li>
            ))}
          </ul>
        </div>
      </main>
    );
  },
});
