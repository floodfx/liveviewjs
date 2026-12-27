import { createLiveView } from "liveviewjs";

type CounterContext = {
  count: number;
};

type CounterEvents = { type: "increment" } | { type: "decrement" } | { type: "reset" };

export const indexLiveView = createLiveView<CounterContext, CounterEvents>({
  mount(socket) {
    socket.assign({ count: 0 });
  },
  handleEvent(event, socket) {
    if (event.type === "increment") {
      socket.assign({ count: socket.context.count + 1 });
    } else if (event.type === "decrement") {
      socket.assign({ count: socket.context.count - 1 });
    } else if (event.type === "reset") {
      socket.assign({ count: 0 });
    }
  },
  render(ctx) {
    return (
      <section id="counter-page">
        <h1>Welcome to LiveViewJS</h1>
        <p>
          Current count: <strong id="count">{ctx.count}</strong>
        </p>
        <div>
          <button type="button" phx-click="decrement">
            -1
          </button>
          <button type="button" phx-click="increment">
            +1
          </button>
          <button type="button" phx-click="reset">
            Reset
          </button>
        </div>
      </section>
    );
  },
});

export default indexLiveView;
