import { createLiveComponent, createLiveView, defineHooks, html, WsHandler } from "..";
import { JsonSerDe } from "./adaptor/jsonSerDe";
import { SessionFlashAdaptor } from "./adaptor/sessionFlashAdaptor";
import { TestNodeFileSystemAdatptor } from "./adaptor/testFilesAdatptor";
import { WsAdaptor } from "./adaptor/websocket";
import { SingleProcessPubSub } from "./pubsub";

class MockWsAdaptor implements WsAdaptor {
  sent: string[] = [];
  closed = false;
  send(message: string): void {
    this.sent.push(message);
  }
  subscribeToMessages(): void {}
  subscribeToClose(): void {}
  isClosed(): boolean {
    return this.closed;
  }
}

describe("Client hooks interop: socket.reply, socket.pushEvent, and defineHooks", () => {
  it("defineHooks returns strongly typed hook map untouched", () => {
    const hooks = defineHooks({
      ChartHook: {
        mounted() {
          this.pushEvent("ready", { width: 300 }, (reply) => {
            void reply;
          });
          this.handleEvent<{ points: number[] }>("update-points", (payload) => {
            void payload.points;
          });
        },
        destroyed() {},
      },
    });
    expect(typeof hooks.ChartHook.mounted).toBe("function");
    expect(typeof hooks.ChartHook.destroyed).toBe("function");
  });

  it("emits Phoenix 1.2.18 `r` reply payload and `e` pushEvent tuples from LiveView", async () => {
    const lv = createLiveView<
      { pings: number },
      { type: "hook-ping"; count: number } | { type: "reply-only" } | { type: "trigger-push" }
    >({
      mount(socket) {
        socket.assign({ pings: 0 });
      },
      handleEvent(event, socket) {
        if (event.type === "hook-ping") {
          socket.assign({ pings: socket.context.pings + 1 });
          socket.reply({ ack: `pong:${event.count}` });
        } else if (event.type === "reply-only") {
          socket.reply({ ok: true, s: ["not-a-template"] });
        } else if (event.type === "trigger-push") {
          socket.pushEvent({ type: "server-notify", note: "hello" });
        }
      },
      render(ctx) {
        return html`<main><span id="pings">${ctx.pings}</span></main>`;
      },
    });

    const serDe = new JsonSerDe();
    const session = await serDe.serialize({ _csrf_token: "csrf-hook" });
    const ws = new MockWsAdaptor();
    const handler = new WsHandler(ws, {
      serDe,
      router: { "/hooks": lv },
      fileSysAdaptor: new TestNodeFileSystemAdatptor(),
      flashAdaptor: new SessionFlashAdaptor(),
      pubSub: new SingleProcessPubSub(),
    });

    await handler.handleMsg([
      "1",
      "1",
      "lv:h1",
      "phx_join",
      { url: "http://localhost:4000/hooks", params: { _csrf_token: "csrf-hook", _mounts: 0 }, session, static: "" },
    ]);
    ws.sent = [];

    // 1. Hook event with DOM update + socket.reply -> diff contains both slot diff and `r`
    await handler.handleMsg([
      "1",
      "2",
      "lv:h1",
      "event",
      { type: "hook", event: "hook-ping", value: { count: 1 } },
    ]);
    const pingReply = JSON.parse(ws.sent.pop()!);
    expect(pingReply[4]).toEqual({
      status: "ok",
      response: {
        diff: {
          "0": "1",
          r: { ack: "pong:1" },
        },
      },
    });

    // 2. Reply-only (no DOM diff) still sends diff.r and never mangles `s` inside reply object
    await handler.handleMsg([
      "1",
      "3",
      "lv:h1",
      "event",
      { type: "hook", event: "reply-only", value: {} },
    ]);
    const replyOnly = JSON.parse(ws.sent.pop()!);
    expect(replyOnly[4]).toEqual({
      status: "ok",
      response: {
        diff: {
          r: { ok: true, s: ["not-a-template"] },
        },
      },
    });

    // 3. Server pushEvent -> emits `e: [["server-notify", { note: "hello" }]]`
    await handler.handleMsg([
      "1",
      "4",
      "lv:h1",
      "event",
      { type: "click", event: "trigger-push", value: {} },
    ]);
    const pushReply = JSON.parse(ws.sent.pop()!);
    expect(pushReply[4]).toEqual({
      status: "ok",
      response: {
        diff: {
          e: [["server-notify", { note: "hello" }]],
        },
      },
    });

    await handler.handleMsg(["1", "5", "lv:h1", "phx_leave", {}]);
  });

  it("emits `r` reply payload and `e` pushEvent from stateful LiveComponent", async () => {
    const comp = createLiveComponent<{ count: number }, { type: "comp-ping" }>({
      mount(socket) {
        socket.assign({ count: 0 });
      },
      handleEvent(event, socket) {
        if (event.type === "comp-ping") {
          socket.assign({ count: socket.context.count + 1 });
          socket.pushEvent({ type: "comp-notify", count: socket.context.count });
          socket.reply({ from: "component", count: socket.context.count });
        }
      },
      render(ctx) {
        return html`<div id="comp-hook"><span>${ctx.count}</span></div>`;
      },
    });

    const parent = createLiveView({
      async render(_ctx, meta) {
        return html`<main>${await meta.live_component(comp, { id: "c1" })}</main>`;
      },
    });

    const serDe = new JsonSerDe();
    const session = await serDe.serialize({ _csrf_token: "csrf-comp-hook" });
    const ws = new MockWsAdaptor();
    const handler = new WsHandler(ws, {
      serDe,
      router: { "/comp-hooks": parent },
      fileSysAdaptor: new TestNodeFileSystemAdatptor(),
      flashAdaptor: new SessionFlashAdaptor(),
      pubSub: new SingleProcessPubSub(),
    });

    await handler.handleMsg([
      "1",
      "1",
      "lv:ch1",
      "phx_join",
      { url: "http://localhost:4000/comp-hooks", params: { _csrf_token: "csrf-comp-hook", _mounts: 0 }, session, static: "" },
    ]);
    ws.sent = [];

    await handler.handleMsg([
      "1",
      "2",
      "lv:ch1",
      "event",
      { type: "hook", event: "comp-ping", value: {}, cid: 1 },
    ]);
    const compReply = JSON.parse(ws.sent.pop()!);
    expect(compReply[4]).toEqual({
      status: "ok",
      response: {
        diff: {
          c: { "1": { "0": "1" } },
          e: [["comp-notify", { count: 1 }]],
          r: { from: "component", count: 1 },
        },
      },
    });

    await handler.handleMsg(["1", "3", "lv:ch1", "phx_leave", {}]);
  });
});
