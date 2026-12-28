import { createLiveView } from "liveviewjs";

export interface KeyedMoveItem {
  id: string;
  domId: string;
  label: string;
  badge: string;
}

export type RenderingKeyedMovesContext = {
  connection: "connected" | "disconnected";
  step: string;
  items: KeyedMoveItem[];
  itemCount: number;
};

export type RenderingKeyedMovesEvents =
  | { type: "reverse-items" }
  | { type: "move-top-update" }
  | { type: "prepend-item" }
  | { type: "delete-second" }
  | { type: "clear-items" }
  | { type: "refill-items" };

export const renderingKeyedMovesLiveView = createLiveView<
  RenderingKeyedMovesContext,
  RenderingKeyedMovesEvents
>({
  mount(socket) {
    const items: KeyedMoveItem[] = [
      { id: "a", domId: "item-a", label: "Alpha", badge: "v1" },
      { id: "b", domId: "item-b", label: "Beta", badge: "v1" },
      { id: "c", domId: "item-c", label: "Gamma", badge: "v1" },
    ];
    socket.assign({
      connection: socket.connected ? "connected" : "disconnected",
      step: "mounted",
      items,
      itemCount: items.length,
    });
  },
  handleEvent(event, socket) {
    if (event.type === "reverse-items") {
      socket.assign((ctx) => ({
        step: "reversed",
        items: [...ctx.items].reverse(),
      }));
    } else if (event.type === "move-top-update") {
      socket.assign((ctx) => {
        if (ctx.items.length === 0) {
          return { step: "moved-top-updated" };
        }
        const last = ctx.items[ctx.items.length - 1];
        const rest = ctx.items.slice(0, -1);
        return {
          step: "moved-top-updated",
          items: [{ ...last, badge: "v2" }, ...rest],
        };
      });
    } else if (event.type === "prepend-item") {
      socket.assign((ctx) => {
        const updated: KeyedMoveItem[] = [
          { id: "d", domId: "item-d", label: "Delta", badge: "v1" },
          ...ctx.items,
        ];
        return {
          step: "prepended",
          items: updated,
          itemCount: updated.length,
        };
      });
    } else if (event.type === "delete-second") {
      socket.assign((ctx) => {
        const updated = ctx.items.filter((_, idx) => idx !== 1);
        return {
          step: "deleted-second",
          items: updated,
          itemCount: updated.length,
        };
      });
    } else if (event.type === "clear-items") {
      socket.assign({
        step: "cleared",
        items: [],
        itemCount: 0,
      });
    } else if (event.type === "refill-items") {
      const updated: KeyedMoveItem[] = [
        { id: "e", domId: "item-e", label: "Epsilon", badge: "v1" },
        { id: "f", domId: "item-f", label: "Zeta", badge: "v1" },
      ];
      socket.assign({
        step: "refilled",
        items: updated,
        itemCount: updated.length,
      });
    }
  },
  render(ctx) {
    return (
      <main id="oracle-root" data-capability-id="rendering.keyed.moves">
        <h1>Keyed comprehension moves</h1>
        <p id="connection-state">{ctx.connection}</p>
        <p id="step" data-oracle-state="step">
          {ctx.step}
        </p>
        <ul id="items" data-oracle-state="items">
          {ctx.items.map((item) => (
            <li key={item.id} id={item.domId} class="item">
              <span class="label">{item.label}</span>:<span class="badge">{item.badge}</span>
            </li>
          ))}
        </ul>
        <output id="item-count" data-oracle-state="itemCount">
          {ctx.itemCount}
        </output>
        <button id="reverse-items" type="button" phx-click="reverse-items">
          Reverse
        </button>
        <button id="move-top-update" type="button" phx-click="move-top-update">
          Move top &amp; update
        </button>
        <button id="prepend-item" type="button" phx-click="prepend-item">
          Prepend
        </button>
        <button id="delete-second" type="button" phx-click="delete-second">
          Delete second
        </button>
        <button id="clear-items" type="button" phx-click="clear-items">
          Clear
        </button>
        <button id="refill-items" type="button" phx-click="refill-items">
          Refill
        </button>
      </main>
    );
  },
});
