import { createLiveView, createLiveComponent, html, LiveStreamRegistry, WsHandler, WsHandlerConfig } from "../..";
import { handleHttpLiveView } from "../adaptor/http";
import { SessionFlashAdaptor } from "../adaptor/sessionFlashAdaptor";
import { JsonSerDe } from "../adaptor/jsonSerDe";
import { TestNodeFileSystemAdatptor } from "../adaptor/testFilesAdatptor";
import { SingleProcessPubSub } from "../pubsub";
import { LiveViewRouter } from "../live";
import { WsAdaptor } from "../adaptor/websocket";

interface Item {
  id: number;
  label: string;
}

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
}

describe("LiveStreamRegistry and LiveStream", () => {
  it("generates sequential refs and default dom IDs, and enforces streamConfigure rules", () => {
    const registry = new LiveStreamRegistry();
    registry.streamConfigure<{ slug: string }>("posts", { domId: (p) => `post-${p.slug}` });

    expect(() => registry.streamConfigure("posts", { domId: (p: any) => `x-${p.slug}` })).toThrow(/re-configure/);

    registry.stream("posts", [{ slug: "hello" }]);
    registry.stream("items", [
      { id: 1, label: "One" },
      { id: 2, label: "Two" },
    ]);

    expect(() => registry.streamConfigure("items", { domId: (i: any) => `item-${i.id}` })).toThrow(/after it has been streamed/);

    const posts = registry.getStream("posts")!;
    const items = registry.getStream("items")!;
    expect(posts.ref).toBe("0");
    expect(items.ref).toBe("1");

    expect([...posts]).toEqual([["post-hello", { slug: "hello" }]]);
    expect([...items]).toEqual([
      ["items-1", { id: 1, label: "One" }],
      ["items-2", { id: 2, label: "Two" }],
    ]);

    // Phoenix 1.2.18 stores inserts newest-first in wire annotation
    expect(items.wireAnnotation()).toEqual([
      "1",
      [
        ["items-2", -1, null, null],
        ["items-1", -1, null, null],
      ],
      [],
    ]);
  });

  it("throws when default domId cannot find id property or stream is undefined", () => {
    const registry = new LiveStreamRegistry();
    expect(() => registry.stream("bad", [{ name: "no-id" }])).toThrow(/id/);
    expect(() => registry.streamInsert("missing", { id: 1 })).toThrow(/No stream/);
    expect(() => registry.streamDelete("missing", { id: 1 })).toThrow(/No stream/);
    expect(() => registry.streamDeleteByDomId("missing", "missing-1")).toThrow(/No stream/);
  });

  it("deduplicates same domId within a single render cycle keeping the latest item in forward order", () => {
    const registry = new LiveStreamRegistry();
    registry.stream("items", [
      { id: 1, label: "Alpha" },
      { id: 2, label: "Beta" },
    ]);
    registry.streamInsert("items", { id: 1, label: "Alpha v2" }, { updateOnly: true });

    const stream = registry.getStream<Item>("items")!;
    const iterated: Array<[string, Item]> = [];
    for (const entry of stream) {
      iterated.push(entry);
    }
    expect(iterated).toEqual([
      ["items-2", { id: 2, label: "Beta" }],
      ["items-1", { id: 1, label: "Alpha v2" }],
    ]);
  });

  it("prunes inserts, deletes, reset, and changed flags after render", () => {
    const registry = new LiveStreamRegistry();
    registry.stream("items", [{ id: 1, label: "Alpha" }]);
    registry.streamDeleteByDomId("items", "items-99");
    registry.stream("items", [{ id: 2, label: "Beta" }], { reset: true });

    const stream = registry.getStream<Item>("items")!;
    expect(stream.inserts.length).toBe(2);
    expect(stream.deletes).toEqual(["items-99"]);
    expect(stream.reset).toBe(true);
    expect(stream.changed).toBe(true);

    registry.pruneAll();

    expect(stream.inserts).toEqual([]);
    expect(stream.deletes).toEqual([]);
    expect(stream.reset).toBe(false);
    expect(stream.changed).toBe(false);
    expect([...stream]).toEqual([]);
  });
});

