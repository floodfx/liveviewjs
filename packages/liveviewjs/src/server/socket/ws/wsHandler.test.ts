import { SessionFlashAdaptor } from "../../adaptor";
import { JsonSerDe } from "../../adaptor/jsonSerDe";
import { TestNodeFileSystemAdatptor } from "../../adaptor/testFilesAdatptor";
import { createLiveComponent, createLiveView } from "../../live";
import { WsLiveViewSocket } from "../liveSocket";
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

  it("supports LiveComponent sibling static sharing, targeted cid events with comprehensions/pushEvent/title, parent prop updates, preload, sendUpdate, and cids_will_destroy", async () => {
    const joinId = "lv:phx-lc-full";
    const preloadBatches: Array<Array<Partial<{ label: string; note?: string; items?: string[] }>>> = [];

    const cardComponent = createLiveComponent<
      { label: string; note: string; items: string[]; count: number },
      { type: "add-item" } | { type: "update-sibling"; targetId: string; note: string },
      { type: "noop" }
    >({
      preload(assignsList) {
        preloadBatches.push(assignsList);
        return assignsList;
      },
      mount(socket) {
        socket.assign({
          count: 0,
          note: socket.context.note ?? "init",
          items: socket.context.items ?? ["one"],
        });
      },
      update(socket, assigns) {
        if (assigns?.note !== undefined) {
          socket.assign({ note: assigns.note });
        }
      },
      async handleEvent(event, socket) {
        if (event.type === "add-item") {
          socket.assign((ctx) => ({
            count: ctx.count + 1,
            items: [...ctx.items, `item-${ctx.count + 1}`],
          }));
          socket.pushEvent({ type: "card_added", count: socket.context.count });
        } else if (event.type === "update-sibling") {
          await socket.sendUpdate(cardComponent, { id: event.targetId, note: event.note });
        }
      },
      render(ctx, meta) {
        return html`<article class="card"><h3>${ctx.label}</h3><p>${ctx.note}</p><span>${ctx.count}</span><ul>${ctx.items.map((item) => html`<li>${item}</li>`)}</ul><button phx-click="add-item" phx-target="${meta.myself}">Add</button></article>`;
      },
    });

    const lv = createLiveView<
      { showThird: boolean; secondNote: string },
      { type: "add-third" } | { type: "send-update-first" } | { type: "update-second-prop" }
    >({
      mount(socket) {
        socket.assign({ showThird: false, secondNote: "b-init" });
      },
      async handleEvent(event, socket) {
        if (event.type === "add-third") {
          socket.assign({ showThird: true });
        } else if (event.type === "send-update-first") {
          await socket.sendUpdate(cardComponent, { id: "c1", note: "via-send-update" });
        } else if (event.type === "update-second-prop") {
          socket.assign({ secondNote: "b-from-parent" });
        }
      },
      async render(ctx, meta) {
        const initialCards = await meta.live_components!(cardComponent, [
          { id: "c1", label: "First" },
          { id: "c2", label: "Second", note: ctx.secondNote },
        ]);
        const thirdCard = ctx.showThird ? await meta.live_component(cardComponent, { id: "c3", label: "Third" }) : "";
        return html`<main><div>${initialCards}</div><section>${thirdCard}</section></main>`;
      },
    });

    wsh = new WsHandler(wsa, {
      router: { "/lc": lv },
      fileSysAdaptor: new TestNodeFileSystemAdatptor(),
      serDe: new JsonSerDe(),
      flashAdaptor: new SessionFlashAdaptor(),
      pubSub: new SingleProcessPubSub(),
    });

    // 1. Initial join: batch preload called once for [c1, c2]; c["1"] has full statics + r:1; c["2"] shares statics via s: 1
    await wsa.sendIncomingMsg(
      JSON.stringify([
        "10",
        "10",
        joinId,
        "phx_join",
        {
          url: "http://localhost:4001/lc",
          params: { _csrf_token: "csrf", _mounts: 0 },
          session: JSON.stringify({ _csrf_token: "csrf" }),
          static: null,
          flash: null,
        },
      ] as Phx.Msg)
    );
    expect(preloadBatches).toHaveLength(1);
    expect(preloadBatches[0]).toHaveLength(2);

    const joinRendered = JSON.parse(sentMessages[0])[4].response.rendered;
    expect(joinRendered.c["1"].r).toBe(1);
    expect(Array.isArray(joinRendered.c["1"].s)).toBe(true);
    expect(joinRendered.c["1"]["3"]).toEqual({
      k: { "0": { "0": "one" }, kc: 1 },
      s: ["<li>", "</li>"],
    });
    expect(joinRendered.c["2"].s).toBe(1);
    expect(joinRendered.c["2"].r).toBeUndefined();

    // 2. Targeted cid=1 event updates comprehension incrementally (k/kc) and attaches pushed event `e`
    await wsa.sendIncomingMsg(
      JSON.stringify(["10", "11", joinId, "event", { type: "click", event: "add-item", cid: 1, value: {} }])
    );
    const cid1Diff = JSON.parse(sentMessages[1])[4].response.diff;
    expect(cid1Diff.c["1"]).toEqual({
      "2": "1",
      "3": { k: { "1": { "0": "item-1" }, kc: 2 } },
    });
    expect(cid1Diff.c["2"]).toBeUndefined();
    expect(cid1Diff.e).toEqual([["card_added", { count: 1 }]]);

    // 3. Parent handleEvent updates prop passed to c2 -> only c2 is included in diff.c
    await wsa.sendIncomingMsg(
      JSON.stringify(["10", "12", joinId, "event", { type: "click", event: "update-second-prop", value: {} }])
    );
    const parentPropDiff = JSON.parse(sentMessages[2])[4].response.diff;
    expect(parentPropDiff.c).toEqual({
      "2": { "1": "b-from-parent" },
    });

    // 4. Parent socket.sendUpdate updates c1 cleanly
    await wsa.sendIncomingMsg(
      JSON.stringify(["10", "13", joinId, "event", { type: "click", event: "send-update-first", value: {} }])
    );
    const sendUpdateDiff = JSON.parse(sentMessages[3])[4].response.diff;
    expect(sendUpdateDiff.c).toEqual({
      "1": { "1": "via-send-update" },
    });

    // 5. Child component socket.sendUpdate updates sibling c2
    await wsa.sendIncomingMsg(
      JSON.stringify([
        "10",
        "14",
        joinId,
        "event",
        { type: "click", event: "update-sibling", cid: 1, value: { targetId: "c2", note: "from-c1" } },
      ])
    );
    const childSendUpdateDiff = JSON.parse(sentMessages[4])[4].response.diff;
    expect(childSendUpdateDiff.c).toEqual({
      "2": { "1": "from-c1" },
    });

    // 6. Dynamically mounting a 3rd sibling shares statics via negative CID `s: -1`
    await wsa.sendIncomingMsg(
      JSON.stringify(["10", "15", joinId, "event", { type: "click", event: "add-third", value: {} }])
    );
    const thirdDiff = JSON.parse(sentMessages[5])[4].response.diff;
    expect(thirdDiff["1"]).toBe(3);
    expect(thirdDiff.c["3"].s).toBe(-1);

    // 7. cids_will_destroy removes destroyed CIDs and replies { status: "ok", response: {} }
    await wsa.sendIncomingMsg(
      JSON.stringify(["10", "16", joinId, "cids_will_destroy", { cids: [3] }])
    );
    const willDestroyReply = JSON.parse(sentMessages[6]);
    expect(willDestroyReply).toEqual(["10", "16", joinId, "phx_reply", { status: "ok", response: {} }]);

    // 8. cids_destroyed replies { status: "ok", response: { cids: [3] } }
    await wsa.sendIncomingMsg(
      JSON.stringify(["10", "17", joinId, "cids_destroyed", { cids: [3] }])
    );
    const destroyedReply = JSON.parse(sentMessages[7]);
    expect(destroyedReply).toEqual(["10", "17", joinId, "phx_reply", { status: "ok", response: { cids: [3] } }]);
  });

  it("supports Phoenix 1.2.18 live_patch, pushPatch, pushNavigate with signed flash transfer, redirect(to), phx_leave reply, and lv:clear-flash", async () => {
    const joinId = "lv:phx-nav-1";
    const sourceLv = createLiveView<
      { tab: string },
      | { type: "server-patch" }
      | { type: "server-patch-info" }
      | { type: "nav-dest" }
      | { type: "nav-dest-info" }
      | { type: "http-redirect" }
      | { type: "http-redirect-info" },
      { type: "do-patch" } | { type: "do-nav" } | { type: "do-redirect" }
    >({
      mount(socket) {
        socket.assign({ tab: "overview" });
      },
      handleParams(url, socket) {
        const tab = url.searchParams.get("tab") ?? "overview";
        socket.assign({ tab });
        socket.pageTitle(`Nav: ${tab}`);
      },
      async handleEvent(event, socket) {
        if (event.type === "server-patch") {
          await socket.putFlash("info", "Saved");
          await socket.pushPatch("/nav", new URLSearchParams({ tab: "saved" }));
        } else if (event.type === "server-patch-info") {
          socket.sendInfo({ type: "do-patch" });
        } else if (event.type === "nav-dest") {
          await socket.putFlash("info", "Moved");
          await socket.pushNavigate("/dest");
        } else if (event.type === "nav-dest-info") {
          socket.sendInfo({ type: "do-nav" });
        } else if (event.type === "http-redirect") {
          if (socket instanceof WsLiveViewSocket) {
            await socket.redirect("/logout");
          }
        } else if (event.type === "http-redirect-info") {
          socket.sendInfo({ type: "do-redirect" });
        }
      },
      async handleInfo(info, socket) {
        if (info.type === "do-patch") {
          await socket.pushPatch("/nav", new URLSearchParams({ tab: "from-info" }), true);
        } else if (info.type === "do-nav") {
          await socket.putFlash("info", "InfoMoved");
          await socket.pushRedirect("/dest", undefined, true);
        } else if (info.type === "do-redirect") {
          if (socket instanceof WsLiveViewSocket) {
            await socket.redirect("/external");
          }
        }
      },
      render(ctx, meta) {
        return html`<main><p>${ctx.tab}</p><span>${meta.flash?.info ?? ""}</span></main>`;
      },
    });

    let destSocketFlash: Record<string, string> = {};
    const destLv = createLiveView<{ ok: string }>({
      mount(socket) {
        destSocketFlash = socket.flash;
        socket.assign({ ok: "dest" });
      },
      render(ctx, meta) {
        return html`<main><p>${ctx.ok}</p><span>${meta.flash?.info ?? ""}</span></main>`;
      },
    });

    wsh = new WsHandler(wsa, {
      router: { "/nav": sourceLv, "/dest": destLv },
      fileSysAdaptor: new TestNodeFileSystemAdatptor(),
      serDe: new JsonSerDe(),
      flashAdaptor: new SessionFlashAdaptor(),
      pubSub: new SingleProcessPubSub(),
    });

    // 1. Join source view
    await wsa.sendIncomingMsg(
      JSON.stringify([
        "1",
        "1",
        joinId,
        "phx_join",
        {
          url: "http://localhost:4001/nav",
          params: { _csrf_token: "csrf", _mounts: 0 },
          session: JSON.stringify({ _csrf_token: "csrf" }),
          static: null,
          flash: null,
        },
      ] as Phx.Msg)
    );
    expect(JSON.parse(sentMessages[0])[4].response.rendered.t).toBe("Nav: overview");

    // 2. Server pushPatch + putFlash from handleEvent -> pushes live_patch, then replies diff with flash & title
    await wsa.sendIncomingMsg(
      JSON.stringify(["1", "2", joinId, "event", { type: "click", event: "server-patch", value: {} }])
    );
    expect(JSON.parse(sentMessages[1])).toEqual([
      "1",
      null,
      joinId,
      "live_patch",
      { kind: "push", to: "/nav?tab=saved" },
    ]);
    expect(JSON.parse(sentMessages[2])[4].response.diff).toEqual({
      "0": "saved",
      "1": "Saved",
      t: "Nav: saved",
    });

    // 3. Client live_patch clears active flash, updates url, runs handleParams, and replies diff
    await wsa.sendIncomingMsg(
      JSON.stringify(["1", "3", joinId, "live_patch", { url: "http://localhost:4001/nav?tab=details" }])
    );
    expect(JSON.parse(sentMessages[3])[4].response.diff).toEqual({
      "0": "details",
      "1": "",
      t: "Nav: details",
    });

    // 4. Server pushPatch from handleInfo (replace: true) -> pushes live_patch + diff
    await wsa.sendIncomingMsg(
      JSON.stringify(["1", "4", joinId, "event", { type: "click", event: "server-patch-info", value: {} }])
    );
    await new Promise((r) => setTimeout(r, 10));
    expect(JSON.parse(sentMessages[4])[4]).toEqual({ status: "ok", response: {} });
    expect(JSON.parse(sentMessages[5])).toEqual([
      "1",
      null,
      joinId,
      "live_patch",
      { kind: "replace", to: "/nav?tab=from-info" },
    ]);
    expect(JSON.parse(sentMessages[6])).toEqual([
      "1",
      null,
      joinId,
      "diff",
      { "0": "from-info", t: "Nav: from-info" },
    ]);

    // 5. Server redirect(to) from handleEvent and handleInfo
    await wsa.sendIncomingMsg(
      JSON.stringify(["1", "5", joinId, "event", { type: "click", event: "http-redirect", value: {} }])
    );
    expect(JSON.parse(sentMessages[7])[4]).toEqual({
      status: "ok",
      response: { redirect: { to: "/logout" } },
    });

    await wsa.sendIncomingMsg(
      JSON.stringify(["1", "6", joinId, "event", { type: "click", event: "http-redirect-info", value: {} }])
    );
    await new Promise((r) => setTimeout(r, 10));
    expect(JSON.parse(sentMessages[9])).toEqual(["1", null, joinId, "redirect", { to: "/external" }]);

    // 6. Server pushNavigate from handleInfo
    await wsa.sendIncomingMsg(
      JSON.stringify(["1", "7", joinId, "event", { type: "click", event: "nav-dest-info", value: {} }])
    );
    await new Promise((r) => setTimeout(r, 10));
    expect(JSON.parse(sentMessages[11])).toEqual([
      "1",
      null,
      joinId,
      "live_redirect",
      { kind: "replace", to: "/dest", flash: JSON.stringify({ info: "InfoMoved" }) },
    ]);

    // 7. Server pushNavigate from handleEvent -> replies live_redirect with signed flash, then phx_leave + destination phx_join
    await wsa.sendIncomingMsg(
      JSON.stringify(["1", "8", joinId, "event", { type: "click", event: "nav-dest", value: {} }])
    );
    const navReply = JSON.parse(sentMessages[12]);
    expect(navReply[4]).toEqual({
      status: "ok",
      response: {
        live_redirect: {
          kind: "push",
          to: "/dest",
          flash: JSON.stringify({ info: "Moved" }),
        },
      },
    });
    const signedFlash = navReply[4].response.live_redirect.flash;

    // Client sends phx_leave -> server replies ok {}
    await wsa.sendIncomingMsg(JSON.stringify(["1", "9", joinId, "phx_leave", {}]));
    expect(JSON.parse(sentMessages[13])).toEqual([
      "1",
      "9",
      joinId,
      "phx_reply",
      { status: "ok", response: {} },
    ]);

    // Client joins destination on same WebSocket with redirect + signed flash
    await wsa.sendIncomingMsg(
      JSON.stringify([
        "2",
        "10",
        joinId,
        "phx_join",
        {
          redirect: "http://localhost:4001/dest",
          params: { _csrf_token: "csrf", _mounts: 0 },
          session: JSON.stringify({ _csrf_token: "csrf" }),
          static: null,
          flash: signedFlash,
        },
      ] as Phx.Msg)
    );
    const destJoinReply = JSON.parse(sentMessages[14]);
    expect(destJoinReply[4].response.container).toEqual(["div", {}]);
    expect(destJoinReply[4].response.rendered["0"]).toBe("dest");
    expect(destJoinReply[4].response.rendered["1"]).toBe("Moved");
    expect(destSocketFlash).toEqual({ info: "Moved" });

    // lv:clear-flash clears active flash
    await wsa.sendIncomingMsg(
      JSON.stringify(["2", "11", joinId, "event", { type: "click", event: "lv:clear-flash", value: { key: "info" } }])
    );
    expect(JSON.parse(sentMessages[15])[4].response.diff).toEqual({ "1": "" });
  });
});
