import { createLiveView } from "liveviewjs";

export interface TsxCounterContext {
  count: number;
  history: number[];
  status: "idle" | "synced";
}

export type TsxCounterEvents =
  | { type: "step"; delta?: string }
  | { type: "reset" };

export type TsxCounterInfos = { type: "synced"; count: number };

function StatusBadge({ status }: { status: TsxCounterContext["status"] }) {
  return <span className={`badge badge-${status}`}>{status}</span>;
}

export const tsxCounterLiveView = createLiveView<
  TsxCounterContext,
  TsxCounterEvents,
  TsxCounterInfos
>({
  mount(socket) {
    socket.assign({
      count: 0,
      history: [0],
      status: "idle",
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
      socket.sendInfo({ type: "synced", count: next });
    } else if (event.type === "reset") {
      socket.assign({ count: 0, history: [0], status: "idle" });
    }
  },
  handleInfo(info, socket) {
    if (info.type === "synced") {
      socket.assign({ status: "synced" });
    }
  },
  render(ctx) {
    return (
      <main id="tsx-counter" className="counter-card">
        <h1>TSX Counter</h1>
        <StatusBadge status={ctx.status} />
        <output id="count">{ctx.count}</output>
        <div className="controls">
          <button type="button" phx-click="step" phx-value-delta="-1">-1</button>
          <button type="button" phx-click="step" phx-value-delta="1">+1</button>
          <button type="button" phx-click="step" phx-value-delta="5">+5</button>
          <button type="button" phx-click="reset">Reset</button>
        </div>
        <ul id="history">
          {ctx.history.map((entry) => (
            <li className="history-entry">{entry}</li>
          ))}
        </ul>
      </main>
    );
  },
});
