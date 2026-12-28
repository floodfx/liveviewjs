import {
  AsyncResult,
  createLiveComponent,
  createLiveView,
  formatAsyncError,
  html,
  toCloneableFailure,
  WsHandler,
} from "../..";
import { handleHttpLiveView } from "../adaptor/http";
import { JsonSerDe } from "../adaptor/jsonSerDe";
import { SessionFlashAdaptor } from "../adaptor/sessionFlashAdaptor";
import { MemoryFileSystemAdaptor } from "../adaptor/files";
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
  it("supports idle, loading, ok, reloading, failed (1-arg and 2-arg), and cancel transitions", () => {
    const idleState = AsyncResult.idle<string>();
    expect(idleState).toEqual({
      status: "idle",
      ok: false,
      loading: null,
      reloading: false,
      failed: null,
      error: null,
      result: undefined,
    });

    const initial = AsyncResult.loading<string>();
    expect(initial).toEqual({
      status: "loading",
      ok: false,
      loading: true,
      reloading: false,
      failed: null,
      error: null,
      result: undefined,
    });

    const loaded = AsyncResult.ok(initial, "ready");
    expect(loaded).toEqual({
      status: "ok",
      ok: true,
      loading: null,
      reloading: false,
      failed: null,
      error: null,
      result: "ready",
    });

    const reloading = AsyncResult.loading(loaded, "reloading");
    expect(reloading).toEqual({
      status: "reloading",
      ok: true,
      loading: "reloading",
      reloading: true,
      failed: null,
      error: null,
      result: "ready",
    });

    const cancelledLoading = AsyncResult.cancel(initial);
    expect(cancelledLoading).toEqual({
      status: "idle",
      ok: false,
      loading: null,
      reloading: false,
      failed: null,
      error: null,
      result: undefined,
    });

    const cancelledReloading = AsyncResult.cancel(reloading);
    expect(cancelledReloading).toEqual({
      status: "ok",
      ok: true,
      loading: null,
      reloading: false,
      failed: null,
      error: null,
      result: "ready",
    });

    const failedFromLoading = AsyncResult.failed(initial, "boom");
    expect(failedFromLoading).toEqual({
      status: "failed",
      ok: false,
      loading: null,
      reloading: false,
      failed: "boom",
      error: "boom",
      result: undefined,
    });

    const failedOneArg = AsyncResult.failed<string>("boom");
    expect(failedOneArg).toEqual({
      status: "failed",
      ok: false,
      loading: null,
      reloading: false,
      failed: "boom",
      error: "boom",
      result: undefined,
    });

    const failedStale = AsyncResult.failed(loaded, new Error("refresh_boom"));
    expect(failedStale.status).toBe("failed");
    expect(failedStale.ok).toBe(true);
    expect(failedStale.loading).toBeNull();
    expect(failedStale.reloading).toBe(false);
    expect(failedStale.error).toBe("refresh_boom");
    expect(failedStale.result).toBe("ready");

    const standaloneOk = AsyncResult.ok(42);
    expect(standaloneOk).toEqual({
      status: "ok",
      ok: true,
      loading: null,
      reloading: false,
      failed: null,
      error: null,
      result: 42,
    });
  });

  it("supports compile-time discriminated-union TypeScript narrowing", () => {
    const inspect = (res: AsyncResult<string>): string => {
      if (res.status === "reloading") {
        const current: string = res.result;
        const isReloading: true = res.reloading;
        return `reloading:${current}:${String(isReloading)}`;
      }
      if (res.status === "failed") {
        const errText: string = res.error;
        return res.ok ? `stale-failed:${res.result}:${errText}` : `failed:${errText}`;
      }
      if (res.ok) {
        const val: string = res.result;
        return `ok:${val}`;
      }
      if (res.status === "loading") {
        return "loading";
      }
      const status: "idle" = res.status;
      return status;
    };

    expect(inspect(AsyncResult.idle<string>())).toBe("idle");
    expect(inspect(AsyncResult.loading<string>())).toBe("loading");
    expect(inspect(AsyncResult.ok("Ada"))).toBe("ok:Ada");
    expect(inspect(AsyncResult.loading(AsyncResult.ok("Ada")))).toBe("reloading:Ada:true");
    expect(inspect(AsyncResult.failed<string>("oops"))).toBe("failed:oops");
    expect(inspect(AsyncResult.failed(AsyncResult.ok("Ada"), new Error("net")))).toBe("stale-failed:Ada:net");
  });

  it("formats errors cleanly and ensures structuredClone safety for uncloneable errors", () => {
    expect(formatAsyncError("plain")).toBe("plain");
    expect(formatAsyncError(new Error("boom_msg"))).toBe("boom_msg");
    expect(formatAsyncError({ code: 503, detail: "down" })).toBe('{"code":503,"detail":"down"}');

    const uncloneableObj = {
      name: "ApiError",
      message: "uncloneable_err",
      code: "E_UNCLONE",
      retry: () => {},
    };
    expect(() => structuredClone(uncloneableObj)).toThrow();

    const safeObjFailure = toCloneableFailure(uncloneableObj);
    expect(structuredClone(safeObjFailure)).toEqual({
      name: "ApiError",
      message: "uncloneable_err",
      code: "E_UNCLONE",
    });

    const uncloneableCauseErr = new Error("uncloneable_cause", { cause: { retry: () => {} } });
    expect(() => structuredClone(uncloneableCauseErr)).toThrow();

    const failedCauseResult = AsyncResult.failed<string>(uncloneableCauseErr);
    expect(failedCauseResult.error).toBe("uncloneable_cause");
    expect(() => structuredClone(failedCauseResult)).not.toThrow();
    expect(structuredClone(failedCauseResult).failed).toEqual({
      name: "Error",
      message: "uncloneable_cause",
    });

    const errWithFnProp = Object.assign(new Error("uncloneable_err"), { retry: () => {} });
    const failedResult = AsyncResult.failed<string>(errWithFnProp);
    expect(failedResult.error).toBe("uncloneable_err");
    expect(() => structuredClone(failedResult)).not.toThrow();
    expect(structuredClone(failedResult).error).toBe("uncloneable_err");
  });

  it("renders idle, loading, ok, reloading, and Option A failed reload branches via TSX <AsyncResult>", () => {
    const idleTpl = (
      <AsyncResult of={AsyncResult.idle<string>()} idle={<span>Not loaded</span>} loading={<span>Loading...</span>}>
        {(val) => <strong>{val}</strong>}
      </AsyncResult>
    );
    expect(idleTpl.toString()).toBe("<span>Not loaded</span>");

    const loadingTpl = (
      <AsyncResult
        of={AsyncResult.loading<string>()}
        loading={<span>Loading...</span>}
        failed={(err) => <span>Err: {err}</span>}>
        {(val) => <strong>{val}</strong>}
      </AsyncResult>
    );
    expect(loadingTpl.toString()).toBe("<span>Loading...</span>");

    const okTpl = (
      <AsyncResult
        of={AsyncResult.ok("Hello")}
        loading={<span>Loading...</span>}
        failed={(err) => <span>Err: {err}</span>}>
        {(val, meta) => (
          <strong>
            {val}:{String(meta.reloading)}:{String(meta.error)}
          </strong>
        )}
      </AsyncResult>
    );
    expect(okTpl.toString()).toBe("<strong>Hello:false:null</strong>");

    // Reloading passes metadata { reloading: true, error: null, failed: null } to children by default
    const reloadingState = AsyncResult.loading(AsyncResult.ok("Hello"), "refreshing");
    const reloadingDefaultTpl = (
      <AsyncResult of={reloadingState} loading={<span>Loading...</span>}>
        {(val, meta) => (
          <span>
            {val}|reloading={String(meta.reloading)}|error={String(meta.error)}|failed={String(meta.failed)}
          </span>
        )}
      </AsyncResult>
    );
    expect(reloadingDefaultTpl.toString()).toBe("<span>Hello|reloading=true|error=null|failed=null</span>");

    // Explicit reloading prop overrides children during reload
    const reloadingOverrideTpl = (
      <AsyncResult of={reloadingState} reloading={(val, st) => <em>{`${val} (${String(st)})`}</em>}>
        {(val) => <strong>{val}</strong>}
      </AsyncResult>
    );
    expect(reloadingOverrideTpl.toString()).toBe("<em>Hello (refreshing)</em>");

    // Failed initial load
    const failedTpl = (
      <AsyncResult
        of={AsyncResult.failed(AsyncResult.loading<string>(), "timeout")}
        loading={<span>Loading...</span>}
        failed={(err) => <span>Err: {err}</span>}>
        {(val) => <strong>{val}</strong>}
      </AsyncResult>
    );
    expect(failedTpl.toString()).toBe("<span>Err: timeout</span>");

    // Option A failed reload (reset: false after ok): failed prop takes precedence and receives (err, raw, stale)
    const refreshErr = new Error("refresh_boom");
    const failedReload = AsyncResult.failed(AsyncResult.ok("initial"), refreshErr);
    let capturedRaw: unknown;
    const failedReloadWithProp = (
      <AsyncResult
        of={failedReload}
        failed={(err, raw, stale) => {
          capturedRaw = raw;
          return <span>{`${err}|stale:${stale ?? "none"}`}</span>;
        }}>
        {(val) => <strong>{val}</strong>}
      </AsyncResult>
    );
    expect(failedReloadWithProp.toString()).toBe("<span>refresh_boom|stale:initial</span>");
    expect(capturedRaw).toBe(refreshErr);

    // Option A failed reload when failed prop is omitted: falls back to children(val, { reloading: false, error, failed })
    const failedReloadFallback = (
      <AsyncResult of={failedReload}>
        {(val, meta) => (
          <span>
            {val}|reloading:{String(meta.reloading)}|error:{meta.error ?? "none"}
          </span>
        )}
      </AsyncResult>
    );
    expect(failedReloadFallback.toString()).toBe("<span>initial|reloading:false|error:refresh_boom</span>");
  });

  it("compiles render-prop children directly in compileTsxToLiveView", () => {
    const { code, transformed } = compileTsxToLiveView(
      `const el = <AsyncResult of={ctx.data} loading="Loading...">{(val, { reloading }) => <span>{val}{reloading ? "..." : ""}</span>}</AsyncResult>;`,
      "async.tsx"
    );
    expect(transformed).toBe(true);
    expect(code).toContain("children: (val, { reloading }) => html`<span>");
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

  it("pushes server diff on assignAsync ok/failed, handles uncloneable errors, Option A failed reload, and multi-key assignAsync", async () => {
    const lv = createLiveView<
      {
        data: AsyncResult<string>;
        org: AsyncResult<string>;
        user: AsyncResult<string>;
      },
      | { type: "load" }
      | { type: "reload-keep" }
      | { type: "reload-keep-fail" }
      | { type: "reload-reset-fail" }
      | { type: "reload-uncloneable-fail" }
      | { type: "load-multi" }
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
        } else if (event.type === "reload-keep-fail") {
          socket.assignAsync("data", async () => {
            throw new Error("refresh_boom");
          });
        } else if (event.type === "reload-reset-fail") {
          socket.assignAsync(
            "data",
            async () => {
              throw new Error("boom");
            },
            { reset: true }
          );
        } else if (event.type === "reload-uncloneable-fail") {
          socket.assignAsync(
            "data",
            async () => {
              throw new Error("uncloneable_err", { cause: { retry: () => {} } });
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
                failed={(err, _raw, stale) => (stale ? `failed:${err}:stale:${stale}` : `failed:${err}`)}>
                {(val, { reloading }) => <>{reloading ? `${val}:reloading` : val}</>}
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
      fileSysAdaptor: new MemoryFileSystemAdaptor(),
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

    // 2. reset omitted (false) preserves ok with reloading=true during reload, then pushes updated value
    await handler.handleMsg(["1", "3", "lv:a1", "event", { type: "click", event: "reload-keep", value: {} }]);
    await flushMicrotasks();
    const frames2 = ws.sent.map((m) => JSON.parse(m));
    expect(frames2[0][3]).toBe("phx_reply");
    expect(JSON.stringify(frames2[0][4])).toContain("loaded-v1:reloading");
    expect(JSON.stringify(frames2[0][4])).not.toContain("loading-data");
    expect(frames2[1][3]).toBe("diff");
    expect(JSON.stringify(frames2[1][4])).toContain("loaded-v2");
    ws.sent = [];

    // 3. Option A failed reload (reset: false) surfaces error and provides stale value
    await handler.handleMsg(["1", "4", "lv:a1", "event", { type: "click", event: "reload-keep-fail", value: {} }]);
    await flushMicrotasks();
    const frames3 = ws.sent.map((m) => JSON.parse(m));
    expect(frames3[1][3]).toBe("diff");
    expect(JSON.stringify(frames3[1][4])).toContain("failed:refresh_boom:stale:loaded-v2");
    ws.sent = [];

    // 4. failed assignAsync with reset: true
    await handler.handleMsg(["1", "5", "lv:a1", "event", { type: "click", event: "reload-reset-fail", value: {} }]);
    await flushMicrotasks();
    const frames4 = ws.sent.map((m) => JSON.parse(m));
    expect(frames4[1][3]).toBe("diff");
    expect(JSON.stringify(frames4[1][4])).toContain("failed:boom");
    ws.sent = [];

    // 5. failed assignAsync with uncloneable Error survives structuredClone(socket.context)
    await handler.handleMsg([
      "1",
      "6",
      "lv:a1",
      "event",
      { type: "click", event: "reload-uncloneable-fail", value: {} },
    ]);
    await flushMicrotasks();
    const frames5 = ws.sent.map((m) => JSON.parse(m));
    expect(frames5[1][3]).toBe("diff");
    expect(JSON.stringify(frames5[1][4])).toContain("failed:uncloneable_err");
    ws.sent = [];

    // 6. multi-key assignAsync
    await handler.handleMsg(["1", "7", "lv:a1", "event", { type: "click", event: "load-multi", value: {} }]);
    await flushMicrotasks();
    const frames6 = ws.sent.map((m) => JSON.parse(m));
    expect(frames6[1][3]).toBe("diff");
    expect(JSON.stringify(frames6[1][4])).toContain("Acme");
    expect(JSON.stringify(frames6[1][4])).toContain("Ada");

    await handler.handleMsg(["1", "8", "lv:a1", "phx_leave", {}]);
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
        )}</span><span id="result">${String(ctx.data.result ?? "")}</span><span id="async-status">${
          ctx.data.status
        }</span></main>`;
      },
    });

    const serDe = new JsonSerDe();
    const session = await serDe.serialize({ _csrf_token: "csrf-cancel" });
    const ws = new MockWsAdaptor();
    const handler = new WsHandler(ws, {
      serDe,
      router: { "/cancel": lv },
      fileSysAdaptor: new MemoryFileSystemAdaptor(),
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

    // 2. cancelAsync aborts signal[1], suppresses completion, and resets AsyncResult to idle
    await handler.handleMsg(["1", "4", "lv:c1", "event", { type: "click", event: "cancel-assign", value: {} }]);
    expect(signals[1].aborted).toBe(true);
    const cancelReply = JSON.parse(ws.sent.pop()!);
    expect(cancelReply[4].response.diff["1"]).toBe("null"); // loading cleared to null
    expect(cancelReply[4].response.diff["3"]).toBe("idle"); // status restored to idle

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

  it("supports colocated typed 3-arg socket.startAsync on LiveView with no handleAsync, zero console.warn, replacement, and cancelAsync", async () => {
    const warnSpy = jest.spyOn(console, "warn").mockImplementation(() => {});
    const signals: AbortSignal[] = [];
    const resolvers: Array<(val: { count: number }) => void> = [];
    const settledLog: string[] = [];

    const lv = createLiveView<
      { status: string },
      { type: "run-ok" } | { type: "run-fail" } | { type: "run-deferred" } | { type: "cancel-deferred" }
    >({
      mount(socket) {
        socket.assign({ status: "idle" });
      },
      handleEvent(event, socket) {
        if (event.type === "run-ok") {
          socket.assign({ status: "running" });
          socket.startAsync(
            "audit",
            async () => ({ score: 99 }),
            (outcome, sock) => {
              if (outcome.ok) {
                const score: number = outcome.result.score;
                settledLog.push(`ok:${score}`);
                sock.assign({ status: `done:${score}` });
              } else {
                settledLog.push(`err:${outcome.error}`);
                sock.assign({ status: `err:${outcome.error}` });
              }
            }
          );
        } else if (event.type === "run-fail") {
          socket.startAsync(
            "audit",
            async (): Promise<{ score: number }> => {
              throw new Error("audit_boom");
            },
            (outcome, sock) => {
              if (!outcome.ok) {
                settledLog.push(`err:${outcome.error}`);
                sock.assign({ status: `failed:${outcome.error}` });
              }
            }
          );
        } else if (event.type === "run-deferred") {
          socket.startAsync(
            "deferred",
            (signal) => {
              signals.push(signal);
              return new Promise<{ count: number }>((resolve) => {
                resolvers.push(resolve);
              });
            },
            (outcome, sock) => {
              if (outcome.ok) {
                settledLog.push(`deferred:${outcome.result.count}`);
                sock.assign({ status: `deferred:${outcome.result.count}` });
              }
            }
          );
        } else if (event.type === "cancel-deferred") {
          socket.cancelAsync("deferred");
          socket.assign({ status: "cancelled" });
        }
      },
      render(ctx) {
        return <p id="status">{ctx.status}</p>;
      },
    });

    try {
      const serDe = new JsonSerDe();
      const session = await serDe.serialize({ _csrf_token: "csrf-colocated" });
      const ws = new MockWsAdaptor();
      const handler = new WsHandler(ws, {
        serDe,
        router: { "/colocated": lv },
        fileSysAdaptor: new MemoryFileSystemAdaptor(),
        flashAdaptor: new SessionFlashAdaptor(),
        pubSub: new SingleProcessPubSub(),
      });

      await handler.handleMsg([
        "1",
        "1",
        "lv:co1",
        "phx_join",
        {
          url: "http://localhost:4000/colocated",
          params: { _csrf_token: "csrf-colocated", _mounts: 0 },
          session,
          static: "",
        },
      ]);
      ws.sent = [];

      // 1. Colocated success
      await handler.handleMsg(["1", "2", "lv:co1", "event", { type: "click", event: "run-ok", value: {} }]);
      await flushMicrotasks();
      expect(ws.sent.join("\n")).toContain("done:99");
      expect(warnSpy).not.toHaveBeenCalled();
      ws.sent = [];

      // 2. Colocated failure receives formatted outcome.error
      await handler.handleMsg(["1", "3", "lv:co1", "event", { type: "click", event: "run-fail", value: {} }]);
      await flushMicrotasks();
      expect(ws.sent.join("\n")).toContain("failed:audit_boom");
      expect(warnSpy).not.toHaveBeenCalled();
      ws.sent = [];

      // 3. Replacement suppresses stale colocated callback
      await handler.handleMsg(["1", "4", "lv:co1", "event", { type: "click", event: "run-deferred", value: {} }]);
      await handler.handleMsg(["1", "5", "lv:co1", "event", { type: "click", event: "run-deferred", value: {} }]);
      expect(signals[0].aborted).toBe(true);
      expect(signals[1].aborted).toBe(false);
      ws.sent = [];
      resolvers[0]({ count: 1 });
      await flushMicrotasks();
      expect(ws.sent.length).toBe(0);
      expect(settledLog).not.toContain("deferred:1");

      // 4. cancelAsync suppresses active colocated callback
      await handler.handleMsg(["1", "6", "lv:co1", "event", { type: "click", event: "cancel-deferred", value: {} }]);
      expect(signals[1].aborted).toBe(true);
      ws.sent = [];
      resolvers[1]({ count: 2 });
      await flushMicrotasks();
      expect(ws.sent.length).toBe(0);
      expect(settledLog).not.toContain("deferred:2");
      expect(warnSpy).not.toHaveBeenCalled();

      await handler.handleMsg(["1", "7", "lv:co1", "phx_leave", {}]);
    } finally {
      warnSpy.mockRestore();
    }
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
      fileSysAdaptor: new MemoryFileSystemAdaptor(),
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

  it("supports colocated 3-arg startAsync on stateful LiveComponent with replacement and cancelAsync suppression", async () => {
    const signals: AbortSignal[] = [];
    const resolvers: Array<(val: string) => void> = [];
    const settled: string[] = [];

    const comp = createLiveComponent<
      { title: string; status: string },
      { type: "run" } | { type: "start-deferred" } | { type: "cancel-deferred" }
    >({
      mount(socket) {
        socket.assign({ status: "idle" });
      },
      handleEvent(event, socket) {
        if (event.type === "run") {
          socket.startAsync(
            "check",
            async () => "comp-colocated-ok",
            (outcome, sock) => {
              const next = outcome.ok ? outcome.result : `err:${outcome.error}`;
              settled.push(next);
              sock.assign({ status: next });
            }
          );
        } else if (event.type === "start-deferred") {
          socket.startAsync(
            "slow",
            (signal) => {
              signals.push(signal);
              return new Promise<string>((resolve) => {
                resolvers.push(resolve);
              });
            },
            (outcome, sock) => {
              if (outcome.ok) {
                settled.push(outcome.result);
                sock.assign({ status: outcome.result });
              }
            }
          );
        } else if (event.type === "cancel-deferred") {
          socket.cancelAsync("slow");
          socket.assign({ status: "comp-cancelled" });
        }
      },
      render(ctx) {
        return <div id="comp-colocated">{ctx.status}</div>;
      },
    });

    const parent = createLiveView({
      async render(_ctx, meta) {
        return html`<main>${await meta.live_component(comp, { id: "c2", title: "C2" })}</main>`;
      },
    });

    const serDe = new JsonSerDe();
    const session = await serDe.serialize({ _csrf_token: "csrf-comp-co" });
    const ws = new MockWsAdaptor();
    const handler = new WsHandler(ws, {
      serDe,
      router: { "/comp-colocated": parent },
      fileSysAdaptor: new MemoryFileSystemAdaptor(),
      flashAdaptor: new SessionFlashAdaptor(),
      pubSub: new SingleProcessPubSub(),
    });

    await handler.handleMsg([
      "1",
      "1",
      "lv:cc1",
      "phx_join",
      {
        url: "http://localhost:4000/comp-colocated",
        params: { _csrf_token: "csrf-comp-co", _mounts: 0 },
        session,
        static: "",
      },
    ]);
    ws.sent = [];

    await handler.handleMsg(["1", "2", "lv:cc1", "event", { type: "click", event: "run", value: {}, cid: 1 }]);
    await flushMicrotasks();
    expect(ws.sent.join("\n")).toContain("comp-colocated-ok");
    ws.sent = [];

    // Replacement
    await handler.handleMsg([
      "1",
      "3",
      "lv:cc1",
      "event",
      { type: "click", event: "start-deferred", value: {}, cid: 1 },
    ]);
    await handler.handleMsg([
      "1",
      "4",
      "lv:cc1",
      "event",
      { type: "click", event: "start-deferred", value: {}, cid: 1 },
    ]);
    expect(signals[0].aborted).toBe(true);
    expect(signals[1].aborted).toBe(false);
    ws.sent = [];
    resolvers[0]("stale-comp");
    await flushMicrotasks();
    expect(ws.sent.length).toBe(0);
    expect(settled).not.toContain("stale-comp");

    // cancelAsync
    await handler.handleMsg([
      "1",
      "5",
      "lv:cc1",
      "event",
      { type: "click", event: "cancel-deferred", value: {}, cid: 1 },
    ]);
    expect(signals[1].aborted).toBe(true);
    ws.sent = [];
    resolvers[1]("cancelled-comp");
    await flushMicrotasks();
    expect(ws.sent.length).toBe(0);
    expect(settled).not.toContain("cancelled-comp");

    await handler.handleMsg(["1", "6", "lv:cc1", "phx_leave", {}]);
  });
});

describe("LiveView socket.streamAsync", () => {
  interface Post {
    id: number;
    title: string;
  }

  it("initializes empty stream and AsyncResult.loading on disconnected HTTP SSR without invoking fn", async () => {
    let fnCalled = false;

    const lv = createLiveView<{ posts: AsyncResult<true> }>({
      mount(socket) {
        socket.streamAsync<Post>("posts", async () => {
          fnCalled = true;
          return [{ id: 1, title: "Should not run" }];
        });
      },
      render(ctx, meta) {
        return (
          <section>
            <AsyncResult of={ctx.posts} loading={<p>Loading stream SSR</p>}>
              {() => <p>Loaded</p>}
            </AsyncResult>
            <ul id="posts" phx-update="stream">
              {meta.streams.posts.map(([domId, post]: [string, Post]) => (
                <li id={domId}>{post.title}</li>
              ))}
            </ul>
          </section>
        );
      },
    });

    const serDe = new JsonSerDe();
    const rendered = await handleHttpLiveView(
      () => "ssr-stream-1",
      () => "csrf-stream-1",
      lv,
      {
        getSessionData: () => ({}),
        getRequestUrl: () => new URL("http://localhost:4000/stream-async"),
        getRequestPath: () => "/stream-async",
        onRedirect: () => {},
        getSerDe: () => serDe,
      },
      (_title, _csrf, content) => html`<html><body>${content}</body></html>`,
      {}
    );

    expect(rendered).toContain("Loading stream SSR");
    expect(rendered).toContain('phx-update="stream"');
    expect(fnCalled).toBe(false);
  });

  it("transitions loading -> ok(true) and flushes stream inserts, reset, limit, at, custom domId, and assignKey in the same diff", async () => {
    const lv = createLiveView<
      { feedState: AsyncResult<true> },
      { type: "load" } | { type: "prepend-limit" } | { type: "reset-payload" }
    >({
      mount(socket) {
        socket.assign({ feedState: AsyncResult.idle<true>() });
      },
      handleEvent(event, socket) {
        if (event.type === "load") {
          socket.streamAsync<Post>(
            "posts",
            async () => [
              { id: 1, title: "First" },
              { id: 2, title: "Second" },
            ],
            {
              assignKey: "feedState",
              domId: (post) => `post-${post.id}`,
              reset: true,
            }
          );
        } else if (event.type === "prepend-limit") {
          socket.streamAsync<Post>(
            "posts",
            async () => [{ id: 3, title: "Newest" }],
            {
              assignKey: "feedState",
              at: 0,
              limit: 2,
            }
          );
        } else if (event.type === "reset-payload") {
          socket.streamAsync<Post>(
            "posts",
            async () => ({
              items: [{ id: 9, title: "Fresh" }],
              at: -1,
              limit: 5,
              reset: true,
            }),
            { assignKey: "feedState" }
          );
        }
      },
      render(ctx, meta) {
        return (
          <main>
            <div id="status">
              <AsyncResult of={ctx.feedState} idle="idle" loading="loading-posts">
                {(_ok, { reloading }) => <>{reloading ? "reloading-posts" : "posts-ready"}</>}
              </AsyncResult>
            </div>
            <ul id="posts" phx-update="stream">
              {meta.streams.posts?.map(([domId, post]: [string, Post]) => (
                <li id={domId}>{post.title}</li>
              ))}
            </ul>
          </main>
        );
      },
    });

    const serDe = new JsonSerDe();
    const session = await serDe.serialize({ _csrf_token: "csrf-sa1" });
    const ws = new MockWsAdaptor();
    const handler = new WsHandler(ws, {
      serDe,
      router: { "/stream-async": lv },
      fileSysAdaptor: new MemoryFileSystemAdaptor(),
      flashAdaptor: new SessionFlashAdaptor(),
      pubSub: new SingleProcessPubSub(),
    });

    await handler.handleMsg([
      "1",
      "1",
      "lv:sa1",
      "phx_join",
      { url: "http://localhost:4000/stream-async", params: { _csrf_token: "csrf-sa1", _mounts: 0 }, session, static: "" },
    ]);
    ws.sent = [];

    // 1. loading -> ok(true) + stream inserts with custom domId + reset: true in the same diff
    await handler.handleMsg(["1", "2", "lv:sa1", "event", { type: "click", event: "load", value: {} }]);
    await flushMicrotasks();
    const frames1 = ws.sent.map((m) => JSON.parse(m));
    expect(frames1.length).toBe(2);
    expect(frames1[0][3]).toBe("phx_reply");
    expect(JSON.stringify(frames1[0][4])).toContain("loading-posts");

    expect(frames1[1][3]).toBe("diff");
    const diff1Str = JSON.stringify(frames1[1][4]);
    expect(diff1Str).toContain("posts-ready");
    expect(diff1Str).toContain("First");
    expect(diff1Str).toContain("Second");
    // Stream wire annotation carries custom domIds and reset flag (true) in the same diff flush
    expect(frames1[1][4]["1"].stream).toEqual([
      "0",
      [
        ["post-2", -1, null, false],
        ["post-1", -1, null, false],
      ],
      [],
      true,
    ]);
    ws.sent = [];

    // 2. Reload (reset omitted -> reloading=true) with at: 0 and limit: 2
    await handler.handleMsg(["1", "3", "lv:sa1", "event", { type: "click", event: "prepend-limit", value: {} }]);
    await flushMicrotasks();
    const frames2 = ws.sent.map((m) => JSON.parse(m));
    expect(frames2.length).toBe(2);
    expect(frames2[0][3]).toBe("phx_reply");
    expect(JSON.stringify(frames2[0][4])).toContain("reloading-posts");
    expect(frames2[1][3]).toBe("diff");
    expect(JSON.stringify(frames2[1][4])).toContain("posts-ready");
    expect(JSON.stringify(frames2[1][4])).toContain("Newest");
    expect(frames2[1][4]["1"].stream).toEqual(["0", [["post-3", 0, 2, false]], []]);
    ws.sent = [];

    // 3. Resolved object payload overrides { items, at, limit, reset }
    await handler.handleMsg(["1", "4", "lv:sa1", "event", { type: "click", event: "reset-payload", value: {} }]);
    await flushMicrotasks();
    const frames3 = ws.sent.map((m) => JSON.parse(m));
    expect(frames3.length).toBe(2);
    expect(frames3[1][3]).toBe("diff");
    expect(JSON.stringify(frames3[1][4])).toContain("Fresh");
    expect(frames3[1][4]["1"].stream).toEqual(["0", [["post-9", -1, 5, false]], [], true]);

    await handler.handleMsg(["1", "5", "lv:sa1", "phx_leave", {}]);
  });

  it("transitions AsyncResult to failed on rejection and invokes onError (with stale preservation on reload)", async () => {
    const errors: Array<{ reason: unknown; message: string }> = [];

    const lv = createLiveView<
      { posts: AsyncResult<true> },
      { type: "fail-initial" } | { type: "load-ok" } | { type: "fail-reload" }
    >({
      mount(socket) {
        socket.assign({ posts: AsyncResult.idle<true>() });
      },
      handleEvent(event, socket) {
        if (event.type === "fail-initial") {
          socket.streamAsync<Post>(
            "posts",
            async () => {
              throw new Error("db_unreachable");
            },
            {
              reset: true,
              onError: (reason, message) => {
                errors.push({ reason, message });
              },
            }
          );
        } else if (event.type === "load-ok") {
          socket.streamAsync<Post>("posts", async () => [{ id: 1, title: "Hello" }]);
        } else if (event.type === "fail-reload") {
          socket.streamAsync<Post>(
            "posts",
            async () => {
              throw new Error("reload_failed", { cause: { retry: () => {} } });
            },
            {
              onError: (reason, message) => {
                errors.push({ reason, message });
              },
            }
          );
        }
      },
      render(ctx) {
        return (
          <div id="box">
            <AsyncResult
              of={ctx.posts}
              idle="idle"
              loading="loading"
              failed={(err, _raw, stale) => (stale ? `failed:${err}:stale` : `failed:${err}`)}
            >
              {() => <>ok</>}
            </AsyncResult>
          </div>
        );
      },
    });

    const serDe = new JsonSerDe();
    const session = await serDe.serialize({ _csrf_token: "csrf-sa-err" });
    const ws = new MockWsAdaptor();
    const handler = new WsHandler(ws, {
      serDe,
      router: { "/stream-err": lv },
      fileSysAdaptor: new MemoryFileSystemAdaptor(),
      flashAdaptor: new SessionFlashAdaptor(),
      pubSub: new SingleProcessPubSub(),
    });

    await handler.handleMsg([
      "1",
      "1",
      "lv:sae1",
      "phx_join",
      { url: "http://localhost:4000/stream-err", params: { _csrf_token: "csrf-sa-err", _mounts: 0 }, session, static: "" },
    ]);
    ws.sent = [];

    // 1. Initial load failure
    await handler.handleMsg(["1", "2", "lv:sae1", "event", { type: "click", event: "fail-initial", value: {} }]);
    await flushMicrotasks();
    const frames1 = ws.sent.map((m) => JSON.parse(m));
    expect(frames1[1][3]).toBe("diff");
    expect(JSON.stringify(frames1[1][4])).toContain("failed:db_unreachable");
    expect(JSON.stringify(frames1[1][4])).not.toContain(":stale");
    expect(errors.length).toBe(1);
    expect(errors[0].message).toBe("db_unreachable");
    ws.sent = [];

    // 2. Succeed then fail reload with uncloneable Error cause -> preserves stale ok=true
    await handler.handleMsg(["1", "3", "lv:sae1", "event", { type: "click", event: "load-ok", value: {} }]);
    await flushMicrotasks();
    expect(ws.sent.join("\n")).toContain("ok");
    ws.sent = [];

    await handler.handleMsg(["1", "4", "lv:sae1", "event", { type: "click", event: "fail-reload", value: {} }]);
    await flushMicrotasks();
    const frames3 = ws.sent.map((m) => JSON.parse(m));
    expect(frames3[1][3]).toBe("diff");
    expect(JSON.stringify(frames3[1][4])).toContain("failed:reload_failed:stale");
    expect(errors.length).toBe(2);
    expect(errors[1].message).toBe("reload_failed");

    await handler.handleMsg(["1", "5", "lv:sae1", "phx_leave", {}]);
  });

  it("aborts AbortSignal on cancelAsync, replacement, and disconnect without triggering onError or stale diffs", async () => {
    const signals: AbortSignal[] = [];
    const resolvers: Array<(items: Post[]) => void> = [];
    const rejecters: Array<(err: unknown) => void> = [];
    const onErrorCalls: string[] = [];

    const lv = createLiveView<
      { posts: AsyncResult<true> },
      { type: "start" } | { type: "cancel" }
    >({
      mount(socket) {
        socket.assign({ posts: AsyncResult.idle<true>() });
      },
      handleEvent(event, socket) {
        if (event.type === "start") {
          socket.streamAsync<Post>(
            "posts",
            ({ signal }) => {
              signals.push(signal);
              return new Promise<Post[]>((resolve, reject) => {
                resolvers.push(resolve);
                rejecters.push(reject);
              });
            },
            {
              reset: true,
              onError: (_reason, msg) => {
                onErrorCalls.push(msg);
              },
            }
          );
        } else if (event.type === "cancel") {
          socket.cancelAsync("posts");
        }
      },
      render(ctx, meta) {
        return (
          <main>
            <span id="status">{ctx.posts.status}</span>
            <ul id="posts" phx-update="stream">
              {meta.streams.posts?.map(([domId, post]: [string, Post]) => (
                <li id={domId}>{post.title}</li>
              ))}
            </ul>
          </main>
        );
      },
    });

    const serDe = new JsonSerDe();
    const session = await serDe.serialize({ _csrf_token: "csrf-sa-cancel" });
    const ws = new MockWsAdaptor();
    const handler = new WsHandler(ws, {
      serDe,
      router: { "/stream-cancel": lv },
      fileSysAdaptor: new MemoryFileSystemAdaptor(),
      flashAdaptor: new SessionFlashAdaptor(),
      pubSub: new SingleProcessPubSub(),
    });

    await handler.handleMsg([
      "1",
      "1",
      "lv:sac1",
      "phx_join",
      {
        url: "http://localhost:4000/stream-cancel",
        params: { _csrf_token: "csrf-sa-cancel", _mounts: 0 },
        session,
        static: "",
      },
    ]);
    ws.sent = [];

    // 1. Replacement aborts first signal and suppresses its late resolution
    await handler.handleMsg(["1", "2", "lv:sac1", "event", { type: "click", event: "start", value: {} }]);
    expect(signals[0].aborted).toBe(false);
    await handler.handleMsg(["1", "3", "lv:sac1", "event", { type: "click", event: "start", value: {} }]);
    expect(signals[0].aborted).toBe(true);
    expect(signals[1].aborted).toBe(false);
    ws.sent = [];
    resolvers[0]([{ id: 1, title: "Stale" }]);
    await flushMicrotasks();
    expect(ws.sent.length).toBe(0);

    // 2. cancelAsync aborts signal[1], clears loading -> idle, and suppresses subsequent AbortError rejection
    await handler.handleMsg(["1", "4", "lv:sac1", "event", { type: "click", event: "cancel", value: {} }]);
    expect(signals[1].aborted).toBe(true);
    const cancelReply = JSON.parse(ws.sent.pop()!);
    expect(JSON.stringify(cancelReply[4])).toContain("idle");
    ws.sent = [];

    rejecters[1](new DOMException("Aborted", "AbortError"));
    await flushMicrotasks();
    expect(ws.sent.length).toBe(0);
    expect(onErrorCalls).toEqual([]);

    // 3. Disconnect aborts in-flight streamAsync
    await handler.handleMsg(["1", "5", "lv:sac1", "event", { type: "click", event: "start", value: {} }]);
    expect(signals[2].aborted).toBe(false);
    ws.sent = [];
    ws.triggerClose();
    expect(signals[2].aborted).toBe(true);
    resolvers[2]([{ id: 2, title: "After disconnect" }]);
    await flushMicrotasks();
    expect(ws.sent.length).toBe(0);
    expect(onErrorCalls).toEqual([]);
  });
});
