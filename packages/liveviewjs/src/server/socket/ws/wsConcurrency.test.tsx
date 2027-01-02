/** @jsxImportSource liveviewjs */
import fs from "node:fs";
import { WebHmacSerDe } from "../../../web";
import { NodeFileSystemAdaptor } from "../../../node/fsAdaptor";
import {
  FileSystemAdaptor,
  MemoryFileSystemAdaptor,
  SessionFlashAdaptor,
  WsAdaptor,
  WsCloseListener,
  WsMsgListener,
} from "../../adaptor";
import { AsyncResult } from "../../async";
import { createLiveComponent, createLiveView } from "../../live";
import { Phx } from "../../protocol/phx";
import { PubSub, SingleProcessPubSub, SubscriberFunction } from "../../pubsub";
import { BinaryUploadSerDe } from "../../upload/binaryUploadSerDe";
import { WsHandler } from "./wsHandler";

interface Deferred<T> {
  promise: Promise<T>;
  resolve: (value: T | PromiseLike<T>) => void;
  reject: (reason?: unknown) => void;
}

function createDeferred<T = void>(): Deferred<T> {
  let resolve!: (value: T | PromiseLike<T>) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

class TrackingWsAdaptor implements WsAdaptor {
  #closeListener?: WsCloseListener;
  #msgListener?: WsMsgListener;
  closed: boolean = false;
  sentMessages: string[] = [];
  sendsAfterClose: number = 0;

  subscribeToClose(closeListener: WsCloseListener): void {
    this.#closeListener = closeListener;
  }

  subscribeToMessages(msgListener: WsMsgListener): void {
    this.#msgListener = msgListener;
  }

  send(message: string): void {
    if (this.closed) {
      this.sendsAfterClose += 1;
      return;
    }
    this.sentMessages.push(message);
  }

  isClosed(): boolean {
    return this.closed;
  }

  parsed(): any[][] {
    return this.sentMessages.map((m) => JSON.parse(m));
  }

  async sendIncoming(msg: Phx.Msg): Promise<void> {
    if (!this.#msgListener) throw new Error("No message listener registered");
    await this.#msgListener(new TextEncoder().encode(JSON.stringify(msg)), false);
  }

  async sendIncomingBinary(frame: Uint8Array | Buffer): Promise<void> {
    if (!this.#msgListener) throw new Error("No message listener registered");
    await this.#msgListener(frame, true);
  }

  abruptDisconnect(): void {
    this.closed = true;
    this.#closeListener?.();
  }
}

class TrackingPubSub implements PubSub {
  #inner = new SingleProcessPubSub();
  #active = new Map<string, Set<string>>();
  subscribeCalls = 0;
  unsubscribeCalls = 0;
  subscribeStarted?: Deferred<void>;
  subscribeGate?: Deferred<void>;
  failUnsubscribeTopic?: string;

  get activeSubscriptionCount(): number {
    let count = 0;
    for (const subs of this.#active.values()) {
      count += subs.size;
    }
    return count;
  }

  async subscribe<T>(topic: string, subscriber: SubscriberFunction<T>): Promise<string> {
    this.subscribeCalls += 1;
    this.subscribeStarted?.resolve();
    if (this.subscribeGate) {
      await this.subscribeGate.promise;
    }
    const id = await this.#inner.subscribe(topic, subscriber);
    let set = this.#active.get(topic);
    if (!set) {
      set = new Set();
      this.#active.set(topic, set);
    }
    set.add(id);
    return id;
  }

  async broadcast<T>(topic: string, data: T): Promise<void> {
    await this.#inner.broadcast(topic, data);
  }

  async unsubscribe(topic: string, subscriptionId: string): Promise<void> {
    this.unsubscribeCalls += 1;
    if (this.failUnsubscribeTopic === topic) {
      throw new Error(`simulated unsubscribe failure for ${topic}`);
    }
    this.#active.get(topic)?.delete(subscriptionId);
    if (this.#active.get(topic)?.size === 0) {
      this.#active.delete(topic);
    }
    await this.#inner.unsubscribe(topic, subscriptionId);
  }
}

async function flushMicrotasks(rounds = 8): Promise<void> {
  for (let i = 0; i < rounds; i++) {
    await new Promise<void>((resolve) => setImmediate(resolve));
  }
}

describe("WsHandler concurrency, error boundaries, and handle-leak verification", () => {
  const serDe = new WebHmacSerDe("ws-concurrency-test-secret-0123456789");
  const csrfToken = "csrf-concurrency-token";
  const binarySerDe = new BinaryUploadSerDe();
  let unhandledRejections: unknown[] = [];

  const onUnhandledRejection = (reason: unknown) => {
    unhandledRejections.push(reason);
  };

  beforeEach(() => {
    unhandledRejections = [];
    process.on("unhandledRejection", onUnhandledRejection);
  });

  afterEach(() => {
    process.off("unhandledRejection", onUnhandledRejection);
    expect(unhandledRejections).toEqual([]);
  });

  async function buildJoinMsg(
    topic: string,
    url: string,
    joinRef = "1",
    msgRef = "1",
    useRedirect = false
  ): Promise<Phx.Msg> {
    const session = await serDe.serialize({ _csrf_token: csrfToken });
    return [
      joinRef,
      msgRef,
      topic,
      "phx_join",
      {
        ...(useRedirect ? { redirect: url } : { url }),
        params: { _csrf_token: csrfToken, _mounts: 0 },
        session,
        static: "",
        flash: null,
      },
    ];
  }

  describe("Interleaved concurrency & mid-await teardown", () => {
    it("strictly serializes interleaved event, assignAsync, startAsync, PubSub info, and binary upload chunk", async () => {
      const trace: string[] = [];
      const slowEventGate = createDeferred<void>();
      const assignGate = createDeferred<string>();
      const startGate = createDeferred<string>();
      let uploadRef = "";
      let consumedText = "";

      const lv = createLiveView<
        {
          count: number;
          data: AsyncResult<string>;
          job: string;
          broadcasts: string[];
          saved: string;
        },
        { type: "slow_event" } | { type: "finalize" } | { type: "consume" },
        { type: "chat"; text: string }
      >({
        async mount(socket) {
          socket.assign({
            count: 0,
            data: AsyncResult.ok("initial"),
            job: "pending",
            broadcasts: [],
            saved: "",
          });
          await socket.subscribe("room:stress");
          await socket.allowUpload("doc", {
            accept: [".txt"],
            max_entries: 2,
            max_file_size: 1024,
            chunk_size: 32,
          });
        },
        async handleEvent(event, socket) {
          if (event.type === "slow_event") {
            trace.push("slow_event:start");
            socket.assignAsync("data", async () => {
              return await assignGate.promise;
            });
            socket.startAsync("job", async () => {
              return await startGate.promise;
            });
            await slowEventGate.promise;
            socket.assign({ count: socket.context.count + 1 });
            trace.push("slow_event:end");
          } else if (event.type === "finalize") {
            trace.push("finalize");
            socket.assign({ count: socket.context.count + 10 });
          } else if (event.type === "consume") {
            const results = await socket.consumeUploadedEntries("doc", async (meta) => await meta.readText());
            consumedText = results.join("|");
            socket.assign({ saved: consumedText });
            trace.push("consume");
          }
        },
        handleAsync(name, outcome, socket) {
          trace.push(`handleAsync:${name}:${outcome.ok ? outcome.result : "err"}`);
          if (outcome.ok) {
            socket.assign({ job: String(outcome.result) });
          }
        },
        handleInfo(info, socket) {
          if (info.type === "chat") {
            trace.push(`info:${info.text}`);
            socket.assign({ broadcasts: [...socket.context.broadcasts, info.text] });
          }
        },
        render(ctx, meta) {
          uploadRef = meta.uploads.doc.ref;
          const dataText = ctx.data.ok ? ctx.data.result : ctx.data.loading ? "loading" : "failed";
          return (
            <main>
              <span id="count">{ctx.count}</span>
              <span id="data">{dataText}</span>
              <span id="job">{ctx.job}</span>
              <span id="chat">{ctx.broadcasts.join(",")}</span>
              <span id="saved">{ctx.saved}</span>
            </main>
          );
        },
      });

      const pubSub = new TrackingPubSub();
      const memFs = new MemoryFileSystemAdaptor({ maxTotalBytes: 4096 });
      const ws = new TrackingWsAdaptor();
      const handler = new WsHandler(ws, {
        router: { "/stress": lv },
        fileSysAdaptor: memFs,
        serDe,
        flashAdaptor: new SessionFlashAdaptor(),
        pubSub,
      });

      const topic = "lv:phx-stress-1";
      await ws.sendIncoming(await buildJoinMsg(topic, "http://localhost:4000/stress"));
      expect(pubSub.activeSubscriptionCount).toBe(1);
      expect(uploadRef).toMatch(/^phx-/);

      // Preflight & join upload channel lvu:0
      await ws.sendIncoming([
        "1",
        "2",
        topic,
        "allow_upload",
        {
          ref: uploadRef,
          entries: [{ ref: "0", name: "note.txt", type: "text/plain", size: 11, last_modified: 1 }],
        },
      ]);
      const uploadToken = ws.parsed().at(-1)![4].response.entries["0"] as string;
      await ws.sendIncoming(["u1", "3", "lvu:0", "phx_join", { token: uploadToken }]);
      expect(ws.parsed().at(-1)![4].status).toBe("ok");

      // Fire slow_event and leave it paused mid-await
      const slowPromise = ws.sendIncoming([
        "1",
        "4",
        topic,
        "event",
        { type: "click", event: "slow_event", value: {} },
      ]);
      await flushMicrotasks(2);
      expect(trace).toEqual(["slow_event:start"]);

      // While slow_event is mid-await, interleave assignAsync, startAsync, PubSub info, binary chunk, and another event
      assignGate.resolve("async-ok");
      await flushMicrotasks(2);
      startGate.resolve("job-done");
      await flushMicrotasks(2);
      await pubSub.broadcast("room:stress", { type: "chat", text: "hello-pubsub" });

      const chunkFrame = await binarySerDe.serialize({
        joinRef: "u1",
        msgRef: "5",
        topic: "lvu:0",
        event: "chunk",
        payload: Buffer.from("hello world"),
      });
      await ws.sendIncomingBinary(chunkFrame);
      await ws.sendIncoming(["1", "6", topic, "event", { type: "click", event: "finalize", value: {} }]);

      // Strictly nothing has executed out-of-order while slow_event is still pending
      expect(trace).toEqual(["slow_event:start"]);

      // Release slow_event and let the serialized queue drain completely
      slowEventGate.resolve();
      await slowPromise;
      await flushMicrotasks(12);

      expect(trace).toEqual([
        "slow_event:start",
        "slow_event:end",
        "handleAsync:job:job-done",
        "info:hello-pubsub",
        "finalize",
      ]);

      // Verify chunk reply succeeded and temp file is present before consume
      const chunkReply = ws.parsed().find((m) => m[1] === "5" && m[2] === "lvu:0");
      expect(chunkReply?.[4]).toEqual({ status: "ok", response: {} });
      expect(memFs.fileCount).toBe(1);
      expect(memFs.size).toBe(11);

      // Mark upload progress 100% and consume
      await ws.sendIncoming(["1", "7", topic, "progress", { ref: uploadRef, entry_ref: "0", progress: 100 }]);
      await ws.sendIncoming(["1", "8", topic, "event", { type: "click", event: "consume", value: {} }]);
      expect(consumedText).toBe("hello world");
      expect(memFs.fileCount).toBe(0);
      expect(memFs.size).toBe(0);

      // Clean leave
      await ws.sendIncoming(["1", "9", topic, "phx_leave", {}]);
      expect(pubSub.activeSubscriptionCount).toBe(0);
      expect(ws.sendsAfterClose).toBe(0);
      expect(handler).toBeDefined();
    });

    it("handles mid-await phx_leave cleanly: aborts async tasks, cleans temp files, unsubscribes PubSub, and rejects trailing events", async () => {
      const slowEventGate = createDeferred<void>();
      let assignSignal: AbortSignal | undefined;
      let startSignal: AbortSignal | undefined;
      let handleAsyncCalls = 0;
      let handleInfoCalls = 0;
      let terminateCalls = 0;
      let uploadRef = "";

      const lv = createLiveView<
        { status: string; item: AsyncResult<string> },
        { type: "slow_event" } | { type: "after_leave" },
        { type: "ping" }
      >({
        async mount(socket) {
          socket.assign({ status: "ready", item: AsyncResult.ok("init") });
          await socket.subscribe("room:leave");
          await socket.allowUpload("doc", { accept: [".txt"], max_entries: 1, max_file_size: 512 });
        },
        async handleEvent(event, socket) {
          if (event.type === "slow_event") {
            socket.assignAsync("item", (signal) => {
              assignSignal = signal;
              return new Promise<string>(() => {});
            });
            socket.startAsync("bg", (signal) => {
              startSignal = signal;
              return new Promise<string>(() => {});
            });
            await slowEventGate.promise;
            socket.assign({ status: "done" });
          }
        },
        handleAsync() {
          handleAsyncCalls += 1;
        },
        handleInfo() {
          handleInfoCalls += 1;
        },
        terminate() {
          terminateCalls += 1;
        },
        render(ctx, meta) {
          uploadRef = meta.uploads.doc.ref;
          return <div>{ctx.status}</div>;
        },
      });

      const pubSub = new TrackingPubSub();
      const memFs = new MemoryFileSystemAdaptor();
      const ws = new TrackingWsAdaptor();
      new WsHandler(ws, {
        router: { "/leave": lv },
        fileSysAdaptor: memFs,
        serDe,
        flashAdaptor: new SessionFlashAdaptor(),
        pubSub,
      });

      const topic = "lv:phx-mid-leave";
      await ws.sendIncoming(await buildJoinMsg(topic, "http://localhost:4000/leave"));

      // Upload a partial chunk so a temp file exists on disk/memory
      await ws.sendIncoming([
        "1",
        "2",
        topic,
        "allow_upload",
        {
          ref: uploadRef,
          entries: [{ ref: "0", name: "part.txt", type: "text/plain", size: 20, last_modified: 1 }],
        },
      ]);
      const token = ws.parsed().at(-1)![4].response.entries["0"] as string;
      await ws.sendIncoming(["u1", "3", "lvu:0", "phx_join", { token }]);
      await ws.sendIncomingBinary(
        await binarySerDe.serialize({
          joinRef: "u1",
          msgRef: "4",
          topic: "lvu:0",
          event: "chunk",
          payload: Buffer.from("partial"),
        })
      );
      expect(memFs.fileCount).toBe(1);

      // Start slow_event (paused mid-await)
      const slowPromise = ws.sendIncoming([
        "1",
        "5",
        topic,
        "event",
        { type: "click", event: "slow_event", value: {} },
      ]);
      await flushMicrotasks(2);
      expect(assignSignal?.aborted).toBe(false);
      expect(startSignal?.aborted).toBe(false);

      // Queue phx_leave + trailing event + PubSub broadcast while slow_event is still awaiting
      await ws.sendIncoming(["1", "6", topic, "phx_leave", {}]);
      await ws.sendIncoming(["1", "7", topic, "event", { type: "click", event: "after_leave", value: {} }]);

      // Release slow_event and drain queue
      slowEventGate.resolve();
      await slowPromise;
      await flushMicrotasks(12);

      // Broadcast after leave should be completely ignored
      await pubSub.broadcast("room:leave", { type: "ping" });
      await flushMicrotasks(4);

      expect(assignSignal?.aborted).toBe(true);
      expect(startSignal?.aborted).toBe(true);
      expect(handleAsyncCalls).toBe(0);
      expect(handleInfoCalls).toBe(0);
      expect(terminateCalls).toBe(1);
      expect(pubSub.activeSubscriptionCount).toBe(0);
      expect(memFs.fileCount).toBe(0);
      expect(memFs.size).toBe(0);

      const leaveReply = ws.parsed().find((m) => m[1] === "6");
      expect(leaveReply).toEqual(["1", "6", topic, "phx_reply", { status: "ok", response: {} }]);

      const afterLeaveReply = ws.parsed().find((m) => m[1] === "7");
      expect(afterLeaveReply).toEqual([
        "1",
        "7",
        topic,
        "phx_reply",
        { status: "error", response: { reason: "unjoined" } },
      ]);
    });

    it("handles abrupt WebSocket disconnect mid-await: aborts tasks immediately, skips queued work on closed socket, and cleans all resources", async () => {
      const slowEventGate = createDeferred<void>();
      let assignSignal: AbortSignal | undefined;
      let startSignal: AbortSignal | undefined;
      let handleInfoCalls = 0;
      let terminateCalls = 0;
      let uploadRef = "";

      const lv = createLiveView<
        { count: number; data: AsyncResult<string> },
        { type: "slow_event" },
        { type: "tick" }
      >({
        async mount(socket) {
          socket.assign({ count: 0, data: AsyncResult.ok("init") });
          await socket.subscribe("room:abrupt");
          await socket.allowUpload("doc", { accept: [".txt"], max_entries: 1, max_file_size: 512 });
        },
        async handleEvent(event, socket) {
          if (event.type === "slow_event") {
            socket.assignAsync("data", (signal) => {
              assignSignal = signal;
              return new Promise<string>(() => {});
            });
            socket.startAsync("worker", (signal) => {
              startSignal = signal;
              return new Promise<string>(() => {});
            });
            await slowEventGate.promise;
            socket.assign({ count: 1 });
          }
        },
        handleInfo() {
          handleInfoCalls += 1;
        },
        terminate() {
          terminateCalls += 1;
        },
        render(ctx, meta) {
          uploadRef = meta.uploads.doc.ref;
          return <div>{ctx.count}</div>;
        },
      });

      const pubSub = new TrackingPubSub();
      const memFs = new MemoryFileSystemAdaptor();
      const ws = new TrackingWsAdaptor();
      new WsHandler(ws, {
        router: { "/abrupt": lv },
        fileSysAdaptor: memFs,
        serDe,
        flashAdaptor: new SessionFlashAdaptor(),
        pubSub,
      });

      const topic = "lv:phx-abrupt";
      await ws.sendIncoming(await buildJoinMsg(topic, "http://localhost:4000/abrupt"));

      // Preflight + join upload + write initial partial chunk
      await ws.sendIncoming([
        "1",
        "2",
        topic,
        "allow_upload",
        {
          ref: uploadRef,
          entries: [{ ref: "0", name: "abrupt.txt", type: "text/plain", size: 32, last_modified: 1 }],
        },
      ]);
      const token = ws.parsed().at(-1)![4].response.entries["0"] as string;
      await ws.sendIncoming(["u1", "3", "lvu:0", "phx_join", { token }]);
      await ws.sendIncomingBinary(
        await binarySerDe.serialize({
          joinRef: "u1",
          msgRef: "4",
          topic: "lvu:0",
          event: "chunk",
          payload: Buffer.from("chunk-1"),
        })
      );
      expect(memFs.fileCount).toBe(1);

      // Start slow_event
      const slowPromise = ws.sendIncoming([
        "1",
        "5",
        topic,
        "event",
        { type: "click", event: "slow_event", value: {} },
      ]);
      await flushMicrotasks(2);

      // Queue PubSub info and a second upload chunk BEFORE abrupt disconnect
      await pubSub.broadcast("room:abrupt", { type: "tick" });
      await ws.sendIncomingBinary(
        await binarySerDe.serialize({
          joinRef: "u1",
          msgRef: "6",
          topic: "lvu:0",
          event: "chunk",
          payload: Buffer.from("chunk-2"),
        })
      );

      // Abruptly disconnect WebSocket while slow_event is still paused!
      ws.abruptDisconnect();

      // Async tasks MUST be aborted immediately upon close, even before slow_event resolves
      expect(assignSignal?.aborted).toBe(true);
      expect(startSignal?.aborted).toBe(true);

      // Resolve slow_event and drain
      slowEventGate.resolve();
      await slowPromise;
      await flushMicrotasks(12);

      expect(ws.sendsAfterClose).toBe(0);
      expect(handleInfoCalls).toBe(0);
      expect(terminateCalls).toBe(1);
      expect(pubSub.activeSubscriptionCount).toBe(0);
      expect(memFs.fileCount).toBe(0);
      expect(memFs.size).toBe(0);
    });

    it("isolates stale info and async_result messages across phx_leave -> live_redirect phx_join on the same socket", async () => {
      const slowA = createDeferred<void>();
      const viewBReceived: string[] = [];

      const viewA = createLiveView<{ v: string }, { type: "hold" }, { type: "from_a" }>({
        async mount(socket) {
          socket.assign({ v: "A" });
          await socket.subscribe("room:view-a");
        },
        async handleEvent(event) {
          if (event.type === "hold") {
            await slowA.promise;
          }
        },
        render(ctx) {
          return <div>{ctx.v}</div>;
        },
      });

      const viewB = createLiveView<{ v: string }, never, { type: "from_a" }>({
        mount(socket) {
          socket.assign({ v: "B" });
        },
        handleInfo(info) {
          viewBReceived.push(`info:${info.type}`);
        },
        handleAsync(name) {
          viewBReceived.push(`async:${name}`);
        },
        render(ctx) {
          return <div>{ctx.v}</div>;
        },
      });

      const pubSub = new TrackingPubSub();
      const ws = new TrackingWsAdaptor();
      const handler = new WsHandler(ws, {
        router: { "/a": viewA, "/b": viewB },
        fileSysAdaptor: new MemoryFileSystemAdaptor(),
        serDe,
        flashAdaptor: new SessionFlashAdaptor(),
        pubSub,
      });

      const topic = "lv:phx-shared";
      await ws.sendIncoming(await buildJoinMsg(topic, "http://localhost:4000/a", "1", "1"));

      // Hold View A in an event, queue leave -> join B, and broadcast stale info for View A
      const holdPromise = ws.sendIncoming(["1", "2", topic, "event", { type: "click", event: "hold", value: {} }]);
      await flushMicrotasks(2);
      await ws.sendIncoming(["1", "3", topic, "phx_leave", {}]);
      await pubSub.broadcast("room:view-a", { type: "from_a" });
      await ws.sendIncoming(await buildJoinMsg(topic, "http://localhost:4000/b", "2", "4", true));

      slowA.resolve();
      await holdPromise;
      await flushMicrotasks(12);

      // Explicitly inject stale joinRef="1" async_result and component_async_result while View B (joinRef="2") is active
      await handler.handleMsg([
        "1",
        null,
        topic,
        "async_result",
        { kind: "start", name: "stale-task", outcome: { ok: true, result: "old" } },
      ]);
      await handler.handleMsg([
        "1",
        null,
        topic,
        "component_async_result",
        { cid: 1, completion: { kind: "start", name: "stale-comp", outcome: { ok: true, result: "old" } } },
      ]);
      await flushMicrotasks(4);

      expect(viewBReceived).toEqual([]);
      expect(pubSub.activeSubscriptionCount).toBe(0);

      await ws.sendIncoming(["2", "5", topic, "phx_leave", {}]);
    });

    it("unsubscribes immediately if socket disconnects while pubSub.subscribe is still awaiting", async () => {
      const pubSub = new TrackingPubSub();
      pubSub.subscribeStarted = createDeferred<void>();
      pubSub.subscribeGate = createDeferred<void>();

      const lv = createLiveView({
        async mount(socket) {
          await socket.subscribe("room:slow-sub");
        },
        render() {
          return <div>ok</div>;
        },
      });

      const ws = new TrackingWsAdaptor();
      new WsHandler(ws, {
        router: { "/slow-sub": lv },
        fileSysAdaptor: new MemoryFileSystemAdaptor(),
        serDe,
        flashAdaptor: new SessionFlashAdaptor(),
        pubSub,
      });

      const joinPromise = ws.sendIncoming(await buildJoinMsg("lv:phx-slow-sub", "http://localhost:4000/slow-sub"));
      // Wait deterministically until pubSub.subscribe() has actually been entered
      await pubSub.subscribeStarted.promise;

      // Disconnect while mount's pubSub.subscribe() is still awaiting
      ws.abruptDisconnect();
      pubSub.subscribeGate.resolve();
      await joinPromise;
      await flushMicrotasks(10);

      expect(pubSub.subscribeCalls).toBe(1);
      expect(pubSub.activeSubscriptionCount).toBe(0);
      expect(pubSub.unsubscribeCalls).toBeGreaterThanOrEqual(1);
    });
  });

  describe("Error boundaries for throwing lifecycle callbacks", () => {
    let errorSpy: jest.SpyInstance;

    beforeEach(() => {
      errorSpy = jest.spyOn(console, "error").mockImplementation(() => {});
    });

    afterEach(() => {
      errorSpy.mockRestore();
    });

    it("handles throwing mount cleanly: sends join_error reply, cleans up partial resources, and allows subsequent join", async () => {
      let asyncSignal: AbortSignal | undefined;
      let shouldFail = true;
      const errors: unknown[] = [];

      const lv = createLiveView<{ ok: string; data: AsyncResult<string> }>({
        async mount(socket) {
          socket.assign({ ok: "yes", data: AsyncResult.ok("init") });
          await socket.subscribe("room:mount-fail");
          socket.assignAsync("data", (signal) => {
            asyncSignal = signal;
            return new Promise<string>(() => {});
          });
          if (shouldFail) {
            throw new Error("mount_boom");
          }
        },
        render(ctx) {
          return <div>{ctx.ok}</div>;
        },
      });

      const pubSub = new TrackingPubSub();
      const ws = new TrackingWsAdaptor();
      new WsHandler(ws, {
        router: { "/mount-err": lv },
        fileSysAdaptor: new MemoryFileSystemAdaptor(),
        serDe,
        flashAdaptor: new SessionFlashAdaptor(),
        pubSub,
        onError: (err) => errors.push(err),
      });

      const topic = "lv:phx-mount-err";
      await ws.sendIncoming(await buildJoinMsg(topic, "http://localhost:4000/mount-err", "1", "1"));
      await flushMicrotasks(4);

      expect(errors).toHaveLength(1);
      expect((errors[0] as Error).message).toBe("mount_boom");
      expect(asyncSignal?.aborted).toBe(true);
      expect(pubSub.activeSubscriptionCount).toBe(0);
      expect(ws.parsed()[0]).toEqual([
        "1",
        "1",
        topic,
        "phx_reply",
        { status: "error", response: { reason: "join_error" } },
      ]);

      // Subsequent valid join on same WebSocket succeeds cleanly
      shouldFail = false;
      await ws.sendIncoming(await buildJoinMsg(topic, "http://localhost:4000/mount-err", "2", "2"));
      expect(ws.parsed()[1][4].status).toBe("ok");
      expect(pubSub.activeSubscriptionCount).toBe(1);

      await ws.sendIncoming(["2", "3", topic, "phx_leave", {}]);
      expect(pubSub.activeSubscriptionCount).toBe(0);
    });

    it("handles throwing handleParams during join, client live_patch, and server pushPatch without corrupting socket URL", async () => {
      const errors: unknown[] = [];
      let failInitial = true;
      let observedUrl = "";

      const lv = createLiveView<{ page: string; seenUrl: string }, { type: "check_url" } | { type: "bad_push_patch" }>(
        {
          mount(socket) {
            socket.assign({ page: "1", seenUrl: "" });
          },
          handleParams(url, socket) {
            const page = url.searchParams.get("page") ?? "1";
            if (failInitial || page === "bad") {
              throw new Error(`handleParams_boom:${page}`);
            }
            socket.assign({ page });
          },
          async handleEvent(event, socket) {
            if (event.type === "check_url") {
              observedUrl = socket.url.pathname + socket.url.search;
              socket.assign({ seenUrl: `ok:${socket.url.searchParams.get("page")}` });
            } else if (event.type === "bad_push_patch") {
              await socket.pushPatch("/params", new URLSearchParams({ page: "bad" }));
            }
          },
          render(ctx) {
            return (
              <div>
                <span>{ctx.page}</span>
                <span>{ctx.seenUrl}</span>
              </div>
            );
          },
        }
      );

      const ws = new TrackingWsAdaptor();
      new WsHandler(ws, {
        router: { "/params": lv },
        fileSysAdaptor: new MemoryFileSystemAdaptor(),
        serDe,
        flashAdaptor: new SessionFlashAdaptor(),
        pubSub: new TrackingPubSub(),
        onError: (err) => errors.push(err),
      });

      const topic = "lv:phx-params-err";

      // 1. Throw during phx_join handleParams
      await ws.sendIncoming(await buildJoinMsg(topic, "http://localhost:4000/params?page=1", "1", "1"));
      expect(ws.parsed().at(-1)).toEqual([
        "1",
        "1",
        topic,
        "phx_reply",
        { status: "error", response: { reason: "join_error" } },
      ]);

      // 2. Join cleanly on ?page=1
      failInitial = false;
      await ws.sendIncoming(await buildJoinMsg(topic, "http://localhost:4000/params?page=1", "2", "2"));
      expect(ws.parsed().at(-1)![4].status).toBe("ok");

      // 3. Throw during client live_patch -> error reply + URL rolled back to ?page=1
      await ws.sendIncoming(["2", "3", topic, "live_patch", { url: "http://localhost:4000/params?page=bad" }]);
      expect(ws.parsed().at(-1)).toEqual([
        "2",
        "3",
        topic,
        "phx_reply",
        { status: "error", response: { reason: "error" } },
      ]);

      // 4. Throw during server pushPatch -> error reply + URL still rolled back to ?page=1
      await ws.sendIncoming(["2", "4", topic, "event", { type: "click", event: "bad_push_patch", value: {} }]);
      expect(ws.parsed().at(-1)).toEqual([
        "2",
        "4",
        topic,
        "phx_reply",
        { status: "error", response: { reason: "error" } },
      ]);

      // 5. Subsequent event verifies socket URL was NOT corrupted and pendingNav was cleared
      await ws.sendIncoming(["2", "5", topic, "event", { type: "click", event: "check_url", value: {} }]);
      const checkReply = ws.parsed().at(-1)!;
      expect(observedUrl).toBe("/params?page=1");
      expect(checkReply[4].status).toBe("ok");
      expect(checkReply[4].response.diff).toEqual({ "1": "ok:1" });
      expect(errors.map((e) => (e as Error).message)).toEqual([
        "handleParams_boom:1",
        "handleParams_boom:bad",
        "handleParams_boom:bad",
      ]);

      await ws.sendIncoming(["2", "6", topic, "phx_leave", {}]);
    });

    it("handles throwing handleEvent (view & LiveComponent) without leaking transient reply/pushEvent/nav or failing when onError throws", async () => {
      const errors: string[] = [];

      const comp = createLiveComponent<{ n: number }, { type: "boom_comp" }>({
        mount(socket) {
          socket.assign({ n: 0 });
        },
        handleEvent(event) {
          if (event.type === "boom_comp") {
            throw new Error("comp_event_boom");
          }
        },
        render(ctx) {
          return <section>{ctx.n}</section>;
        },
      });

      const lv = createLiveView<{ count: number }, { type: "boom" } | { type: "inc" }>({
        mount(socket) {
          socket.assign({ count: 0 });
        },
        async handleEvent(event, socket) {
          if (event.type === "boom") {
            socket.pushEvent({ type: "should_not_leak" });
            socket.reply({ leaked: true });
            await socket.pushPatch("/ev", new URLSearchParams({ leaked: "1" }));
            throw new Error("event_boom");
          } else if (event.type === "inc") {
            socket.assign({ count: socket.context.count + 1 });
          }
        },
        async render(ctx, meta) {
          const child = await meta.live_component(comp, { id: "c1" });
          return (
            <div>
              <span>{ctx.count}</span>
              {child}
            </div>
          );
        },
      });

      const ws = new TrackingWsAdaptor();
      new WsHandler(ws, {
        router: { "/ev": lv },
        fileSysAdaptor: new MemoryFileSystemAdaptor(),
        serDe,
        flashAdaptor: new SessionFlashAdaptor(),
        pubSub: new TrackingPubSub(),
        onError: (err) => {
          errors.push((err as Error).message);
          // Even a throwing onError must NOT produce an unhandled rejection or wedge the queue
          throw new Error("onError_boom");
        },
      });

      const topic = "lv:phx-ev-err";
      await ws.sendIncoming(await buildJoinMsg(topic, "http://localhost:4000/ev"));

      // Trigger throwing view handleEvent
      await ws.sendIncoming(["1", "2", topic, "event", { type: "click", event: "boom", value: {} }]);
      expect(ws.parsed().at(-1)).toEqual([
        "1",
        "2",
        topic,
        "phx_reply",
        { status: "error", response: { reason: "error" } },
      ]);

      // Trigger throwing component handleEvent
      await ws.sendIncoming(["1", "3", topic, "event", { type: "click", event: "boom_comp", cid: 1, value: {} }]);
      expect(ws.parsed().at(-1)).toEqual([
        "1",
        "3",
        topic,
        "phx_reply",
        { status: "error", response: { reason: "error" } },
      ]);

      // Subsequent healthy event succeeds with NO leaked e/r/live_patch
      await ws.sendIncoming(["1", "4", topic, "event", { type: "click", event: "inc", value: {} }]);
      const okReply = ws.parsed().at(-1)!;
      expect(okReply).toEqual(["1", "4", topic, "phx_reply", { status: "ok", response: { diff: { "0": "1" } } }]);
      expect(errors).toEqual(["event_boom", "comp_event_boom"]);

      await ws.sendIncoming(["1", "5", topic, "phx_leave", {}]);
    });

    it("handles throwing handleInfo and handleAsync with phx_error frame and preserves healthy socket state", async () => {
      const errors: string[] = [];
      const asyncGate = createDeferred<string>();

      const lv = createLiveView<
        { count: number },
        { type: "start_bad_async" } | { type: "inc" },
        { type: "explode" }
      >({
        async mount(socket) {
          socket.assign({ count: 0 });
          await socket.subscribe("room:info-err");
        },
        handleEvent(event, socket) {
          if (event.type === "start_bad_async") {
            socket.startAsync("bad_job", () => asyncGate.promise);
          } else if (event.type === "inc") {
            socket.assign({ count: socket.context.count + 1 });
          }
        },
        handleInfo(info, socket) {
          if (info.type === "explode") {
            socket.pushEvent({ type: "stale_info_event" });
            throw new Error("info_boom");
          }
        },
        handleAsync() {
          throw new Error("async_handler_boom");
        },
        render(ctx) {
          return <div>{ctx.count}</div>;
        },
      });

      const pubSub = new TrackingPubSub();
      const ws = new TrackingWsAdaptor();
      new WsHandler(ws, {
        router: { "/info-err": lv },
        fileSysAdaptor: new MemoryFileSystemAdaptor(),
        serDe,
        flashAdaptor: new SessionFlashAdaptor(),
        pubSub,
        onError: (err) => errors.push((err as Error).message),
      });

      const topic = "lv:phx-info-err";
      await ws.sendIncoming(await buildJoinMsg(topic, "http://localhost:4000/info-err"));

      // Broadcast info that throws in handleInfo -> emits phx_error
      await pubSub.broadcast("room:info-err", { type: "explode" });
      await flushMicrotasks(6);
      expect(ws.parsed().at(-1)).toEqual(["1", null, topic, "phx_error", {}]);

      // Start async whose handleAsync throws -> emits phx_error
      await ws.sendIncoming(["1", "2", topic, "event", { type: "click", event: "start_bad_async", value: {} }]);
      asyncGate.resolve("done");
      await flushMicrotasks(6);
      expect(ws.parsed().at(-1)).toEqual(["1", null, topic, "phx_error", {}]);

      // Subsequent normal event still works with zero leaked pushEvent
      await ws.sendIncoming(["1", "3", topic, "event", { type: "click", event: "inc", value: {} }]);
      expect(ws.parsed().at(-1)).toEqual([
        "1",
        "3",
        topic,
        "phx_reply",
        { status: "ok", response: { diff: { "0": "1" } } },
      ]);
      expect(errors).toEqual(["info_boom", "async_handler_boom"]);

      await ws.sendIncoming(["1", "4", topic, "phx_leave", {}]);
      expect(pubSub.activeSubscriptionCount).toBe(0);
    });

    it("handles throwing render across phx_join, event, info, and live_patch without corrupting stored parts", async () => {
      let failRender = true;
      const errors: string[] = [];

      const lv = createLiveView<{ count: number; tab: string }, { type: "inc" }, { type: "bump" }>({
        async mount(socket) {
          socket.assign({ count: 0, tab: "a" });
          await socket.subscribe("room:render-err");
        },
        handleParams(url, socket) {
          const tab = url.searchParams.get("tab") ?? "a";
          socket.assign({ tab });
        },
        handleEvent(event, socket) {
          if (event.type === "inc") {
            socket.assign({ count: socket.context.count + 1 });
          }
        },
        handleInfo(info, socket) {
          if (info.type === "bump") {
            socket.assign({ count: socket.context.count + 1 });
          }
        },
        render(ctx) {
          if (failRender) {
            throw new Error("render_boom");
          }
          return (
            <div>
              <span>{ctx.count}</span>
              <span>{ctx.tab}</span>
            </div>
          );
        },
      });

      const pubSub = new TrackingPubSub();
      const ws = new TrackingWsAdaptor();
      new WsHandler(ws, {
        router: { "/render-err": lv },
        fileSysAdaptor: new MemoryFileSystemAdaptor(),
        serDe,
        flashAdaptor: new SessionFlashAdaptor(),
        pubSub,
        onError: (err) => errors.push((err as Error).message),
      });

      const topic = "lv:phx-render-err";

      // 1. Throw during phx_join render -> join_error + PubSub cleaned up
      await ws.sendIncoming(await buildJoinMsg(topic, "http://localhost:4000/render-err", "1", "1"));
      expect(ws.parsed().at(-1)).toEqual([
        "1",
        "1",
        topic,
        "phx_reply",
        { status: "error", response: { reason: "join_error" } },
      ]);
      expect(pubSub.activeSubscriptionCount).toBe(0);

      // 2. Join cleanly
      failRender = false;
      await ws.sendIncoming(await buildJoinMsg(topic, "http://localhost:4000/render-err", "2", "2"));
      expect(ws.parsed().at(-1)![4].status).toBe("ok");

      // 3. Throw during event render -> error reply
      failRender = true;
      await ws.sendIncoming(["2", "3", topic, "event", { type: "click", event: "inc", value: {} }]);
      expect(ws.parsed().at(-1)).toEqual([
        "2",
        "3",
        topic,
        "phx_reply",
        { status: "error", response: { reason: "error" } },
      ]);

      // 4. Throw during info render -> phx_error frame
      await pubSub.broadcast("room:render-err", { type: "bump" });
      await flushMicrotasks(6);
      expect(ws.parsed().at(-1)).toEqual(["2", null, topic, "phx_error", {}]);

      // 5. Throw during live_patch render -> error reply
      await ws.sendIncoming(["2", "4", topic, "live_patch", { url: "http://localhost:4000/render-err?tab=b" }]);
      expect(ws.parsed().at(-1)).toEqual([
        "2",
        "4",
        topic,
        "phx_reply",
        { status: "error", response: { reason: "error" } },
      ]);

      // 6. Recover render -> subsequent event computes an accurate diff against last valid rendered parts
      failRender = false;
      await ws.sendIncoming(["2", "5", topic, "event", { type: "click", event: "inc", value: {} }]);
      expect(ws.parsed().at(-1)).toEqual([
        "2",
        "5",
        topic,
        "phx_reply",
        { status: "ok", response: { diff: { "0": "3", "1": "b" } } },
      ]);
      expect(errors).toEqual(["render_boom", "render_boom", "render_boom", "render_boom"]);

      await ws.sendIncoming(["2", "6", topic, "phx_leave", {}]);
    });

    it("handles throwing terminate and partial unsubscribe failures without infinite loop or resource leaks", async () => {
      const errors: string[] = [];
      let terminateCalls = 0;
      let uploadRef = "";

      const lv = createLiveView({
        async mount(socket) {
          await socket.subscribe("room:fail-unsub");
          await socket.subscribe("room:ok-unsub");
          await socket.allowUpload("doc", { accept: [".txt"], max_entries: 1, max_file_size: 256 });
        },
        terminate() {
          terminateCalls += 1;
          throw new Error("terminate_boom");
        },
        render(_ctx, meta) {
          uploadRef = meta.uploads.doc.ref;
          return <div>bye</div>;
        },
      });

      const pubSub = new TrackingPubSub();
      pubSub.failUnsubscribeTopic = "room:fail-unsub";
      const memFs = new MemoryFileSystemAdaptor();
      const ws = new TrackingWsAdaptor();
      new WsHandler(ws, {
        router: { "/term-err": lv },
        fileSysAdaptor: memFs,
        serDe,
        flashAdaptor: new SessionFlashAdaptor(),
        pubSub,
        onError: (err) => errors.push((err as Error).message),
      });

      const topic = "lv:phx-term-err";
      await ws.sendIncoming(await buildJoinMsg(topic, "http://localhost:4000/term-err"));
      expect(pubSub.activeSubscriptionCount).toBe(2);

      // Write an unconsumed upload temp file
      await ws.sendIncoming([
        "1",
        "2",
        topic,
        "allow_upload",
        {
          ref: uploadRef,
          entries: [{ ref: "0", name: "orphan.txt", type: "text/plain", size: 10, last_modified: 1 }],
        },
      ]);
      const token = ws.parsed().at(-1)![4].response.entries["0"] as string;
      await ws.sendIncoming(["u1", "3", "lvu:0", "phx_join", { token }]);
      await ws.sendIncomingBinary(
        await binarySerDe.serialize({
          joinRef: "u1",
          msgRef: "4",
          topic: "lvu:0",
          event: "chunk",
          payload: Buffer.from("0123456789"),
        })
      );
      expect(memFs.fileCount).toBe(1);

      // Abrupt disconnect with throwing terminate() must NOT loop infinitely!
      ws.abruptDisconnect();
      await flushMicrotasks(12);

      expect(terminateCalls).toBe(1);
      expect(errors).toEqual(["terminate_boom"]);
      expect(memFs.fileCount).toBe(0);
      expect(memFs.size).toBe(0);
      // room:ok-unsub was still unsubscribed despite room:fail-unsub throwing
      expect(pubSub.activeSubscriptionCount).toBe(1);
    });

    it("handles component_async_result, allow_upload, progress, unjoined messages, malformed frames, and throwing debug callback cleanly", async () => {
      const errors: string[] = [];
      const compAsyncGate = createDeferred<string>();
      let uploadRef = "";

      const comp = createLiveComponent<{ n: number }, { type: "start" }>({
        mount(socket) {
          socket.assign({ n: 0 });
        },
        handleEvent(event, socket) {
          if (event.type === "start") {
            socket.startAsync("comp_job", () => compAsyncGate.promise);
          }
        },
        handleAsync() {
          throw new Error("comp_async_boom");
        },
        render(ctx) {
          return <p>{ctx.n}</p>;
        },
      });

      const lv = createLiveView<{ ok: number }>({
        async mount(socket) {
          socket.assign({ ok: 1 });
          await socket.allowUpload("doc", {
            accept: [".txt"],
            max_entries: 1,
            max_file_size: 128,
            progress() {
              throw new Error("progress_boom");
            },
          });
        },
        async render(ctx, meta) {
          uploadRef = meta.uploads.doc.ref;
          const child = await meta.live_component(comp, { id: "c1" });
          return (
            <div>
              {ctx.ok}
              {child}
            </div>
          );
        },
      });

      const ws = new TrackingWsAdaptor();
      new WsHandler(ws, {
        router: { "/edge": lv },
        fileSysAdaptor: new MemoryFileSystemAdaptor(),
        serDe,
        flashAdaptor: new SessionFlashAdaptor(),
        pubSub: new TrackingPubSub(),
        debug() {
          throw new Error("debug_boom");
        },
        onError: (err) => errors.push((err as Error).message),
      });

      const topic = "lv:phx-edge";

      // Messages before join return clean unjoined error replies (no crash)
      await ws.sendIncoming(["1", "u1", topic, "live_patch", { url: "http://localhost:4000/edge" }]);
      expect(ws.parsed().at(-1)?.[4]).toEqual({ status: "error", response: { reason: "unjoined" } });

      await ws.sendIncoming(["1", "u2", topic, "allow_upload", { ref: "missing", entries: [] }]);
      expect(ws.parsed().at(-1)?.[4]).toEqual({ status: "error", response: { reason: "unjoined" } });

      await ws.sendIncoming(["1", "u3", topic, "progress", { ref: "missing", entry_ref: "0", progress: 50 }]);
      expect(ws.parsed().at(-1)?.[4]).toEqual({ status: "error", response: { reason: "unjoined" } });

      // Malformed JSON frame invokes onError without unhandled rejection
      await ws.sendIncomingBinary(new Uint8Array([99, 0, 0]));
      expect(errors.length).toBeGreaterThanOrEqual(1);

      // Join cleanly
      await ws.sendIncoming(await buildJoinMsg(topic, "http://localhost:4000/edge"));
      expect(uploadRef).toMatch(/^phx-/);

      // Throwing allow_upload (unknown ref) -> error reply
      await ws.sendIncoming(["1", "a1", topic, "allow_upload", { ref: "unknown-ref", entries: [] }]);
      expect(ws.parsed().at(-1)).toEqual([
        "1",
        "a1",
        topic,
        "phx_reply",
        { status: "error", response: { reason: "error" } },
      ]);

      // Valid allow_upload then throwing progress callback -> error reply
      await ws.sendIncoming([
        "1",
        "a2",
        topic,
        "allow_upload",
        {
          ref: uploadRef,
          entries: [{ ref: "0", name: "p.txt", type: "text/plain", size: 4, last_modified: 1 }],
        },
      ]);
      await ws.sendIncoming(["1", "p1", topic, "progress", { ref: uploadRef, entry_ref: "0", progress: 50 }]);
      expect(ws.parsed().at(-1)).toEqual([
        "1",
        "p1",
        topic,
        "phx_reply",
        { status: "error", response: { reason: "error" } },
      ]);

      // Component handleAsync throw -> emits phx_error frame
      await ws.sendIncoming(["1", "c1", topic, "event", { type: "click", event: "start", cid: 1, value: {} }]);
      compAsyncGate.resolve("done");
      await flushMicrotasks(8);
      expect(ws.parsed().at(-1)).toEqual(["1", null, topic, "phx_error", {}]);
      expect(errors).toContain("progress_boom");
      expect(errors).toContain("comp_async_boom");

      await ws.sendIncoming(["1", "end", topic, "phx_leave", {}]);
    });
  });

  describe("Heartbeat, timer, subscription, and upload temp-file cleanup", () => {
    it("clears heartbeat intervals on phx_leave, abrupt disconnect, re-join, and 60s inactivity timeout", async () => {
      jest.useFakeTimers();
      const setIntervalSpy = jest.spyOn(global, "setInterval");
      const clearIntervalSpy = jest.spyOn(global, "clearInterval");

      try {
        let terminateCalls = 0;
        const lv = createLiveView({
          async mount(socket) {
            await socket.subscribe("room:hb");
          },
          terminate() {
            terminateCalls += 1;
          },
          render() {
            return <div>hb</div>;
          },
        });

        const pubSub = new TrackingPubSub();
        const ws = new TrackingWsAdaptor();
        new WsHandler(ws, {
          router: { "/hb": lv },
          fileSysAdaptor: new MemoryFileSystemAdaptor(),
          serDe,
          flashAdaptor: new SessionFlashAdaptor(),
          pubSub,
        });

        const topic = "lv:phx-hb";

        // 1. Join starts 1 interval
        await ws.sendIncoming(await buildJoinMsg(topic, "http://localhost:4000/hb", "1", "1"));
        expect(setIntervalSpy).toHaveBeenCalledTimes(1);
        expect(clearIntervalSpy).toHaveBeenCalledTimes(0);

        // 2. Heartbeat keeps the connection alive across 30s + 30s
        jest.advanceTimersByTime(30_000);
        await ws.sendIncoming([null, "hb1", "phoenix", "heartbeat", {}]);
        jest.advanceTimersByTime(30_000);
        expect(terminateCalls).toBe(0);
        expect(pubSub.activeSubscriptionCount).toBe(1);

        // 3. Re-join without prior leave replaces the old interval cleanly (no leaked timer)
        await ws.sendIncoming(await buildJoinMsg(topic, "http://localhost:4000/hb", "2", "2"));
        expect(setIntervalSpy).toHaveBeenCalledTimes(2);
        expect(clearIntervalSpy).toHaveBeenCalledTimes(1);
        expect(terminateCalls).toBe(1);

        // 4. Advance > 60s without heartbeat -> timeout shuts down, clears interval, unsubscribes PubSub
        jest.advanceTimersByTime(90_000);
        for (let i = 0; i < 10; i++) await Promise.resolve();
        expect(clearIntervalSpy).toHaveBeenCalledTimes(2);
        expect(terminateCalls).toBe(2);
        expect(pubSub.activeSubscriptionCount).toBe(0);

        // 5. Normal phx_leave clears interval
        await ws.sendIncoming(await buildJoinMsg(topic, "http://localhost:4000/hb", "3", "3"));
        expect(setIntervalSpy).toHaveBeenCalledTimes(3);
        await ws.sendIncoming(["3", "4", topic, "phx_leave", {}]);
        expect(clearIntervalSpy).toHaveBeenCalledTimes(3);
        expect(pubSub.activeSubscriptionCount).toBe(0);

        // 6. Abrupt disconnect clears interval immediately
        await ws.sendIncoming(await buildJoinMsg(topic, "http://localhost:4000/hb", "4", "5"));
        expect(setIntervalSpy).toHaveBeenCalledTimes(4);
        ws.abruptDisconnect();
        expect(clearIntervalSpy).toHaveBeenCalledTimes(4);
        for (let i = 0; i < 10; i++) await Promise.resolve();
        expect(pubSub.activeSubscriptionCount).toBe(0);
      } finally {
        setIntervalSpy.mockRestore();
        clearIntervalSpy.mockRestore();
        jest.useRealTimers();
      }
    });

    it("closes the transport with code 4000 on heartbeat timeout and never replies to heartbeats or events with unjoined", async () => {
      jest.useFakeTimers();
      try {
        let terminateCalls = 0;
        const lv = createLiveView<{ count: number }, { type: "inc" }>({
          async mount(socket) {
            await socket.subscribe("room:hb-close");
            socket.assign({ count: 0 });
          },
          handleEvent(event, socket) {
            if (event.type === "inc") {
              socket.assign({ count: socket.context.count + 1 });
            }
          },
          terminate() {
            terminateCalls += 1;
          },
          render(ctx) {
            return <div>{ctx.count}</div>;
          },
        });

        const closeCalls: Array<{ code?: number; reason?: string }> = [];
        class ClosableTrackingWsAdaptor extends TrackingWsAdaptor {
          // Simulate NodeWsAdaptor where close() enters CLOSING asynchronously so isClosed() stays false briefly
          close(code?: number, reason?: string): void {
            closeCalls.push({ code, reason });
          }
        }

        const pubSub = new TrackingPubSub();
        const ws = new ClosableTrackingWsAdaptor();
        new WsHandler(ws, {
          router: { "/hb-close": lv },
          fileSysAdaptor: new MemoryFileSystemAdaptor(),
          serDe,
          flashAdaptor: new SessionFlashAdaptor(),
          pubSub,
        });

        const topic = "lv:phx-hb-close";
        await ws.sendIncoming(await buildJoinMsg(topic, "http://localhost:4000/hb-close", "1", "1"));
        expect(ws.parsed()).toHaveLength(1);

        // Normal client-initiated phx_leave keeps the transport open (supports live_redirect)
        await ws.sendIncoming(["1", "leave-1", topic, "phx_leave", {}]);
        expect(closeCalls).toHaveLength(0);
        expect(ws.parsed().at(-1)).toEqual(["1", "leave-1", topic, "phx_reply", { status: "ok", response: {} }]);
        await ws.sendIncoming([null, "hb-between", "phoenix", "heartbeat", {}]);
        expect(ws.parsed().at(-1)).toEqual([null, "hb-between", "phoenix", "phx_reply", { status: "ok", response: {} }]);

        // Re-join and let heartbeat time out (> 60s)
        await ws.sendIncoming(await buildJoinMsg(topic, "http://localhost:4000/hb-close", "2", "2"));
        const sentCountBeforeTimeout = ws.sentMessages.length;
        jest.advanceTimersByTime(90_000);
        for (let i = 0; i < 10; i++) await Promise.resolve();

        expect(terminateCalls).toBe(2);
        expect(pubSub.activeSubscriptionCount).toBe(0);
        expect(closeCalls).toEqual([{ code: 4000, reason: "heartbeat timeout" }]);
        expect(closeCalls[0].code).not.toBe(1000);

        // While the closing handshake is still in progress (isClosed() === false), do NOT reply ok to
        // heartbeats, do NOT return reason:"unjoined", and do NOT accept a new phx_join on the dying socket.
        await ws.sendIncoming([null, "hb-zombie", "phoenix", "heartbeat", {}]);
        await ws.sendIncoming(["2", "ev-zombie", topic, "event", { type: "click", event: "inc", value: {} }]);
        await ws.sendIncoming(await buildJoinMsg(topic, "http://localhost:4000/hb-close", "3", "3"));
        expect(ws.sentMessages.length).toBe(sentCountBeforeTimeout);
      } finally {
        jest.useRealTimers();
      }
    });

    it("falls back to phx_error and blocks zombie replies on heartbeat timeout when adaptor lacks close(), while allowing channel rejoin", async () => {
      jest.useFakeTimers();
      try {
        let terminateCalls = 0;
        const lv = createLiveView<{ count: number }, { type: "inc" }>({
          async mount(socket) {
            await socket.subscribe("room:hb-fallback");
            socket.assign({ count: 0 });
          },
          handleEvent(event, socket) {
            if (event.type === "inc") {
              socket.assign({ count: socket.context.count + 1 });
            }
          },
          terminate() {
            terminateCalls += 1;
          },
          render(ctx) {
            return <div>{ctx.count}</div>;
          },
        });

        const pubSub = new TrackingPubSub();
        const ws = new TrackingWsAdaptor();
        new WsHandler(ws, {
          router: { "/hb-fallback": lv },
          fileSysAdaptor: new MemoryFileSystemAdaptor(),
          serDe,
          flashAdaptor: new SessionFlashAdaptor(),
          pubSub,
        });

        const topic = "lv:phx-hb-fallback";
        await ws.sendIncoming(await buildJoinMsg(topic, "http://localhost:4000/hb-fallback", "1", "1"));
        const sentBeforeTimeout = ws.sentMessages.length;

        jest.advanceTimersByTime(90_000);
        for (let i = 0; i < 10; i++) await Promise.resolve();

        expect(terminateCalls).toBe(1);
        expect(pubSub.activeSubscriptionCount).toBe(0);
        expect(ws.parsed().slice(sentBeforeTimeout)).toEqual([["1", null, topic, "phx_error", {}]]);

        // Before rejoin: heartbeat and event must be suppressed (no zombie ok, no unjoined error)
        const sentAfterError = ws.sentMessages.length;
        await ws.sendIncoming([null, "hb-dead", "phoenix", "heartbeat", {}]);
        await ws.sendIncoming(["1", "ev-dead", topic, "event", { type: "click", event: "inc", value: {} }]);
        expect(ws.sentMessages.length).toBe(sentAfterError);

        // Channel rejoin on the still-open adaptor resets closing state and resumes normal operation
        await ws.sendIncoming(await buildJoinMsg(topic, "http://localhost:4000/hb-fallback", "2", "2"));
        expect(ws.parsed().at(-1)?.[4]?.status).toBe("ok");
        await ws.sendIncoming(["2", "ev-live", topic, "event", { type: "click", event: "inc", value: {} }]);
        expect(ws.parsed().at(-1)?.[4]?.status).toBe("ok");
        expect(JSON.stringify(ws.parsed().at(-1)?.[4]?.response?.diff)).toContain("1");
        await ws.sendIncoming([null, "hb-live", "phoenix", "heartbeat", {}]);
        expect(ws.parsed().at(-1)).toEqual([null, "hb-live", "phoenix", "phx_reply", { status: "ok", response: {} }]);
      } finally {
        jest.useRealTimers();
      }
    });

    it("respects heartbeatTimeoutMs: false (no interval) and custom numeric timeouts", async () => {
      jest.useFakeTimers();
      const setIntervalSpy = jest.spyOn(global, "setInterval");
      try {
        const lv = createLiveView({
          render() {
            return <div>hb-opt</div>;
          },
        });
        const wsDisabled = new TrackingWsAdaptor();
        new WsHandler(wsDisabled, {
          router: { "/hb-opt": lv },
          fileSysAdaptor: new MemoryFileSystemAdaptor(),
          serDe,
          flashAdaptor: new SessionFlashAdaptor(),
          pubSub: new TrackingPubSub(),
          heartbeatTimeoutMs: false,
        });
        await wsDisabled.sendIncoming(await buildJoinMsg("lv:hb-off", "http://localhost:4000/hb-opt", "1", "1"));
        expect(setIntervalSpy).not.toHaveBeenCalled();
        jest.advanceTimersByTime(300_000);
        for (let i = 0; i < 10; i++) await Promise.resolve();
        await wsDisabled.sendIncoming([null, "hb-still-ok", "phoenix", "heartbeat", {}]);
        expect(wsDisabled.parsed().at(-1)).toEqual([
          null,
          "hb-still-ok",
          "phoenix",
          "phx_reply",
          { status: "ok", response: {} },
        ]);

        const closeCalls: Array<{ code?: number; reason?: string }> = [];
        class ClosableAdaptor extends TrackingWsAdaptor {
          close(code?: number, reason?: string): void {
            closeCalls.push({ code, reason });
            this.abruptDisconnect();
          }
        }
        const wsCustom = new ClosableAdaptor();
        new WsHandler(wsCustom, {
          router: { "/hb-opt": lv },
          fileSysAdaptor: new MemoryFileSystemAdaptor(),
          serDe,
          flashAdaptor: new SessionFlashAdaptor(),
          pubSub: new TrackingPubSub(),
          heartbeatTimeoutMs: 1_000,
        });
        await wsCustom.sendIncoming(await buildJoinMsg("lv:hb-1s", "http://localhost:4000/hb-opt", "1", "1"));
        expect(setIntervalSpy).toHaveBeenCalledTimes(1);
        jest.advanceTimersByTime(2_000);
        for (let i = 0; i < 10; i++) await Promise.resolve();
        expect(closeCalls).toEqual([{ code: 4000, reason: "heartbeat timeout" }]);
      } finally {
        setIntervalSpy.mockRestore();
        jest.useRealTimers();
      }
    });

    it("cleans real disk temp files on NodeFileSystemAdaptor across lvu:* leave, lv:* leave, abrupt disconnect, and chunk append failure", async () => {
      const errorSpy = jest.spyOn(console, "error").mockImplementation(() => {});
      const baseFs = new NodeFileSystemAdaptor();
      const createdPaths: string[] = [];
      let failAppend = false;

      const spyFs: FileSystemAdaptor = {
        tempPath: (part) => {
          const p = baseFs.tempPath(`ws-conc-${part}`);
          createdPaths.push(p);
          return p;
        },
        writeTempFile: (dest, data) => baseFs.writeTempFile(dest, data),
        createOrAppendFile: (dest, src) => {
          if (failAppend) {
            throw new Error("simulated_disk_append_error");
          }
          baseFs.createOrAppendFile(dest, src);
        },
        readTempFile: (p) => baseFs.readTempFile(p),
        deleteTempFile: (p) => baseFs.deleteTempFile(p),
      };

      try {
        let uploadRef = "";
        const lv = createLiveView({
          async mount(socket) {
            await socket.allowUpload("files", {
              accept: [".txt"],
              max_entries: 3,
              max_file_size: 1024,
            });
          },
          render(_ctx, meta) {
            uploadRef = meta.uploads.files.ref;
            return <div>disk-upload</div>;
          },
        });

        // Scenario A: lvu:* phx_leave cleans incomplete entry; lv:* phx_leave cleans remaining entries
        const ws1 = new TrackingWsAdaptor();
        new WsHandler(ws1, {
          router: { "/disk": lv },
          fileSysAdaptor: spyFs,
          serDe,
          flashAdaptor: new SessionFlashAdaptor(),
          pubSub: new TrackingPubSub(),
        });

        const topic1 = "lv:phx-disk-1";
        await ws1.sendIncoming(await buildJoinMsg(topic1, "http://localhost:4000/disk"));
        await ws1.sendIncoming([
          "1",
          "2",
          topic1,
          "allow_upload",
          {
            ref: uploadRef,
            entries: [
              { ref: "0", name: "a.txt", type: "text/plain", size: 20, last_modified: 1 },
              { ref: "1", name: "b.txt", type: "text/plain", size: 20, last_modified: 2 },
            ],
          },
        ]);
        const entries1 = ws1.parsed().at(-1)![4].response.entries as Record<string, string>;

        await ws1.sendIncoming(["u0", "3", "lvu:0", "phx_join", { token: entries1["0"] }]);
        await ws1.sendIncoming(["u1", "4", "lvu:1", "phx_join", { token: entries1["1"] }]);

        await ws1.sendIncomingBinary(
          await binarySerDe.serialize({
            joinRef: "u0",
            msgRef: "5",
            topic: "lvu:0",
            event: "chunk",
            payload: Buffer.from("aaaa"),
          })
        );
        await ws1.sendIncomingBinary(
          await binarySerDe.serialize({
            joinRef: "u1",
            msgRef: "6",
            topic: "lvu:1",
            event: "chunk",
            payload: Buffer.from("bbbb"),
          })
        );

        // Simulate createOrAppendFile failure -> temp chunk file must NOT leak and client gets error reply
        failAppend = true;
        await ws1.sendIncomingBinary(
          await binarySerDe.serialize({
            joinRef: "u1",
            msgRef: "7",
            topic: "lvu:1",
            event: "chunk",
            payload: Buffer.from("cccc"),
          })
        );
        failAppend = false;
        expect(ws1.parsed().at(-1)).toEqual([
          "u1",
          "7",
          "lvu:1",
          "phx_reply",
          { status: "error", response: { reason: "error" } },
        ]);

        // Leave lvu:0 (incomplete) then leave lv:*
        await ws1.sendIncoming(["u0", "8", "lvu:0", "phx_leave", {}]);
        await ws1.sendIncoming(["1", "9", topic1, "phx_leave", {}]);

        const remainingAfterLeave = createdPaths.filter((p) => fs.existsSync(p));
        expect(remainingAfterLeave).toEqual([]);

        // Scenario B: Abrupt disconnect cleans real disk temp files
        createdPaths.length = 0;
        const ws2 = new TrackingWsAdaptor();
        new WsHandler(ws2, {
          router: { "/disk": lv },
          fileSysAdaptor: spyFs,
          serDe,
          flashAdaptor: new SessionFlashAdaptor(),
          pubSub: new TrackingPubSub(),
        });

        const topic2 = "lv:phx-disk-2";
        await ws2.sendIncoming(await buildJoinMsg(topic2, "http://localhost:4000/disk"));
        await ws2.sendIncoming([
          "1",
          "2",
          topic2,
          "allow_upload",
          {
            ref: uploadRef,
            entries: [{ ref: "0", name: "c.txt", type: "text/plain", size: 20, last_modified: 3 }],
          },
        ]);
        const token2 = ws2.parsed().at(-1)![4].response.entries["0"] as string;
        await ws2.sendIncoming(["u2", "3", "lvu:0", "phx_join", { token: token2 }]);
        await ws2.sendIncomingBinary(
          await binarySerDe.serialize({
            joinRef: "u2",
            msgRef: "4",
            topic: "lvu:0",
            event: "chunk",
            payload: Buffer.from("disk-abrupt"),
          })
        );
        expect(createdPaths.some((p) => fs.existsSync(p))).toBe(true);

        ws2.abruptDisconnect();
        await flushMicrotasks(10);

        const remainingAfterAbrupt = createdPaths.filter((p) => fs.existsSync(p));
        expect(remainingAfterAbrupt).toEqual([]);
      } finally {
        errorSpy.mockRestore();
        for (const p of createdPaths) {
          if (fs.existsSync(p)) {
            fs.rmSync(p, { force: true });
          }
        }
      }
    });

    it("survives 20 concurrent WsHandler lifecycles with zero leaked subscriptions, temp files, timers, or unhandled rejections", async () => {
      const errorSpy = jest.spyOn(console, "error").mockImplementation(() => {});
      const pubSub = new TrackingPubSub();
      const memFs = new MemoryFileSystemAdaptor();
      let terminatedCount = 0;

      const makeFleetView = (onUploadRef: (ref: string) => void) =>
        createLiveView<
          { id: string; clicks: number; infoCount: number; asyncVal: AsyncResult<string> },
          { type: "click" } | { type: "fail" },
          { type: "broadcast" }
        >({
          async mount(socket, _session, params) {
            const id = String(params.id ?? "0");
            socket.assign({
              id,
              clicks: 0,
              infoCount: 0,
              asyncVal: AsyncResult.ok("init"),
            });
            await socket.subscribe("room:fleet");
            await socket.allowUpload("att", { accept: [".txt"], max_entries: 1, max_file_size: 256 });
          },
          handleEvent(event, socket) {
            if (event.type === "click") {
              socket.assign({ clicks: socket.context.clicks + 1 });
              socket.assignAsync("asyncVal", async () => `ok-${socket.context.id}-${socket.context.clicks}`);
            } else if (event.type === "fail") {
              throw new Error(`boom-${socket.context.id}`);
            }
          },
          handleInfo(info, socket) {
            if (info.type === "broadcast") {
              socket.assign({ infoCount: socket.context.infoCount + 1 });
            }
          },
          terminate() {
            terminatedCount += 1;
          },
          render(ctx, meta) {
            onUploadRef(meta.uploads.att.ref);
            const v = ctx.asyncVal.ok ? ctx.asyncVal.result : "...";
            return (
              <div>
                {ctx.id}:{ctx.clicks}:{ctx.infoCount}:{v}
              </div>
            );
          },
        });

      try {
        const count = 20;
        const runs = Array.from({ length: count }, async (_, i) => {
          const ws = new TrackingWsAdaptor();
          let uploadRef = "";
          const wrappedLv = makeFleetView((ref) => {
            uploadRef = ref;
          });

          new WsHandler(ws, {
            router: { "/fleet": wrappedLv },
            fileSysAdaptor: memFs,
            serDe,
            flashAdaptor: new SessionFlashAdaptor(),
            pubSub,
          });

          const topic = `lv:phx-fleet-${i}`;
          await ws.sendIncoming(await buildJoinMsg(topic, `http://localhost:4000/fleet?id=${i}`));
          await ws.sendIncoming(["1", "2", topic, "event", { type: "click", event: "click", value: {} }]);

          if (i % 3 === 0) {
            await ws.sendIncoming(["1", "3", topic, "event", { type: "click", event: "fail", value: {} }]);
          }

          await ws.sendIncoming([
            "1",
            "4",
            topic,
            "allow_upload",
            {
              ref: uploadRef,
              entries: [{ ref: "0", name: `f-${i}.txt`, type: "text/plain", size: 16, last_modified: i }],
            },
          ]);
          const token = ws.parsed().at(-1)![4].response.entries["0"] as string;
          await ws.sendIncoming(["u1", "5", "lvu:0", "phx_join", { token }]);
          await ws.sendIncomingBinary(
            await binarySerDe.serialize({
              joinRef: "u1",
              msgRef: "6",
              topic: "lvu:0",
              event: "chunk",
              payload: Buffer.from(`payload-${i}`),
            })
          );

          await pubSub.broadcast("room:fleet", { type: "broadcast" });

          // Half leave normally, half disconnect abruptly
          if (i % 2 === 0) {
            await ws.sendIncoming(["1", "7", topic, "phx_leave", {}]);
          } else {
            ws.abruptDisconnect();
          }

          return ws;
        });

        const sockets = await Promise.all(runs);
        await flushMicrotasks(15);

        expect(terminatedCount).toBe(count);
        expect(pubSub.activeSubscriptionCount).toBe(0);
        expect(memFs.fileCount).toBe(0);
        expect(memFs.size).toBe(0);
        for (const ws of sockets) {
          expect(ws.sendsAfterClose).toBe(0);
        }
      } finally {
        errorSpy.mockRestore();
      }
    });
  });
});
