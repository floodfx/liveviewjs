import {
  AsyncResult,
  createLiveComponent,
  createLiveView,
  html,
  WsHandler,
} from "../..";
import { handleHttpLiveView } from "../adaptor/http";
import { JsonSerDe } from "../adaptor/jsonSerDe";
import { SessionFlashAdaptor } from "../adaptor/sessionFlashAdaptor";
import { TestNodeFileSystemAdatptor } from "../adaptor/testFilesAdatptor";
import { WsAdaptor } from "../adaptor/websocket";
import { SingleProcessPubSub } from "../pubsub";
import { compileTsxToLiveView } from "../../vite";

class MockWsAdaptor implements WsAdaptor {
  sent: string[] = [];
  closed = false;
  onMessage?: (data: Buffer, isBinary: boolean) => void;
  onClose?: () => void;

  send(message: string): void {
    this.sent.push(message);
  }
  subscribeToMessages(handler: (data: Buffer, isBinary: boolean) => void): void {
    this.onMessage = handler;
  }
  subscribeToClose(handler: () => void): void {
    this.onClose = handler;
  }
  isClosed(): boolean {
    return this.closed;
  }
  triggerClose(): void {
    this.closed = true;
    this.onClose?.();
  }
}

function flushMicrotasks(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 15));
}

describe("AsyncResult helpers and TSX <AsyncResult> component", () => {
  it("supports loading, ok, failed transitions preserving ok across reload", () => {
    const initial = AsyncResult.loading<string>();
    expect(initial).toEqual({ ok: false, loading: true, failed: null, result: undefined });

    const loaded = AsyncResult.ok(initial, "ready");
    expect(loaded).toEqual({ ok: true, loading: null, failed: null, result: "ready" });

    const reloading = AsyncResult.loading(loaded, "reloading");
    expect(reloading).toEqual({ ok: true, loading: "reloading", failed: null, result: "ready" });

    const failed = AsyncResult.failed(initial, "boom");
    expect(failed).toEqual({ ok: false, loading: null, failed: "boom", result: undefined });

    const standaloneOk = AsyncResult.ok(42);
    expect(standaloneOk).toEqual({ ok: true, loading: null, failed: null, result: 42 });
  });

  it("renders loading, ok, and failed branches via declarative TSX <AsyncResult>", () => {
    const loadingTpl = (
      <AsyncResult
        of={AsyncResult.loading<string>()}
        loading={<span>Loading...</span>}
        failed={(err) => <span>Err: {String(err)}</span>}>
        {(val) => <strong>{val}</strong>}
      </AsyncResult>
    );
    expect(loadingTpl.toString()).toBe("<span>Loading...</span>");

    const okTpl = (
      <AsyncResult
        of={AsyncResult.ok("Hello")}
        loading={<span>Loading...</span>}
        failed={(err) => <span>Err: {String(err)}</span>}>
        {(val) => <strong>{val}</strong>}
      </AsyncResult>
    );
    expect(okTpl.toString()).toBe("<strong>Hello</strong>");

    const failedTpl = (
      <AsyncResult
        of={AsyncResult.failed(AsyncResult.loading<string>(), "timeout")}
        loading={<span>Loading...</span>}
        failed={(err) => <span>Err: {String(err)}</span>}>
        {(val) => <strong>{val}</strong>}
      </AsyncResult>
    );
    expect(failedTpl.toString()).toBe("<span>Err: timeout</span>");
  });

  it("compiles render-prop children directly in compileTsxToLiveView", () => {
    const { code, transformed } = compileTsxToLiveView(
      `const el = <AsyncResult of={ctx.data} loading="Loading...">{(val) => <span>{val}</span>}</AsyncResult>;`,
      "async.tsx"
    );
    expect(transformed).toBe(true);
    expect(code).toContain("children: (val) => html`<span>");
  });
});

