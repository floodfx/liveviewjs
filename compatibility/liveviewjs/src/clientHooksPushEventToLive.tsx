import { createLiveComponent, createLiveView } from "liveviewjs";

export type HookTargetComponentContext = {
  label: string;
  count: number;
};

export type HookTargetComponentEvents = {
  type: "component-ping";
  step: number;
};

export const hookTargetComponent = createLiveComponent<
  HookTargetComponentContext,
  HookTargetComponentEvents
>({
  mount(socket) {
    socket.assign({ count: 0 });
  },
  update(socket, assigns) {
    if (assigns) {
      socket.assign(assigns);
    }
  },
  handleEvent(event, socket) {
    if (event.type === "component-ping") {
      const nextCount = socket.context.count + event.step;
      socket.assign({ count: nextCount });
      socket.reply({ ack: `comp-pong:${event.step}:${nextCount}` });
    }
  },
  render(ctx) {
    return (
      <section id="hook-component-card" class="hook-component-card">
        <div id="component-hook-el" phx-hook="ComponentTargetHook" data-target-selector="#hook-component-card">
          <span id="component-label" data-oracle-state="componentLabel">
            {ctx.label}
          </span>
          <output id="component-count" data-oracle-state="componentCount">
            {ctx.count}
          </output>
        </div>
      </section>
    );
  },
});

export type ClientHooksPushEventToContext = {
  connection: "connected" | "disconnected";
  parentCount: number;
  compLabel: string;
};

export type ClientHooksPushEventToEvents = {
  type: "parent-update";
};

export const clientHooksPushEventToLiveView = createLiveView<
  ClientHooksPushEventToContext,
  ClientHooksPushEventToEvents
>({
  mount(socket) {
    socket.assign({
      connection: socket.connected ? "connected" : "disconnected",
      parentCount: 0,
      compLabel: "initial",
    });
  },
  handleEvent(event, socket) {
    if (event.type === "parent-update") {
      const nextCount = socket.context.parentCount + 1;
      socket.assign({
        parentCount: nextCount,
        compLabel: `updated:${nextCount}`,
      });
    }
  },
  async render(ctx, meta) {
    return (
      <main id="oracle-root" data-capability-id="client.hooks">
        <h1>Client hooks pushEventTo and beforeUpdate</h1>
        <p id="connection-state">{ctx.connection}</p>
        <p id="parent-count" data-oracle-state="parentCount">
          {ctx.parentCount}
        </p>
        <p id="hook-timing-log" phx-update="ignore" data-oracle-state="hookTimingLog"></p>
        <p id="hook-component-reply" phx-update="ignore" data-oracle-state="hookComponentReply"></p>
        <div id="component-host">
          {await meta.live_component(hookTargetComponent, {
            id: "target-comp",
            label: ctx.compLabel,
          })}
        </div>
        <button id="component-hook-push-btn" type="button">
          PushEventTo Component
        </button>
        <button id="parent-update-comp" type="button" phx-click="parent-update">
          Parent Update Component
        </button>
      </main>
    );
  },
});
