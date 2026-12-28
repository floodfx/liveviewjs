import { BaseLiveComponent, LiveViewTemplate } from ".";
import { html } from "..";
import { MemoryFileSystemAdaptor, SessionFlashAdaptor } from "../adaptor";
import { JsonSerDe } from "../adaptor/jsonSerDe";
import { Phx } from "../protocol/phx";
import { SingleProcessPubSub } from "../pubsub";
import { WsHandler } from "../socket/ws/wsHandler";
import { TestWsAdaptor } from "../test/wsAdaptor";
import { LiveComponentMeta } from "./liveComponent";
import { createLiveView } from "./liveView";
import { LiveViewRouter } from "./router";

describe("test LiveViewMeta", () => {
  it("renders nested live_component via LiveViewMeta on join", async () => {
    const msgs: string[] = [];
    const { handler } = newHandler((message) => {
      msgs.push(message);
    });
    await handler.handleMsg([
      "1",
      "1",
      "lv:test",
      "phx_join",
      {
        params: { _csrf_token: "csrf", _mounts: -1 },
        session: JSON.stringify({ _csrf_token: "csrf" }),
        static: "",
        url: "http://localhost:9999/foo",
      },
    ] as Phx.Msg);

    const reply = JSON.parse(msgs[0]);
    expect(reply[0]).toBe("1");
    expect(reply[1]).toBe("1");
    expect(reply[2]).toBe("lv:test");
    expect(reply[3]).toBe("phx_reply");
    expect(reply[4].status).toBe("ok");
    expect(reply[4].response.rendered).toEqual({
      "0": 1,
      p: {
        "0": [" <div>", "</div> "],
      },
      r: 1,
      s: 0,
      c: {
        "1": {
          "0": "called:0",
          r: 1,
          s: ["<div>", "</div>"],
        },
      },
    });
    await handler.handleMsg(["1", "2", "lv:test", "phx_leave", {}] as Phx.Msg);
  });

  it("handles event and chained sendInfo / handleInfo lifecycle", async () => {
    const msgs: string[] = [];
    const { handler } = newHandler((message) => {
      msgs.push(message);
    });

    await handler.handleMsg([
      "1",
      "1",
      "lv:test",
      "phx_join",
      {
        params: { _csrf_token: "csrf", _mounts: -1 },
        session: JSON.stringify({ _csrf_token: "csrf" }),
        static: "",
        url: "http://localhost:9999/foo",
      },
    ] as Phx.Msg);

    await handler.handleMsg([
      "1",
      "2",
      "lv:test",
      "event",
      { type: "click", event: "Event", value: {} },
    ] as Phx.Msg);

    // Wait for queued sendInfo messages to settle
    await new Promise((resolve) => setTimeout(resolve, 10));

    // Initial join reply + event diff reply + info diffs
    expect(msgs.length).toBeGreaterThanOrEqual(2);
    const eventReply = JSON.parse(msgs[1]);
    expect(eventReply[3]).toBe("phx_reply");
    expect(eventReply[4].response.diff.c["1"]["0"]).toBe("called:1");

    await handler.handleMsg(["1", "3", "lv:test", "phx_leave", {}] as Phx.Msg);
  });
});

interface TestLCContext {
  foo: string;
}

class TestLiveComponent extends BaseLiveComponent<TestLCContext> {
  render(ctx: TestLCContext, _meta: LiveComponentMeta): LiveViewTemplate {
    return html`<div>${ctx.foo}</div>`;
  }
}

const TestFuncLiveView = createLiveView<
  { eventCount: number; tick2Seen: boolean; id?: string },
  { type: "Event" } | { type: "Event2" },
  { type: "Tick"; tickCount: number } | { type: "Tick2" }
>({
  mount: (socket) => {
    socket.assign({ eventCount: 0, tick2Seen: false });
  },
  handleInfo: (info, socket) => {
    if (info.type === "Tick") {
      socket.sendInfo({ type: "Tick2" });
    } else if (info.type === "Tick2") {
      socket.assign({ tick2Seen: true });
    }
  },
  handleEvent: (_event, socket) => {
    const eventCount = socket.context.eventCount + 1;
    socket.assign({ eventCount });
    socket.sendInfo({ type: "Tick", tickCount: eventCount });
  },
  render: async (ctx, meta) => {
    const { eventCount } = ctx;
    const { live_component } = meta;
    return html` <div>${await live_component(new TestLiveComponent(), { id: 1, foo: `called:${eventCount}` })}</div> `;
  },
});

const router: LiveViewRouter = {
  "/foo": TestFuncLiveView,
};

function newHandler(callback: (message: string) => void): { handler: WsHandler; ws: TestWsAdaptor } {
  const ws = new TestWsAdaptor(callback);
  const handler = new WsHandler(ws, {
    router,
    serDe: new JsonSerDe(),
    pubSub: new SingleProcessPubSub(),
    flashAdaptor: new SessionFlashAdaptor(),
    fileSysAdaptor: new MemoryFileSystemAdaptor(),
  });
  return { handler, ws };
}
