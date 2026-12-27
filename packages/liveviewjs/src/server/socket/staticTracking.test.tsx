/** @jsxImportSource liveviewjs */
import { WebHmacSerDe } from "../../web";
import { MemoryFileSystemAdaptor, SessionFlashAdaptor } from "../adaptor";
import { createLiveView } from "../live";
import { SingleProcessPubSub } from "../pubsub";
import { TestWsAdaptor } from "../test/wsAdaptor";
import {
  computeStaticChanged,
  getConnectParams,
  HttpLiveViewSocket,
  staticChanged,
} from "./liveSocket";
import { WsHandler } from "./ws/wsHandler";

describe("Tracked static assets (staticChanged & connectParams)", () => {
  it("computeStaticChanged implements Phoenix 1.2.18 static_changed?/2 semantics", () => {
    const manifest = {
      "assets/app.js": "assets/app-abc123.js",
      "assets/app.css": "assets/app-def456.css",
    };

    // Missing/empty statics or missing manifest -> false
    expect(computeStaticChanged(undefined, manifest)).toBe(false);
    expect(computeStaticChanged([], manifest)).toBe(false);
    expect(computeStaticChanged(["http://localhost:4000/assets/app.js"], undefined)).toBe(false);

    // Matches non-digested key AND digested value, stripping ?query strings
    expect(
      computeStaticChanged(
        [
          "http://localhost:4000/assets/app.js?vsn=d",
          "http://localhost:4000/assets/app-def456.css?vsn=d",
        ],
        manifest
      )
    ).toBe(false);

    // Stale asset digest -> true
    expect(
      computeStaticChanged(
        [
          "http://localhost:4000/assets/app.js",
          "http://localhost:4000/assets/app-old999.css?vsn=d",
        ],
        manifest
      )
    ).toBe(true);

    // Malformed non-string entry -> true
    expect(computeStaticChanged([123], manifest)).toBe(true);
  });

  it("exposes staticChanged=false and connectParams=null on HttpLiveViewSocket", () => {
    const httpSocket = new HttpLiveViewSocket("http-1", new URL("http://localhost:4000/test"));
    expect(httpSocket.staticChanged).toBe(false);
    expect(httpSocket.connectParams).toBeNull();
    expect(staticChanged(httpSocket)).toBe(false);
    expect(getConnectParams(httpSocket)).toBeNull();
  });

  it("computes staticChanged and exposes connectParams on WsHandler phx_join with object or dynamic thunk manifest", async () => {
    const serDe = new WebHmacSerDe("static-track-secret-0123456789abcdef");
    const csrfToken = "csrf-static-test";

    let currentManifest: Record<string, string> = {
      "assets/app.js": "assets/app.js",
      "assets/theme.css": "assets/theme-v1.css",
    };

    const observations: Array<{ changed: boolean; mounts: unknown; tracked: unknown }> = [];

    const lv = createLiveView<{ changed: boolean }>({
      mount(socket) {
        const params = getConnectParams(socket);
        observations.push({
          changed: staticChanged(socket),
          mounts: params?._mounts,
          tracked: params?._track_static,
        });
        socket.assign({ changed: socket.staticChanged });
      },
      render(ctx) {
        return <div data-changed={String(ctx.changed)}>{ctx.changed ? "stale" : "fresh"}</div>;
      },
    });

    async function joinOnce(trackedStatics: string[], mounts: number) {
      const send = jest.fn();
      const ws = new TestWsAdaptor(send);
      const handler = new WsHandler(ws, {
        router: { "/assets-test": lv },
        fileSysAdaptor: new MemoryFileSystemAdaptor(),
        serDe,
        flashAdaptor: new SessionFlashAdaptor(),
        pubSub: new SingleProcessPubSub({ isolated: true }),
        staticManifest: () => currentManifest,
      });
      const sessionToken = await serDe.serialize({ _csrf_token: csrfToken });
      await handler.handleMsg([
        "1",
        "1",
        "lv:phx-static-1",
        "phx_join",
        {
          url: "http://localhost:4000/assets-test",
          params: {
            _csrf_token: csrfToken,
            _mounts: mounts,
            _track_static: trackedStatics,
          },
          session: sessionToken,
          static: "",
        },
      ]);
      await handler.handleMsg(["1", "2", "lv:phx-static-1", "phx_leave", {}]);
    }

    // 1. Initial join matches v1
    await joinOnce(
      ["http://localhost:4000/assets/app.js", "http://localhost:4000/assets/theme-v1.css?vsn=d"],
      0
    );
    expect(observations[0]).toEqual({
      changed: false,
      mounts: 0,
      tracked: [
        "http://localhost:4000/assets/app.js",
        "http://localhost:4000/assets/theme-v1.css?vsn=d",
      ],
    });

    // 2. Server deploys v2 manifest; client reconnects still holding v1 -> staticChanged === true
    currentManifest = {
      "assets/app.js": "assets/app.js",
      "assets/theme.css": "assets/theme-v2.css",
    };
    await joinOnce(
      ["http://localhost:4000/assets/app.js", "http://localhost:4000/assets/theme-v1.css?vsn=d"],
      1
    );
    expect(observations[1].changed).toBe(true);
    expect(observations[1].mounts).toBe(1);

    // 3. Client reloads with v2 -> staticChanged === false
    await joinOnce(
      ["http://localhost:4000/assets/app.js", "http://localhost:4000/assets/theme-v2.css"],
      2
    );
    expect(observations[2].changed).toBe(false);
    expect(observations[2].mounts).toBe(2);
  });
});