describe("LiveView streams SSR and WebSocket wire protocol", () => {
  const streamsLiveView = createLiveView<
    { step: string; note: string },
    | { type: "noop" }
    | { type: "prepend" }
    | { type: "append-limit" }
    | { type: "update-only" }
    | { type: "delete-by-id" }
    | { type: "reset-stream" }
  >({
    mount(socket) {
      socket.assign({ step: "mounted", note: "initial" });
      socket.stream<Item>("items", [
        { id: 1, label: "Alpha" },
        { id: 2, label: "Beta" },
      ]);
    },
    handleEvent(event, socket) {
      switch (event.type) {
        case "noop":
          socket.assign({ note: "touched" });
          break;
        case "prepend":
          socket.assign({ step: "prepended" });
          socket.streamInsert("items", { id: 3, label: "Gamma" }, { at: 0 });
          break;
        case "append-limit":
          socket.assign({ step: "appended" });
          socket.streamInsert("items", { id: 4, label: "Delta" }, { at: -1, limit: -3 });
          break;
        case "update-only":
          socket.assign({ step: "updated" });
          socket.streamInsert("items", { id: 2, label: "Beta (edited)" }, { updateOnly: true });
          break;
        case "delete-by-id":
          socket.assign({ step: "deleted" });
          socket.streamDeleteByDomId("items", "items-1");
          break;
        case "reset-stream":
          socket.assign({ step: "reset" });
          socket.stream("items", [{ id: 10, label: "Fresh" }], { reset: true });
          break;
      }
    },
    render(ctx, meta) {
      return html`<main><span id="step">${ctx.step}</span><span id="note">${ctx.note}</span><ul id="items" phx-update="stream">${meta.streams.items.map(
        ([domId, item]: [string, Item]) => html`<li id="${domId}">${item.label}</li>`
      )}</ul></main>`;
    },
  });

  it("renders full stream items in disconnected HTTP SSR", async () => {
    const serDe = new JsonSerDe();
    const sessionData: Record<string, any> = {};
    const rendered = await handleHttpLiveView(
      () => "lv-ssr",
      () => "csrf-123",
      streamsLiveView,
      {
        getSessionData: () => sessionData,
        getRequestUrl: () => new URL("http://localhost:4000/streams"),
        getRequestPath: () => "/streams",
        onRedirect: () => {},
        getSerDe: () => serDe,
      },
      (_title, _csrf, content) => html`<html><body>${content}</body></html>`,
      {}
    );

    expect(rendered).toContain('<ul id="items" phx-update="stream"><li id="items-1">Alpha</li><li id="items-2">Beta</li></ul>');
  });

  it("emits Phoenix 1.2.18 stream payloads, omits unchanged stream slots, and prunes memory after every render", async () => {
    let capturedSocket: any;
    const inspectedLiveView = createLiveView<
      { step: string; note: string },
      { type: "noop" } | { type: "prepend" } | { type: "delete" } | { type: "reset" }
    >({
      mount(socket) {
        capturedSocket = socket;
        socket.assign({ step: "mounted", note: "initial" });
        socket.stream<Item>("items", [
          { id: 1, label: "Alpha" },
          { id: 2, label: "Beta" },
        ]);
      },
      handleEvent(event, socket) {
        if (event.type === "noop") {
          socket.assign({ note: "touched" });
        } else if (event.type === "prepend") {
          socket.assign({ step: "prepended" });
          socket.streamInsert("items", { id: 3, label: "Gamma" }, { at: 0, limit: -3 });
        } else if (event.type === "delete") {
          socket.assign({ step: "deleted" });
          socket.streamDeleteByDomId("items", "items-1");
        } else if (event.type === "reset") {
          socket.assign({ step: "reset" });
          socket.stream("items", [{ id: 10, label: "Fresh" }], { reset: true });
        }
      },
      render(ctx, meta) {
        return html`<main><span>${ctx.step}</span><span>${ctx.note}</span><ul id="items" phx-update="stream">${meta.streams.items.map(
          ([domId, item]: [string, Item]) => html`<li id="${domId}">${item.label}</li>`
        )}</ul></main>`;
      },
    });

    const serDe = new JsonSerDe();
    const session = await serDe.serialize({ _csrf_token: "csrf-token" });
    const ws = new MockWsAdaptor();
    const router: LiveViewRouter = { "/streams": inspectedLiveView };
    const config: WsHandlerConfig = {
      serDe,
      router,
      fileSysAdaptor: new TestNodeFileSystemAdatptor(),
      flashAdaptor: new SessionFlashAdaptor(),
      pubSub: new SingleProcessPubSub(),
    };
    const handler = new WsHandler(ws, config);

    // 1. phx_join
    await handler.handleMsg([
      "1",
      "1",
      "lv:phx-1",
      "phx_join",
      {
        url: "http://localhost:4000/streams",
        params: { _csrf_token: "csrf-token", _mounts: 0 },
        session,
        static: "",
      },
    ]);

    const joinReply = JSON.parse(ws.sent.pop()!);
    expect(joinReply[4].response.rendered["2"]).toEqual({
      k: {
        "0": { "0": "items-1", "1": "Alpha" },
        "1": { "0": "items-2", "1": "Beta" },
        kc: 2,
      },
      s: 0,
      stream: [
        "0",
        [
          ["items-2", -1, null, null],
          ["items-1", -1, null, null],
        ],
        [],
      ],
    });
    // Server memory pruned immediately after phx_join render
    expect(capturedSocket.getStream("items").inserts).toEqual([]);
    expect(capturedSocket.getStream("items").deletes).toEqual([]);
    expect(capturedSocket.getStream("items").reset).toBe(false);

    // 2. Unchanged stream render (only `note` changes) -> stream slot "2" omitted completely!
    await handler.handleMsg([
      "1",
      "2",
      "lv:phx-1",
      "event",
      { type: "click", event: "noop", value: {} },
    ]);
    const noopReply = JSON.parse(ws.sent.pop()!);
    expect(noopReply[4].response.diff).toEqual({ "1": "touched" });
    expect(noopReply[4].response.diff["2"]).toBeUndefined();

    // 3. Prepend with limit -> emits k + stream without resending statics s/p
    await handler.handleMsg([
      "1",
      "3",
      "lv:phx-1",
      "event",
      { type: "click", event: "prepend", value: {} },
    ]);
    const prependReply = JSON.parse(ws.sent.pop()!);
    expect(prependReply[4].response.diff).toEqual({
      "0": "prepended",
      "2": {
        k: {
          "0": { "0": "items-3", "1": "Gamma" },
          kc: 1,
        },
        stream: ["0", [["items-3", 0, -3, false]], []],
      },
    });
    expect(capturedSocket.getStream("items").inserts).toEqual([]);

    // 4. Delete by DOM ID -> emits k: { kc: 0 } + stream deletes
    await handler.handleMsg([
      "1",
      "4",
      "lv:phx-1",
      "event",
      { type: "click", event: "delete", value: {} },
    ]);
    const deleteReply = JSON.parse(ws.sent.pop()!);
    expect(deleteReply[4].response.diff).toEqual({
      "0": "deleted",
      "2": {
        k: { kc: 0 },
        stream: ["0", [], ["items-1"]],
      },
    });
    expect(capturedSocket.getStream("items").deletes).toEqual([]);

    // 5. Reset -> emits 4-tuple stream with true reset flag
    await handler.handleMsg([
      "1",
      "5",
      "lv:phx-1",
      "event",
      { type: "click", event: "reset", value: {} },
    ]);
    const resetReply = JSON.parse(ws.sent.pop()!);
    expect(resetReply[4].response.diff).toEqual({
      "0": "reset",
      "2": {
        k: {
          "0": { "0": "items-10", "1": "Fresh" },
          kc: 1,
        },
        stream: ["0", [["items-10", -1, null, false]], [], true],
      },
    });
    expect(capturedSocket.getStream("items").inserts).toEqual([]);
    expect(capturedSocket.getStream("items").reset).toBe(false);

    // Cleanup heartbeat interval
    await handler.handleMsg(["1", "6", "lv:phx-1", "phx_leave", {}]);
  });

  it("supports component-scoped streams with cid-prefixed stream refs", async () => {
    const streamComponent = createLiveComponent<{ title: string }, { type: "add" }>({
      mount(socket) {
        socket.stream<Item>("rows", [{ id: 1, label: "Row 1" }]);
      },
      handleEvent(event, socket) {
        if (event.type === "add") {
          socket.streamInsert("rows", { id: 2, label: "Row 2" });
        }
      },
      render(ctx, meta) {
        return html`<div id="comp-stream"><h2>${ctx.title}</h2><ul id="comp-rows" phx-update="stream">${meta.streams!.rows.map(
          ([domId, item]: [string, Item]) => html`<li id="${domId}">${item.label}</li>`
        )}</ul></div>`;
      },
    });

    const parentView = createLiveView({
      async render(_ctx, meta) {
        return html`<main>${await meta.live_component(streamComponent, { id: "c1", title: "Scoped" })}</main>`;
      },
    });

    const serDe = new JsonSerDe();
    const session = await serDe.serialize({ _csrf_token: "csrf-token" });
    const ws = new MockWsAdaptor();
    const handler = new WsHandler(ws, {
      serDe,
      router: { "/comp-streams": parentView },
      fileSysAdaptor: new TestNodeFileSystemAdatptor(),
      flashAdaptor: new SessionFlashAdaptor(),
      pubSub: new SingleProcessPubSub(),
    });

    await handler.handleMsg([
      "1",
      "1",
      "lv:phx-c1",
      "phx_join",
      {
        url: "http://localhost:4000/comp-streams",
        params: { _csrf_token: "csrf-token", _mounts: 0 },
        session,
        static: "",
      },
    ]);

    const joinReply = JSON.parse(ws.sent.pop()!);
    expect(joinReply[4].response.rendered.c["1"]["1"].stream).toEqual([
      "1-0",
      [["rows-1", -1, null, null]],
      [],
    ]);

    await handler.handleMsg([
      "1",
      "2",
      "lv:phx-c1",
      "event",
      { type: "click", event: "add", value: {}, cid: 1 },
    ]);
    const eventReply = JSON.parse(ws.sent.pop()!);
    expect(eventReply[4].response.diff.c["1"]["1"]).toEqual({
      k: {
        "0": { "0": "rows-2", "1": "Row 2" },
        kc: 1,
      },
      stream: ["1-0", [["rows-2", -1, null, false]], []],
    });

    await handler.handleMsg(["1", "3", "lv:phx-c1", "phx_leave", {}]);
  });
});