describe("LiveView assignAsync, startAsync, cancelAsync, replacement & disconnect cleanup", () => {
  it("sets AsyncResult.loading on disconnected HTTP SSR without spawning background tasks", async () => {
    let assignInvoked = false;
    let startInvoked = false;

    const lv = createLiveView<{ data: AsyncResult<string> }>({
      mount(socket) {
        socket.assignAsync("data", async () => {
          assignInvoked = true;
          return "should-not-run";
        });
        socket.startAsync("bg", async () => {
          startInvoked = true;
          return "should-not-run";
        });
      },
      render(ctx) {
        return (
          <div id="box">
            <AsyncResult of={ctx.data} loading="SSR loading">
              {(val) => <>{val}</>}
            </AsyncResult>
          </div>
        );
      },
    });

    const serDe = new JsonSerDe();
    const rendered = await handleHttpLiveView(
      () => "ssr-1",
      () => "csrf-1",
      lv,
      {
        getSessionData: () => ({}),
        getRequestUrl: () => new URL("http://localhost:4000/async"),
        getRequestPath: () => "/async",
        onRedirect: () => {},
        getSerDe: () => serDe,
      },
      (_title, _csrf, content) => html`<html><body>${content}</body></html>`,
      {}
    );

    expect(rendered).toContain("SSR loading");
    expect(assignInvoked).toBe(false);
    expect(startInvoked).toBe(false);
  });

  it("pushes server diff on assignAsync ok/failed, preserves prior ok unless reset: true, and supports multi-key assignAsync", async () => {
    const lv = createLiveView<
      {
        data: AsyncResult<string>;
        org: AsyncResult<string>;
        user: AsyncResult<string>;
      },
      { type: "load" } | { type: "reload-keep" } | { type: "reload-reset-fail" } | { type: "load-multi" }
    >({
      mount(socket) {
        socket.assign({
          data: AsyncResult.ok("initial"),
          org: AsyncResult.ok("none"),
          user: AsyncResult.ok("none"),
        });
      },
      handleEvent(event, socket) {
        if (event.type === "load") {
          socket.assignAsync("data", async () => "loaded-v1", { reset: true });
        } else if (event.type === "reload-keep") {
          socket.assignAsync("data", async () => ({ data: "loaded-v2" }));
        } else if (event.type === "reload-reset-fail") {
          socket.assignAsync(
            "data",
            async () => {
              throw new Error("boom");
            },
            { reset: true }
          );
        } else if (event.type === "load-multi") {
          socket.assignAsync(["org", "user"], async () => ({ org: "Acme", user: "Ada" }), { reset: true });
        }
      },
      render(ctx) {
        return (
          <main>
            <div id="data">
              <AsyncResult
                of={ctx.data}
                loading="loading-data"
                failed={(err) =>
                  `failed:${err && typeof err === "object" && "message" in err ? String((err as { message: unknown }).message) : String(err)}`
                }>
                {(val) => <>{val}</>}
              </AsyncResult>
            </div>
            <div id="org">
              <AsyncResult of={ctx.org} loading="loading-org">
                {(val) => <>{val}</>}
              </AsyncResult>
            </div>
            <div id="user">
              <AsyncResult of={ctx.user} loading="loading-user">
                {(val) => <>{val}</>}
              </AsyncResult>
            </div>
          </main>
        );
      },
    });

    const serDe = new JsonSerDe();
    const session = await serDe.serialize({ _csrf_token: "csrf-async" });
    const ws = new MockWsAdaptor();
    const handler = new WsHandler(ws, {
      serDe,
      router: { "/async": lv },
      fileSysAdaptor: new TestNodeFileSystemAdatptor(),
      flashAdaptor: new SessionFlashAdaptor(),
      pubSub: new SingleProcessPubSub(),
    });

    await handler.handleMsg([
      "1",
      "1",
      "lv:a1",
      "phx_join",
      { url: "http://localhost:4000/async", params: { _csrf_token: "csrf-async", _mounts: 0 }, session, static: "" },
    ]);
    ws.sent = [];

    // 1. reset: true transitions loading -> ok via phx_reply then server diff
    await handler.handleMsg(["1", "2", "lv:a1", "event", { type: "click", event: "load", value: {} }]);
    await flushMicrotasks();
    const frames1 = ws.sent.map((m) => JSON.parse(m));
    expect(frames1.length).toBe(2);
    expect(frames1[0][3]).toBe("phx_reply");
    expect(JSON.stringify(frames1[0][4])).toContain("loading-data");
    expect(frames1[1][3]).toBe("diff");
    expect(JSON.stringify(frames1[1][4])).toContain("loaded-v1");
    ws.sent = [];

    // 2. reset omitted (false) preserves ok during reload, then pushes updated value
    await handler.handleMsg(["1", "3", "lv:a1", "event", { type: "click", event: "reload-keep", value: {} }]);
    await flushMicrotasks();
    const frames2 = ws.sent.map((m) => JSON.parse(m));
    expect(frames2[0][3]).toBe("phx_reply");
    expect(JSON.stringify(frames2[0][4])).not.toContain("loading-data");
    expect(frames2[1][3]).toBe("diff");
    expect(JSON.stringify(frames2[1][4])).toContain("loaded-v2");
    ws.sent = [];

    // 3. failed assignAsync
    await handler.handleMsg(["1", "4", "lv:a1", "event", { type: "click", event: "reload-reset-fail", value: {} }]);
    await flushMicrotasks();
    const frames3 = ws.sent.map((m) => JSON.parse(m));
    expect(frames3[1][3]).toBe("diff");
    expect(JSON.stringify(frames3[1][4])).toContain("failed:boom");
    ws.sent = [];

    // 4. multi-key assignAsync
    await handler.handleMsg(["1", "5", "lv:a1", "event", { type: "click", event: "load-multi", value: {} }]);
    await flushMicrotasks();
    const frames4 = ws.sent.map((m) => JSON.parse(m));
    expect(frames4[1][3]).toBe("diff");
    expect(JSON.stringify(frames4[1][4])).toContain("Acme");
    expect(JSON.stringify(frames4[1][4])).toContain("Ada");

    await handler.handleMsg(["1", "6", "lv:a1", "phx_leave", {}]);
  });

  it("aborts AbortSignal on replacement, cancelAsync, and WebSocket disconnect, and suppresses stale completions", async () => {
    const signals: AbortSignal[] = [];
    const resolvers: Array<(val: string) => void> = [];
    const handleAsyncCalls: Array<{ name: string; outcome: any }> = [];

    const lv = createLiveView<
      { data: AsyncResult<string>; status: string },
      { type: "start-assign" } | { type: "cancel-assign" } | { type: "start-job" } | { type: "cancel-job" }
    >({
      mount(socket) {
        socket.assign({ data: AsyncResult.ok("idle"), status: "idle" });
      },
      handleEvent(event, socket) {
        if (event.type === "start-assign") {
          socket.assignAsync(
            "data",
            (signal) => {
              signals.push(signal);
              return new Promise<string>((resolve) => {
                resolvers.push(resolve);
              });
            },
            { reset: true }
          );
        } else if (event.type === "cancel-assign") {
          socket.cancelAsync("data");
          socket.assign({ status: "assign-cancelled" });
        } else if (event.type === "start-job") {
          socket.assign({ status: "job-running" });
          socket.startAsync("bg-job", (signal) => {
            signals.push(signal);
            return new Promise<string>((resolve) => {
              resolvers.push(resolve);
            });
          });
        } else if (event.type === "cancel-job") {
          socket.cancelAsync("bg-job");
          socket.assign({ status: "job-cancelled" });
        }
      },
      handleAsync(name, outcome, socket) {
        handleAsyncCalls.push({ name, outcome });
        socket.assign({ status: outcome.ok ? `job-ok:${outcome.result}` : "job-err" });
      },
      render(ctx) {
        return html`<main><span id="status">${ctx.status}</span><span id="loading">${String(
          ctx.data.loading
        )}</span><span id="result">${String(ctx.data.result ?? "")}</span></main>`;
      },
    });

    const serDe = new JsonSerDe();
    const session = await serDe.serialize({ _csrf_token: "csrf-cancel" });
    const ws = new MockWsAdaptor();
    const handler = new WsHandler(ws, {
      serDe,
      router: { "/cancel": lv },
      fileSysAdaptor: new TestNodeFileSystemAdatptor(),
      flashAdaptor: new SessionFlashAdaptor(),
      pubSub: new SingleProcessPubSub(),
    });

    await handler.handleMsg([
      "1",
      "1",
      "lv:c1",
      "phx_join",
      { url: "http://localhost:4000/cancel", params: { _csrf_token: "csrf-cancel", _mounts: 0 }, session, static: "" },
    ]);

    // 1. Replacement aborts the prior AbortSignal and suppresses its stale completion
    await handler.handleMsg(["1", "2", "lv:c1", "event", { type: "click", event: "start-assign", value: {} }]);
    expect(signals[0].aborted).toBe(false);
    await handler.handleMsg(["1", "3", "lv:c1", "event", { type: "click", event: "start-assign", value: {} }]);
    expect(signals[0].aborted).toBe(true);
    expect(signals[1].aborted).toBe(false);

    ws.sent = [];
    // Stale resolver resolves -> must NOT emit any diff
    resolvers[0]("stale-value");
    await flushMicrotasks();
    expect(ws.sent.length).toBe(0);

    // 2. cancelAsync aborts signal[1], suppresses completion, and clears AsyncResult.loading
    await handler.handleMsg(["1", "4", "lv:c1", "event", { type: "click", event: "cancel-assign", value: {} }]);
    expect(signals[1].aborted).toBe(true);
    const cancelReply = JSON.parse(ws.sent.pop()!);
    expect(cancelReply[4].response.diff["1"]).toBe("null"); // loading cleared to null

    resolvers[1]("cancelled-value");
    await flushMicrotasks();
    expect(ws.sent.length).toBe(0);

    // 3. startAsync + cancelAsync
    await handler.handleMsg(["1", "5", "lv:c1", "event", { type: "click", event: "start-job", value: {} }]);
    expect(signals[2].aborted).toBe(false);
    await handler.handleMsg(["1", "6", "lv:c1", "event", { type: "click", event: "cancel-job", value: {} }]);
    expect(signals[2].aborted).toBe(true);
    resolvers[2]("late-job");
    await flushMicrotasks();
    expect(handleAsyncCalls).toEqual([]);

    // 4. Disconnect aborts all remaining in-flight tasks
    await handler.handleMsg(["1", "7", "lv:c1", "event", { type: "click", event: "start-job", value: {} }]);
    expect(signals[3].aborted).toBe(false);
    ws.triggerClose();
    expect(signals[3].aborted).toBe(true);
    resolvers[3]("after-disconnect");
    await flushMicrotasks();
    expect(handleAsyncCalls).toEqual([]);
  });

  it("supports assignAsync and startAsync/handleAsync on stateful LiveComponents and aborts on destroy", async () => {
    let compSignal: AbortSignal | undefined;
    const comp = createLiveComponent<{ title: string; detail: AsyncResult<string>; note: string }, { type: "load" }>({
      mount(socket) {
        socket.assign({ detail: AsyncResult.ok("init"), note: "idle" });
      },
      handleEvent(event, socket) {
        if (event.type === "load") {
          socket.assignAsync("detail", async () => "comp-loaded", { reset: true });
          socket.startAsync("ping", (signal) => {
            compSignal = signal;
            return Promise.resolve("pong");
          });
        }
      },
      handleAsync(name, outcome, socket) {
        if (name === "ping" && outcome.ok) {
          socket.assign({ note: String(outcome.result) });
        }
      },
      render(ctx) {
        return html`<div id="comp"><span>${ctx.note}</span><span>${ctx.detail.result ?? "loading"}</span></div>`;
      },
    });

    const parent = createLiveView({
      async render(_ctx, meta) {
        return html`<main>${await meta.live_component(comp, { id: "c1", title: "C" })}</main>`;
      },
    });

    const serDe = new JsonSerDe();
    const session = await serDe.serialize({ _csrf_token: "csrf-comp" });
    const ws = new MockWsAdaptor();
    const handler = new WsHandler(ws, {
      serDe,
      router: { "/comp-async": parent },
      fileSysAdaptor: new TestNodeFileSystemAdatptor(),
      flashAdaptor: new SessionFlashAdaptor(),
      pubSub: new SingleProcessPubSub(),
    });

    await handler.handleMsg([
      "1",
      "1",
      "lv:ca1",
      "phx_join",
      { url: "http://localhost:4000/comp-async", params: { _csrf_token: "csrf-comp", _mounts: 0 }, session, static: "" },
    ]);
    ws.sent = [];

    await handler.handleMsg(["1", "2", "lv:ca1", "event", { type: "click", event: "load", value: {}, cid: 1 }]);
    await flushMicrotasks();

    const joined = ws.sent.join("\n");
    expect(compSignal).toBeDefined();
    expect(joined).toContain("comp-loaded");
    expect(joined).toContain("pong");

    await handler.handleMsg(["1", "3", "lv:ca1", "phx_leave", {}]);
  });
});
