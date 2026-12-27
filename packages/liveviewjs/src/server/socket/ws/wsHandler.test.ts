import { SessionFlashAdaptor } from "../../adaptor";
import { JsonSerDe } from "../../adaptor/jsonSerDe";
import { TestNodeFileSystemAdatptor } from "../../adaptor/testFilesAdatptor";
import { createLiveView } from "../../live";
import { Phx } from "../../protocol/phx";
import { SingleProcessPubSub } from "../../pubsub";
import { html } from "../../templates";
import { Test } from "../../test/liveviews";
import { TestWsAdaptor } from "../../test/wsAdaptor";
import { WebHmacSerDe } from "../../../web";
import { WsHandler } from "./wsHandler";

describe("test NodeWsHandler", () => {
  let wsh: WsHandler;
  let wsa: TestWsAdaptor;
  let send: (msg: string) => void;
  let sentMessages: string[];

  beforeEach(() => {
    sentMessages = [];
    send = (msg) => sentMessages.push(msg);
    wsa = new TestWsAdaptor(send);
    wsh = new WsHandler(wsa, {
      router: { "/counter": Test.counterLiveView },
      fileSysAdaptor: new TestNodeFileSystemAdatptor(),
      serDe: new JsonSerDe(),
      flashAdaptor: new SessionFlashAdaptor(),
      pubSub: new SingleProcessPubSub(),
    });
  });

  it("handles a join", async () => {
    await wsa.sendIncomingMsg(
      JSON.stringify([
        "402",
        "402",
        "lv:phx-5fzo3jZQ_CTAWVnfIsGP3",
        "phx_join",
        {
          url: "http://localhost:4001/counter",
          params: { _csrf_token: "k8iJ9AjzFhU5rbzMgnjTh", _mounts: 4 },
          session: JSON.stringify({ _csrf_token: "k8iJ9AjzFhU5rbzMgnjTh" }),
          static: null,
          flash: null,
        },
      ] as Phx.Msg)
    );
    expect(sentMessages).toHaveLength(1);
    expect(JSON.parse(sentMessages[0])[4].response.rendered).toMatchObject({
      p: { 0: expect.any(Array) },
      r: 1,
      s: 0,
    });
  });

  it("advertises the configured LiveView version on join", async () => {
    wsh = new WsHandler(wsa, {
      router: { "/counter": Test.counterLiveView },
      fileSysAdaptor: new TestNodeFileSystemAdatptor(),
      serDe: new JsonSerDe(),
      flashAdaptor: new SessionFlashAdaptor(),
      pubSub: new SingleProcessPubSub(),
      liveViewVersion: "1.2.9",
    });

    await wsa.sendIncomingMsg(
      JSON.stringify([
        "402",
        "402",
        "lv:phx-5fzo3jZQ_CTAWVnfIsGP3",
        "phx_join",
        {
          url: "http://localhost:4001/counter",
          params: { _csrf_token: "k8iJ9AjzFhU5rbzMgnjTh", _mounts: 4 },
          session: JSON.stringify({ _csrf_token: "k8iJ9AjzFhU5rbzMgnjTh" }),
          static: null,
          flash: null,
        },
      ] as Phx.Msg)
    );

    const response = JSON.parse(sentMessages[0])[4].response;
    expect(response.liveview_version).toBe("1.2.9");
    expect(response.rendered).toMatchObject({
      p: { 0: expect.any(Array) },
      r: 1,
      s: 0,
    });
  });

  it("handles a join then heartbeat", async () => {
    await wsa.sendIncomingMsg(
      JSON.stringify([
        "402",
        "402",
        "lv:phx-5fzo3jZQ_CTAWVnfIsGP3",
        "phx_join",
        {
          url: "http://localhost:4001/counter",
          params: { _csrf_token: "k8iJ9AjzFhU5rbzMgnjTh", _mounts: 4 },
          session: JSON.stringify({ _csrf_token: "k8iJ9AjzFhU5rbzMgnjTh" }),
          static: null,
          flash: null,
        },
      ] as Phx.Msg)
    );

    await wsa.sendIncomingMsg(JSON.stringify([null, "1", "phoenix", "heartbeat", {}]));
    expect(sentMessages).toHaveLength(2);
  });

  it("handles a join then click", async () => {
    const joinId = "lv:phx-5fzo3jZQ_CTAWVnfIsGP3";
    await wsa.sendIncomingMsg(
      JSON.stringify([
        "402",
        "402",
        joinId,
        "phx_join",
        {
          url: "http://localhost:4001/counter",
          params: { _csrf_token: "k8iJ9AjzFhU5rbzMgnjTh", _mounts: 4 },
          session: JSON.stringify({ _csrf_token: "k8iJ9AjzFhU5rbzMgnjTh" }),
          static: null,
          flash: null,
        },
      ] as Phx.Msg)
    );

    await wsa.sendIncomingMsg(
      JSON.stringify(["4", "6", joinId, "event", { type: "click", event: "increment", value: { value: "" } }])
    );
    expect(sentMessages).toHaveLength(2);
  });

  it("verifies signed data-phx-static token and rejects tampered tokens", async () => {
    const serDe = new WebHmacSerDe("test-signing-secret");
    const sessionToken = await serDe.serialize({ _csrf_token: "csrf-1" });
    const validStatic = await serDe.serialize({ v: "1.2.18", id: "phx-abc" });
    const errorSpy = jest.spyOn(console, "error").mockImplementation(() => {});

    try {
      wsh = new WsHandler(wsa, {
        router: { "/counter": Test.counterLiveView },
        fileSysAdaptor: new TestNodeFileSystemAdatptor(),
        serDe,
        flashAdaptor: new SessionFlashAdaptor(),
        pubSub: new SingleProcessPubSub(),
      });

      // Tampered static token is rejected
      await wsa.sendIncomingMsg(
        JSON.stringify([
          "10",
          "10",
          "lv:phx-abc",
          "phx_join",
          {
            url: "http://localhost:4001/counter",
            params: { _csrf_token: "csrf-1", _mounts: 0 },
            session: sessionToken,
            static: `${validStatic}tampered`,
            flash: null,
          },
        ] as Phx.Msg)
      );
      expect(sentMessages).toHaveLength(0);
      expect(errorSpy).toHaveBeenCalled();

      // Valid signed static token succeeds
      await wsa.sendIncomingMsg(
        JSON.stringify([
          "11",
          "11",
          "lv:phx-abc",
          "phx_join",
          {
            url: "http://localhost:4001/counter",
            params: { _csrf_token: "csrf-1", _mounts: 0 },
            session: sessionToken,
            static: validStatic,
            flash: null,
          },
        ] as Phx.Msg)
      );
      expect(sentMessages).toHaveLength(1);
      expect(JSON.parse(sentMessages[0])[4].status).toBe("ok");
    } finally {
      errorSpy.mockRestore();
    }
  });

  it("passes query+path params to mount, sends joinRef on handleInfo diffs, suppresses empty diffs, and calls terminate", async () => {
    const joinId = "lv:phx-lifecycle";
    let mountTab: unknown;
    let mountRouteId: unknown;
    let terminatedWith: { id: string; score: number } | undefined;

    const lv = createLiveView<
      { tab: string; score: number; status: string },
      { type: "step"; delta?: string } | { type: "noop_info" },
      { type: "sync"; score: number } | { type: "noop" }
    >({
      mount(socket, _session, params) {
        mountTab = params.tab;
        mountRouteId = params.itemId;
        socket.assign({
          tab: String(params.tab ?? "default"),
          score: 0,
          status: "idle",
        });
      },
      handleEvent(event, socket) {
        if (event.type === "step") {
          const next = socket.context.score + Number(event.delta ?? 1);
          socket.assign({ score: next });
          socket.sendInfo({ type: "sync", score: next });
        } else if (event.type === "noop_info") {
          socket.sendInfo({ type: "noop" });
        }
      },
      handleInfo(info, socket) {
        if (info.type === "sync") {
          socket.assign({ status: `synced:${info.score}` });
        }
      },
      terminate(id, ctx) {
        terminatedWith = { id, score: ctx.score };
      },
      render(ctx) {
        return html`<main><p>${ctx.tab}</p><output>${ctx.score}</output><span>${ctx.status}</span></main>`;
      },
    });

    wsh = new WsHandler(wsa, {
      router: { "/items/:itemId": lv },
      fileSysAdaptor: new TestNodeFileSystemAdatptor(),
      serDe: new JsonSerDe(),
      flashAdaptor: new SessionFlashAdaptor(),
      pubSub: new SingleProcessPubSub(),
    });

    await wsa.sendIncomingMsg(
      JSON.stringify([
        "77",
        "77",
        joinId,
        "phx_join",
        {
          url: "http://localhost:4001/items/99?tab=metrics",
          params: { _csrf_token: "csrf-token", _mounts: 0 },
          session: JSON.stringify({ _csrf_token: "csrf-token" }),
          static: null,
          flash: null,
        },
      ] as Phx.Msg)
    );
    expect(mountTab).toBe("metrics");
    expect(mountRouteId).toBe("99");
    expect(sentMessages).toHaveLength(1);

    await wsa.sendIncomingMsg(
      JSON.stringify(["77", "78", joinId, "event", { type: "click", event: "step", value: { delta: "2" } }])
    );
    // Flush queued microtask for sendInfo
    await new Promise((r) => setTimeout(r, 10));

    expect(sentMessages).toHaveLength(3);
    const eventReply = JSON.parse(sentMessages[1]);
    expect(eventReply[3]).toBe("phx_reply");
    expect(eventReply[4].response.diff).toEqual({ "1": "2" });

    const infoPush = JSON.parse(sentMessages[2]);
    expect(infoPush[0]).toBe("77"); // joinRef matches phx_join!
    expect(infoPush[1]).toBeNull();
    expect(infoPush[2]).toBe(joinId);
    expect(infoPush[3]).toBe("diff");
    expect(infoPush[4]).toEqual({ "2": "synced:2" });

    // No-op handleInfo should NOT emit an empty diff frame
    await wsa.sendIncomingMsg(
      JSON.stringify(["77", "79", joinId, "event", { type: "click", event: "noop_info", value: {} }])
    );
    await new Promise((r) => setTimeout(r, 10));
    expect(sentMessages).toHaveLength(4); // only phx_reply for noop_info, no empty diff!

    // Closing websocket triggers terminate(id, context)
    await wsa.sendIncomingMsg(JSON.stringify(["77", "80", joinId, "phx_leave", {}]));
    expect(terminatedWith).toEqual({ id: joinId, score: 2 });
  });

  it("handles empty-to-non-empty comprehensions and conditional branch statics diffs", async () => {
    const joinId = "lv:phx-comp";
    const lv = createLiveView<
      { items: string[]; showDetails: boolean },
      { type: "add" } | { type: "toggle" }
    >({
      mount(socket) {
        socket.assign({ items: [], showDetails: false });
      },
      handleEvent(event, socket) {
        if (event.type === "add") {
          socket.assign({ items: [...socket.context.items, `item-${socket.context.items.length + 1}`] });
        } else if (event.type === "toggle") {
          socket.assign({ showDetails: !socket.context.showDetails });
        }
      },
      render(ctx) {
        return html`<main><ul>${ctx.items.map((item) => html`<li>${item}</li>`)}</ul>${ctx.showDetails ? html`<section id="details"><p>${ctx.items.length}</p></section>` : ""}</main>`;
      },
    });

    wsh = new WsHandler(wsa, {
      router: { "/comp": lv },
      fileSysAdaptor: new TestNodeFileSystemAdatptor(),
      serDe: new JsonSerDe(),
      flashAdaptor: new SessionFlashAdaptor(),
      pubSub: new SingleProcessPubSub(),
    });

    await wsa.sendIncomingMsg(
      JSON.stringify([
        "1",
        "1",
        joinId,
        "phx_join",
        {
          url: "http://localhost:4001/comp",
          params: { _csrf_token: "csrf", _mounts: 0 },
          session: JSON.stringify({ _csrf_token: "csrf" }),
          static: null,
          flash: null,
        },
      ] as Phx.Msg)
    );
    expect(JSON.parse(sentMessages[0])[4].response.rendered).toEqual({
      "0": "",
      "1": "",
      p: { "0": ["<main><ul>", "</ul>", "</main>"] },
      r: 1,
      s: 0,
    });

    // Empty -> 1 item
    await wsa.sendIncomingMsg(
      JSON.stringify(["1", "2", joinId, "event", { type: "click", event: "add", value: {} }])
    );
    expect(JSON.parse(sentMessages[1])[4].response.diff).toEqual({
      "0": { k: { "0": { "0": "item-1" }, kc: 1 }, s: 0 },
      p: { "0": ["<li>", "</li>"] },
    });

    // 1 item -> 2 items (incremental keyed diff!)
    await wsa.sendIncomingMsg(
      JSON.stringify(["1", "3", joinId, "event", { type: "click", event: "add", value: {} }])
    );
    expect(JSON.parse(sentMessages[2])[4].response.diff).toEqual({
      "0": { k: { "1": { "0": "item-2" }, kc: 2 } },
    });

    // Toggle conditional branch with dynamic content -> emits p pool for branch
    await wsa.sendIncomingMsg(
      JSON.stringify(["1", "4", joinId, "event", { type: "click", event: "toggle", value: {} }])
    );
    expect(JSON.parse(sentMessages[3])[4].response.diff).toEqual({
      "1": { "0": "2", s: 0 },
      p: { "0": ['<section id="details"><p>', "</p></section>"] },
    });
  });

  it("handles comprehension grow (2->3), shrink+mutate (3->1), empty (1->0), and refill (0->2)", async () => {
    const joinId = "lv:phx-comp-lifecycle";
    const lv = createLiveView<
      { items: string[] },
      { type: "grow" } | { type: "shrink" } | { type: "clear" } | { type: "refill" }
    >({
      mount(socket) {
        socket.assign({ items: ["alpha", "beta"] });
      },
      handleEvent(event, socket) {
        if (event.type === "grow") {
          socket.assign((ctx) => ({ items: [...ctx.items, "gamma"] }));
        } else if (event.type === "shrink") {
          socket.assign({ items: ["delta"] });
        } else if (event.type === "clear") {
          socket.assign({ items: [] });
        } else if (event.type === "refill") {
          socket.assign({ items: ["epsilon", "zeta"] });
        }
      },
      render(ctx) {
        return html`<ul>${ctx.items.map((item) => html`<li>${item}</li>`)}</ul>`;
      },
    });

    wsh = new WsHandler(wsa, {
      router: { "/comp-lc": lv },
      fileSysAdaptor: new TestNodeFileSystemAdatptor(),
      serDe: new JsonSerDe(),
      flashAdaptor: new SessionFlashAdaptor(),
      pubSub: new SingleProcessPubSub(),
    });

    await wsa.sendIncomingMsg(
      JSON.stringify([
        "1",
        "1",
        joinId,
        "phx_join",
        {
          url: "http://localhost:4001/comp-lc",
          params: { _csrf_token: "csrf", _mounts: 0 },
          session: JSON.stringify({ _csrf_token: "csrf" }),
          static: null,
          flash: null,
        },
      ] as Phx.Msg)
    );
    expect(JSON.parse(sentMessages[0])[4].response.rendered).toEqual({
      "0": { k: { "0": { "0": "alpha" }, "1": { "0": "beta" }, kc: 2 }, s: 0 },
      p: { "0": ["<li>", "</li>"], "1": ["<ul>", "</ul>"] },
      r: 1,
      s: 1,
    });

    // 2 -> 3
    await wsa.sendIncomingMsg(JSON.stringify(["1", "2", joinId, "event", { type: "click", event: "grow", value: {} }]));
    expect(JSON.parse(sentMessages[1])[4].response.diff).toEqual({
      "0": { k: { "2": { "0": "gamma" }, kc: 3 } },
    });

    // 3 -> 1 with mutation
    await wsa.sendIncomingMsg(JSON.stringify(["1", "3", joinId, "event", { type: "click", event: "shrink", value: {} }]));
    expect(JSON.parse(sentMessages[2])[4].response.diff).toEqual({
      "0": { k: { "0": { "0": "delta" }, kc: 1 } },
    });

    // 1 -> 0 (empty)
    await wsa.sendIncomingMsg(JSON.stringify(["1", "4", joinId, "event", { type: "click", event: "clear", value: {} }]));
    expect(JSON.parse(sentMessages[3])[4].response.diff).toEqual({
      "0": { k: { kc: 0 } },
    });

    // 0 -> 2 (refill without resending s or p)
    await wsa.sendIncomingMsg(JSON.stringify(["1", "5", joinId, "event", { type: "click", event: "refill", value: {} }]));
    expect(JSON.parse(sentMessages[4])[4].response.diff).toEqual({
      "0": { k: { "0": { "0": "epsilon" }, "1": { "0": "zeta" }, kc: 2 } },
    });
  });
});
