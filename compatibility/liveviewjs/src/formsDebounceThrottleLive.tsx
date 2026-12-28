import { createLiveView } from "liveviewjs";

export type FormsDebounceThrottleContext = {
  connection: "connected" | "disconnected";
  blurNote: string;
  query: string;
  changeCount: number;
  throttleCount: number;
  submitted: string;
};

export type FormsDebounceThrottleEvents =
  | { type: "validate"; binding?: { blur_note?: string; query?: string } }
  | { type: "submit"; binding?: { blur_note?: string; query?: string } }
  | { type: "throttle-ping" };

export const formsDebounceThrottleLiveView = createLiveView<
  FormsDebounceThrottleContext,
  FormsDebounceThrottleEvents
>({
  mount(socket) {
    socket.assign({
      connection: socket.connected ? "connected" : "disconnected",
      blurNote: "",
      query: "",
      changeCount: 0,
      throttleCount: 0,
      submitted: "none",
    });
  },
  handleEvent(event, socket) {
    if (event.type === "validate") {
      const binding = event.binding ?? {};
      socket.assign((ctx) => ({
        blurNote: typeof binding.blur_note === "string" ? binding.blur_note : "",
        query: typeof binding.query === "string" ? binding.query : "",
        changeCount: ctx.changeCount + 1,
      }));
    } else if (event.type === "submit") {
      const binding = event.binding ?? {};
      const blurNote = typeof binding.blur_note === "string" ? binding.blur_note : "";
      const query = typeof binding.query === "string" ? binding.query : "";
      socket.assign({
        blurNote,
        query,
        submitted: `${blurNote}|${query}`,
      });
    } else if (event.type === "throttle-ping") {
      socket.assign((ctx) => ({ throttleCount: ctx.throttleCount + 1 }));
    }
  },
  render(ctx) {
    return (
      <main id="oracle-root" data-capability-id="forms.validation-and-recovery">
        <h1>Forms debounce and throttle</h1>
        <p id="connection-state">{ctx.connection}</p>
        <p id="blur-note-value" data-oracle-state="blurNote">
          {ctx.blurNote}
        </p>
        <p id="query-value" data-oracle-state="query">
          {ctx.query}
        </p>
        <p id="change-count" data-oracle-state="changeCount">
          {ctx.changeCount}
        </p>
        <p id="throttle-count" data-oracle-state="throttleCount">
          {ctx.throttleCount}
        </p>
        <p id="submitted-summary" data-oracle-state="submitted">
          {ctx.submitted}
        </p>
        <form id="bindings-form" phx-change="validate" phx-submit="submit">
          <label htmlFor="blur-note">Blur note</label>
          <input
            id="blur-note"
            type="text"
            name="binding[blur_note]"
            value={ctx.blurNote}
            phx-debounce="blur"
          />
          <label htmlFor="timed-query">Timed query</label>
          <input
            id="timed-query"
            type="text"
            name="binding[query]"
            value={ctx.query}
            phx-debounce="50"
          />
          <button id="blur-anchor" type="button">
            Focus Away
          </button>
          <button id="submit-bindings" type="submit">
            Submit Bindings
          </button>
        </form>
        <button id="throttle-ping" type="button" phx-click="throttle-ping" phx-throttle="2000">
          Throttled Ping
        </button>
      </main>
    );
  },
});
