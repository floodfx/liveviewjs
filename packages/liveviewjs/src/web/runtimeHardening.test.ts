import type { IncomingMessage } from "node:http";
import type { AddressInfo } from "node:net";
import WebSocket from "ws";
import { BunWebSocketAdaptor, serveBun } from "../bun";
import { serveNode } from "../node/serveNode";
import { NodeExpressLiveViewServer } from "../node/server";
import { createLiveView, html, safe, WsAdaptor, WsMsgListener } from "../server";
import {
  createWorkerdDurableObjectClass,
  createWorkerdHandler,
  routeWorkerdToDurableObject,
  WorkerdWebSocket,
  WorkerdWebSocketAdaptor,
} from "../workerd";
import {
  createLiveViewHandler,
  isOriginAllowed,
  MemorySessionStore,
  signValue,
  WebHmacSerDe,
} from "./index";

const pageTemplate = (_title: { title: string }, csrfToken: string, content: unknown) =>
  html`<html><head><meta name="csrf-token" content="${csrfToken}" /></head><body>${safe(content)}</body></html>`;

const sampleView = createLiveView({
  render() {
    return html`<p>hardened</p>`;
  },
});

describe("Wave 5 runtime hardening", () => {
  describe("isOriginAllowed", () => {
    const httpUrl = new URL("http://app.example.com:4000/live/websocket");
    const httpsUrl = new URL("https://app.example.com/live/websocket");

    it("enforces same-origin host and compatible protocol by default", () => {
      expect(isOriginAllowed("http://app.example.com:4000", httpUrl)).toBe(true);
      expect(isOriginAllowed("https://app.example.com", httpsUrl)).toBe(true);
      expect(isOriginAllowed("https://evil.example.com", httpsUrl)).toBe(false);
      expect(isOriginAllowed("http://app.example.com", httpsUrl)).toBe(false);
      expect(isOriginAllowed("http://app.example.com:5000", httpUrl)).toBe(false);
      expect(isOriginAllowed("not-a-valid-url", httpsUrl)).toBe(false);
    });

    it("allows missing Origin unless requireOrigin is true", () => {
      expect(isOriginAllowed(null, httpsUrl)).toBe(true);
      expect(isOriginAllowed(null, httpsUrl, true, true)).toBe(false);
      expect(isOriginAllowed("", httpsUrl, true, true)).toBe(false);
    });

    it("supports false policy, exact/wildcard allowlists, and custom predicates", () => {
      expect(isOriginAllowed("https://any.example.org", httpsUrl, false)).toBe(true);
      expect(isOriginAllowed(null, httpsUrl, false, true)).toBe(true);

      const allowlist = ["https://app.example.com", "https://*.tenant.example.com"];
      expect(isOriginAllowed("https://app.example.com", httpsUrl, allowlist)).toBe(true);
      expect(isOriginAllowed("https://acme.tenant.example.com", httpsUrl, allowlist)).toBe(true);
      expect(isOriginAllowed("https://tenant.example.com", httpsUrl, allowlist)).toBe(false);
      expect(isOriginAllowed("https://evil-tenant.example.com", httpsUrl, allowlist)).toBe(false);
      expect(isOriginAllowed("http://acme.tenant.example.com", httpsUrl, allowlist)).toBe(false);

      expect(
        isOriginAllowed("https://partner.io", httpsUrl, (origin) => origin === "https://partner.io")
      ).toBe(true);
      expect(
        isOriginAllowed("https://blocked.io", httpsUrl, (origin) => origin === "https://partner.io")
      ).toBe(false);
    });
  });

  describe("cookie hardening and token guards", () => {
    it("auto-detects Secure cookies from HTTPS and x-forwarded-proto and respects custom cookieOptions", async () => {
      const handler = createLiveViewHandler({
        router: { "/home": sampleView },
        htmlPageTemplate: pageTemplate,
        signingSecret: "cookie-hardening-secret",
      });

      const httpRes = await handler.fetch(new Request("http://localhost:4000/home"));
      const httpCookie = httpRes.headers.get("set-cookie") ?? "";
      expect(httpCookie).toContain("HttpOnly");
      expect(httpCookie).toContain("SameSite=Lax");
      expect(httpCookie).not.toContain("Secure");

      const httpsRes = await handler.fetch(new Request("https://app.example.com/home"));
      expect(httpsRes.headers.get("set-cookie")).toContain("Secure");

      const proxiedRes = await handler.fetch(
        new Request("http://app.example.com/home", {
          headers: { "x-forwarded-proto": "https, http" },
        })
      );
      expect(proxiedRes.headers.get("set-cookie")).toContain("Secure");

      const customHandler = createLiveViewHandler({
        router: { "/home": sampleView },
        htmlPageTemplate: pageTemplate,
        signingSecret: "cookie-hardening-secret",
        cookieOptions: {
          secure: true,
          sameSite: "strict",
          maxAge: 3600,
          path: "/app",
          domain: "app.example.com",
        },
      });
      const customRes = await customHandler.fetch(new Request("http://localhost:4000/home"));
      const customCookie = customRes.headers.get("set-cookie") ?? "";
      expect(customCookie).toContain("Secure");
      expect(customCookie).toContain("SameSite=Strict");
      expect(customCookie).toContain("Max-Age=3600");
      expect(customCookie).toContain("Path=/app");
      expect(customCookie).toContain("Domain=app.example.com");
    });

    it("rejects tampered and oversized session cookies by issuing a fresh session", async () => {
      const store = new MemorySessionStore();
      const handler = createLiveViewHandler({
        router: { "/home": sampleView },
        htmlPageTemplate: pageTemplate,
        signingSecret: "secret-a",
        sessionStore: store,
      });

      const wrongSig = await signValue("forged-sid", "secret-b");
      const tamperedRes = await handler.fetch(
        new Request("http://localhost/home", {
          headers: { cookie: `connect.sid=s:${wrongSig}` },
        })
      );
      expect(tamperedRes.status).toBe(200);
      expect(tamperedRes.headers.get("set-cookie")).toContain("connect.sid=s%3A");

      const oversizedRes = await handler.fetch(
        new Request("http://localhost/home", {
          headers: { cookie: `connect.sid=s:${"x".repeat(8192)}` },
        })
      );
      expect(oversizedRes.status).toBe(200);
      expect(oversizedRes.headers.get("set-cookie")).toContain("connect.sid=s%3A");

      const serDe = new WebHmacSerDe("secret-a", { maxTokenLength: 64 });
      await expect(serDe.deserialize("a".repeat(65))).rejects.toThrow("Invalid or oversized session token");
    });
  });

  describe("WebSocket payload size guards", () => {
    it("drops oversized text and binary frames before parsing and invokes onError", async () => {
      const errors: Error[] = [];
      const sent: string[] = [];
      const handler = createLiveViewHandler({
        router: { "/home": sampleView },
        htmlPageTemplate: pageTemplate,
        signingSecret: "ws-limit-secret",
        maxWsMessageBytes: 64,
        maxWsBinaryMessageBytes: 32,
        onError: (err) => errors.push(err),
      });

      let msgListener: WsMsgListener | undefined;
      const adaptor: WsAdaptor = {
        send(m: string) {
          sent.push(m);
        },
        subscribeToMessages(listener: WsMsgListener) {
          msgListener = listener;
        },
        subscribeToClose() {},
        isClosed: () => false,
      };
      handler.createWsHandler(adaptor);

      // Oversized text message (> 64 bytes)
      msgListener!(Buffer.from(JSON.stringify(["1", "1", "phoenix", "heartbeat", { pad: "x".repeat(80) }])), false);
      // Oversized binary message (> 32 bytes)
      msgListener!(Buffer.alloc(48, 1), true);
      // Within limit heartbeat should still work
      msgListener!(Buffer.from(JSON.stringify([null, "2", "phoenix", "heartbeat", {}])), false);

      await new Promise((r) => setTimeout(r, 20));
      expect(errors).toHaveLength(2);
      expect(errors[0].message).toContain("text message exceeds limit of 64 bytes");
      expect(errors[1].message).toContain("binary message exceeds limit of 32 bytes");
      expect(sent.some((msg) => msg.includes('"phx_reply"'))).toBe(true);
    });
  });

  describe("serveNode & NodeExpressLiveViewServer origin enforcement", () => {
    it("rejects disallowed Origin with HTTP 403 and accepts same-origin upgrades", async () => {
      const handler = createLiveViewHandler({
        router: { "/home": sampleView },
        htmlPageTemplate: pageTemplate,
        signingSecret: "node-origin-secret",
      });
      const handle = serveNode(handler, { port: 0, hostname: "127.0.0.1" });
      await new Promise<void>((resolve) => {
        if (handle.server.listening) resolve();
        else handle.server.once("listening", () => resolve());
      });

      try {
        const { port } = handle.server.address() as AddressInfo;

        const rejectedStatus = await new Promise<number>((resolve, reject) => {
          const ws = new WebSocket(`ws://127.0.0.1:${port}/live/websocket`, {
            headers: { Origin: "http://evil.example.com" },
          });
          ws.on("unexpected-response", (_req, res) => {
            resolve(res.statusCode ?? 0);
            ws.terminate();
          });
          ws.on("open", () => {
            ws.close();
            reject(new Error("Expected 403 rejection for cross-origin WebSocket"));
          });
          ws.on("error", () => {
            // handled via unexpected-response
          });
        });
        expect(rejectedStatus).toBe(403);

        const opened = await new Promise<boolean>((resolve, reject) => {
          const ws = new WebSocket(`ws://127.0.0.1:${port}/live/websocket`, {
            headers: { Origin: `http://127.0.0.1:${port}` },
          });
          ws.on("open", () => {
            ws.close();
            resolve(true);
          });
          ws.on("error", reject);
        });
        expect(opened).toBe(true);
      } finally {
        await handle.close();
      }
    });

    it("closes real Node WebSocket connections with code 4000 on heartbeat timeout and supports clean reconnect", async () => {
      const counterView = createLiveView<{ count: number }, { type: "inc" }>({
        mount(socket) {
          socket.assign({ count: 0 });
        },
        handleEvent(event, socket) {
          if (event.type === "inc") {
            socket.assign({ count: socket.context.count + 1 });
          }
        },
        render(ctx) {
          return html`<button phx-click="inc">${ctx.count}</button>`;
        },
      });
      const handler = createLiveViewHandler({
        router: { "/counter": counterView },
        htmlPageTemplate: pageTemplate,
        signingSecret: "node-hb-secret",
        heartbeatTimeoutMs: 80,
      });
      const handle = serveNode(handler, { port: 0, hostname: "127.0.0.1" });
      await new Promise<void>((resolve) => {
        if (handle.server.listening) resolve();
        else handle.server.once("listening", () => resolve());
      });

      const extractMeta = (doc: string) => ({
        csrf: /<meta name="csrf-token" content="([^"]+)"/.exec(doc)![1],
        id: /id="(phx-[^"]+)"/.exec(doc)![1],
        session: /data-phx-session="([^"]+)"/.exec(doc)![1],
        staticToken: /data-phx-static="([^"]*)"/.exec(doc)?.[1] ?? "",
      });

      try {
        const { port } = handle.server.address() as AddressInfo;
        const pageRes = await fetch(`http://127.0.0.1:${port}/counter`);
        const meta = extractMeta(await pageRes.text());
        const topic = `lv:${meta.id}`;

        const closeInfo = await new Promise<{ code: number; reason: string }>((resolve, reject) => {
          const timer = setTimeout(() => reject(new Error("Timed out waiting for WS close")), 3000);
          const ws = new WebSocket(`ws://127.0.0.1:${port}/live/websocket`, {
            headers: { Origin: `http://127.0.0.1:${port}` },
          });
          ws.on("open", () => {
            ws.send(
              JSON.stringify([
                "1",
                "1",
                topic,
                "phx_join",
                {
                  url: `http://127.0.0.1:${port}/counter`,
                  params: { _csrf_token: meta.csrf, _mounts: 0 },
                  session: meta.session,
                  static: meta.staticToken,
                },
              ])
            );
          });
          ws.on("close", (code, reason) => {
            clearTimeout(timer);
            resolve({ code, reason: reason.toString("utf8") });
          });
          ws.on("error", (err) => {
            clearTimeout(timer);
            reject(err);
          });
        });
        expect(closeInfo).toEqual({ code: 4000, reason: "heartbeat timeout" });

        // Reconnecting and rejoining works immediately without hitting an unjoined socket
        const incReply = await new Promise<any[]>((resolve, reject) => {
          const timer = setTimeout(() => reject(new Error("Timed out waiting for reconnect reply")), 3000);
          const ws = new WebSocket(`ws://127.0.0.1:${port}/live/websocket`, {
            headers: { Origin: `http://127.0.0.1:${port}` },
          });
          ws.on("open", () => {
            ws.send(
              JSON.stringify([
                "2",
                "2",
                topic,
                "phx_join",
                {
                  url: `http://127.0.0.1:${port}/counter`,
                  params: { _csrf_token: meta.csrf, _mounts: 1 },
                  session: meta.session,
                  static: meta.staticToken,
                },
              ])
            );
          });
          ws.on("message", (data) => {
            const parsed = JSON.parse(data.toString("utf8")) as any[];
            if (parsed[1] === "2") {
              ws.send(
                JSON.stringify(["2", "3", topic, "event", { type: "click", event: "inc", value: {} }])
              );
            } else if (parsed[1] === "3") {
              clearTimeout(timer);
              ws.close();
              resolve(parsed);
            }
          });
          ws.on("error", (err) => {
            clearTimeout(timer);
            reject(err);
          });
        });
        expect(incReply[4].status).toBe("ok");
        expect(JSON.stringify(incReply[4].response.diff)).toContain("1");
      } finally {
        await handle.close();
      }
    });

    it("forwards close(code, reason) in BunWebSocketAdaptor and WorkerdWebSocketAdaptor", () => {
      const bunCloses: Array<[number | undefined, string | undefined]> = [];
      const bunAdaptor = new BunWebSocketAdaptor({
        readyState: 1,
        send() {},
        close(code, reason) {
          bunCloses.push([code, reason]);
        },
      });
      bunAdaptor.close(4000, "heartbeat timeout");
      expect(bunAdaptor.isClosed()).toBe(true);
      expect(bunCloses).toEqual([[4000, "heartbeat timeout"]]);

      const workerdCloses: Array<[number | undefined, string | undefined]> = [];
      const workerdAdaptor = new WorkerdWebSocketAdaptor({
        accept() {},
        send() {},
        close(code, reason) {
          workerdCloses.push([code, reason]);
        },
        addEventListener() {},
      });
      workerdAdaptor.close(4000, "heartbeat timeout");
      expect(workerdAdaptor.isClosed()).toBe(true);
      expect(workerdCloses).toEqual([[4000, "heartbeat timeout"]]);
    });

    it("NodeExpressLiveViewServer.verifyUpgrade validates IncomingMessage origins", () => {
      const server = new NodeExpressLiveViewServer(
        { "/home": sampleView },
        pageTemplate,
        "express-origin-secret",
        { title: "Test" },
        { allowedOrigins: ["https://app.example.com"] }
      );

      const allowedReq = {
        url: "/live/websocket",
        headers: {
          host: "app.example.com",
          origin: "https://app.example.com",
          "x-forwarded-proto": "https",
        },
        socket: {},
      } as unknown as IncomingMessage;
      expect(server.verifyUpgrade(allowedReq)).toBe(true);

      const blockedReq = {
        url: "/live/websocket",
        headers: {
          host: "app.example.com",
          origin: "https://evil.example.com",
          "x-forwarded-proto": "https",
        },
        socket: {},
      } as unknown as IncomingMessage;
      expect(server.verifyUpgrade(blockedReq)).toBe(false);
    });
  });

  describe("Cloudflare Workers & Bun adapters", () => {
    it("WorkerdWebSocketAdaptor handles string, ArrayBuffer, ArrayBufferView, and Blob messages", async () => {
      const listeners = new Map<string, Array<(event?: any) => void>>();
      const sent: string[] = [];
      const mockSocket: WorkerdWebSocket = {
        accept() {},
        send(message) {
          sent.push(String(message));
        },
        addEventListener(type: string, listener: (event?: any) => void) {
          const list = listeners.get(type) ?? [];
          list.push(listener);
          listeners.set(type, list);
        },
      };

      const adaptor = new WorkerdWebSocketAdaptor(mockSocket);
      const received: Array<{ text: string; isBinary: boolean }> = [];
      let closed = false;
      adaptor.subscribeToMessages((data, isBinary) => {
        received.push({ text: data.toString("utf8"), isBinary });
      });
      adaptor.subscribeToClose(() => {
        closed = true;
      });

      const emit = (type: string, event?: any) => {
        for (const fn of listeners.get(type) ?? []) fn(event);
      };

      emit("message", { data: "hello-text" });

      const ab = new TextEncoder().encode("ab-bytes").buffer;
      emit("message", { data: ab });

      const full = new TextEncoder().encode("__slice__");
      const view = new Uint8Array(full.buffer, 2, 5);
      emit("message", { data: view });

      const blob = new Blob(["blob-bytes"]);
      emit("message", { data: blob });

      await new Promise((r) => setTimeout(r, 20));
      expect(received).toEqual([
        { text: "hello-text", isBinary: false },
        { text: "ab-bytes", isBinary: true },
        { text: "slice", isBinary: true },
        { text: "blob-bytes", isBinary: true },
      ]);

      adaptor.send("outbound");
      expect(sent).toEqual(["outbound"]);
      expect(adaptor.isClosed()).toBe(false);
      emit("close");
      expect(closed).toBe(true);
      expect(adaptor.isClosed()).toBe(true);
    });

    it("createWorkerdHandler returns 403 on cross-origin upgrade and Durable Object helper routes requests", async () => {
      const handler = createLiveViewHandler({
        router: { "/home": sampleView },
        htmlPageTemplate: pageTemplate,
        signingSecret: "workerd-secret",
      });

      const worker = createWorkerdHandler(handler);
      const blocked = await worker.fetch(
        new Request("https://app.example.com/live/websocket", {
          headers: {
            upgrade: "websocket",
            origin: "https://evil.example.com",
          },
        })
      );
      expect(blocked.status).toBe(403);

      let factoryCalls = 0;
      const RoomClass = createWorkerdDurableObjectClass(() => {
        factoryCalls += 1;
        return handler;
      });

      const rooms = new Map<string, InstanceType<typeof RoomClass>>();
      const namespace = {
        idFromName(name: string) {
          return name;
        },
        get(id: unknown) {
          const key = String(id);
          let room = rooms.get(key);
          if (!room) {
            room = new RoomClass({ id: key }, {});
            rooms.set(key, room);
          }
          return room;
        },
      };

      const res1 = await routeWorkerdToDurableObject(
        new Request("https://app.example.com/home"),
        namespace,
        "room-1"
      );
      const res2 = await routeWorkerdToDurableObject(
        new Request("https://app.example.com/home"),
        namespace,
        () => "room-1"
      );
      expect(res1.status).toBe(200);
      expect(res2.status).toBe(200);
      expect(await res1.text()).toContain("<p>hardened</p>");
      expect(factoryCalls).toBe(1);
    });

    it("serveBun rejects cross-origin upgrades with 403 before calling server.upgrade", async () => {
      const handler = createLiveViewHandler({
        router: { "/home": sampleView },
        htmlPageTemplate: pageTemplate,
        signingSecret: "bun-secret",
      });

      let capturedFetch: ((req: Request, server: { upgrade(req: Request): boolean }) => any) | undefined;
      const prevBun = (globalThis as any).Bun;
      (globalThis as any).Bun = {
        serve(opts: any) {
          capturedFetch = opts.fetch;
          return { port: 3000, stop() {} };
        },
      };

      try {
        serveBun(handler, { port: 0 });
        let upgradeCalled = false;
        const server = {
          upgrade() {
            upgradeCalled = true;
            return true;
          },
        };

        const blocked = await capturedFetch!(
          new Request("http://localhost:3000/live/websocket", {
            headers: {
              upgrade: "websocket",
              origin: "http://evil.example.com",
            },
          }),
          server
        );
        expect(blocked.status).toBe(403);
        expect(upgradeCalled).toBe(false);

        const allowed = await capturedFetch!(
          new Request("http://localhost:3000/live/websocket", {
            headers: {
              upgrade: "websocket",
              origin: "http://localhost:3000",
            },
          }),
          server
        );
        expect(allowed).toBeUndefined();
        expect(upgradeCalled).toBe(true);

        const sent: string[] = [];
        const bunAdaptor = new BunWebSocketAdaptor({
          readyState: 1,
          send(msg) {
            sent.push(String(msg));
          },
        });
        bunAdaptor.send("ping");
        expect(sent).toEqual(["ping"]);
      } finally {
        if (prevBun === undefined) delete (globalThis as any).Bun;
        else (globalThis as any).Bun = prevBun;
      }
    });
  });
});
