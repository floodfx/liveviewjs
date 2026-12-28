import { createLiveComponent, createLiveView } from "liveviewjs";

export type InnerLeafContext = {
  outerClicks: number;
  leafClicks: number;
};

export type InnerLeafEvents = {
  type: "bump-leaf";
};

export const innerLeafComponent = createLiveComponent<InnerLeafContext, InnerLeafEvents>({
  mount(socket) {
    socket.assign({ leafClicks: 0 });
  },
  update(socket, assigns) {
    if (assigns) {
      socket.assign(assigns);
    }
  },
  handleEvent(event, socket) {
    if (event.type === "bump-leaf") {
      socket.assign((ctx) => ({ leafClicks: ctx.leafClicks + 1 }));
    }
  },
  render(ctx, meta) {
    return (
      <article id="inner-leaf" class="inner-leaf">
        <output id="leaf-clicks" data-oracle-state="leafClicks">
          {ctx.leafClicks}
        </output>
        <p id="leaf-parent-clicks" data-oracle-state="leafParentClicks">
          {ctx.outerClicks}
        </p>
        <button id="bump-leaf" type="button" phx-click="bump-leaf" phx-target={meta.myself}>
          Bump Leaf
        </button>
      </article>
    );
  },
});

export type OuterGroupContext = {
  outerClicks: number;
  outerPings: number;
  showInner: boolean;
};

export type OuterGroupEvents = { type: "bump-outer" } | { type: "ping-outer" } | { type: "toggle-inner" };

export const outerGroupComponent = createLiveComponent<OuterGroupContext, OuterGroupEvents>({
  mount(socket) {
    socket.assign({ outerClicks: 0, outerPings: 0, showInner: true });
  },
  update(socket, assigns) {
    if (assigns) {
      socket.assign(assigns);
    }
  },
  handleEvent(event, socket) {
    if (event.type === "bump-outer") {
      socket.assign((ctx) => ({ outerClicks: ctx.outerClicks + 1 }));
    } else if (event.type === "ping-outer") {
      socket.assign((ctx) => ({ outerPings: ctx.outerPings + 1 }));
    } else if (event.type === "toggle-inner") {
      socket.assign((ctx) => ({ showInner: !ctx.showInner }));
    }
  },
  async render(ctx, meta) {
    return (
      <section id="outer-group" class="outer-group">
        <output id="outer-clicks" data-oracle-state="outerClicks">
          {ctx.outerClicks}
        </output>
        <output id="outer-pings" data-oracle-state="outerPings">
          {ctx.outerPings}
        </output>
        <p id="inner-mounted" data-oracle-state="innerMounted">
          {String(ctx.showInner)}
        </p>
        <button id="bump-outer" type="button" phx-click="bump-outer" phx-target={meta.myself}>
          Bump Outer
        </button>
        <button id="ping-outer" type="button" phx-click="ping-outer" phx-target={meta.myself}>
          Ping Outer
        </button>
        <button id="toggle-inner" type="button" phx-click="toggle-inner" phx-target={meta.myself}>
          Toggle Inner
        </button>
        {ctx.showInner && (
          <div id="inner-host">
            {await meta.live_component(innerLeafComponent, {
              id: "leaf-1",
              outerClicks: ctx.outerClicks,
            })}
          </div>
        )}
      </section>
    );
  },
});

export type ComponentsNestedTeardownContext = {
  connection: "connected" | "disconnected";
  showOuter: boolean;
  parentPings: number;
};

export type ComponentsNestedTeardownEvents = { type: "toggle-outer" } | { type: "parent-ping" };

export const componentsNestedTeardownLiveView = createLiveView<
  ComponentsNestedTeardownContext,
  ComponentsNestedTeardownEvents
>({
  mount(socket) {
    socket.assign({
      connection: socket.connected ? "connected" : "disconnected",
      showOuter: true,
      parentPings: 0,
    });
  },
  handleEvent(event, socket) {
    if (event.type === "toggle-outer") {
      socket.assign((ctx) => ({ showOuter: !ctx.showOuter }));
    } else if (event.type === "parent-ping") {
      socket.assign((ctx) => ({ parentPings: ctx.parentPings + 1 }));
    }
  },
  async render(ctx, meta) {
    return (
      <main id="oracle-root" data-capability-id="components.stateful-and-stateless">
        <h1>Nested stateful components teardown</h1>
        <p id="connection-state">{ctx.connection}</p>
        <p id="outer-mounted" data-oracle-state="outerMounted">
          {String(ctx.showOuter)}
        </p>
        <p id="parent-pings" data-oracle-state="parentPings">
          {ctx.parentPings}
        </p>
        <button id="toggle-outer" type="button" phx-click="toggle-outer">
          Toggle Outer
        </button>
        <button id="parent-ping" type="button" phx-click="parent-ping">
          Ping Parent
        </button>
        {ctx.showOuter && (
          <div id="outer-host">
            {await meta.live_component(outerGroupComponent, { id: "outer-a" })}
          </div>
        )}
      </main>
    );
  },
});
