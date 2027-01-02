import { build as esbuild } from "esbuild";
import { resolve } from "node:path";
import {
  createLiveView,
  createModuleMapRouter,
  html,
  LiveFileInput,
  Phx,
  safe,
  type LiveViewHtmlPageTemplate,
} from "liveviewjs";
import { BinaryUploadSerDe } from "../server/upload/binaryUploadSerDe";
import {
  createLiveViewHandler,
  MemoryFileSystemAdaptor,
  signValue,
  verifySignedValue,
  WebHmacSerDe,
} from "liveviewjs/web";
import {
  BroadcastChannelPubSub,
  createWasmSocketTransport,
  createWasmWorkerHost,
  renderStaticRoutes,
  WASM_CONNECT_MSG,
  WASM_HTTP_MSG,
  type WasmHttpResponseMessage,
  type WasmSocketMessageEvent,
  type WasmSocketTransportInstance,
} from "liveviewjs/wasm";

const htmlPageTemplate: LiveViewHtmlPageTemplate = (title, csrfToken, content) => html`<!DOCTYPE html>
<html>
  <head>
    <meta name="csrf-token" content="${csrfToken}" />
    <title>${title.title}</title>
  </head>
  <body>${safe(content)}</body>
</html>`;

function extractSsrMetadata(htmlDoc: string): {
  csrfToken: string;
  phxId: string;
  session: string;
  staticToken: string;
} {
  const csrfMatch = /<meta name="csrf-token" content="([^"]+)"/.exec(htmlDoc);
  const idMatch = /id="(phx-[^"]+)"/.exec(htmlDoc);
  const sessionMatch = /data-phx-session="([^"]+)"/.exec(htmlDoc);
  const staticMatch = /data-phx-static="([^"]*)"/.exec(htmlDoc);
  if (!csrfMatch || !idMatch || !sessionMatch) {
    throw new Error(`Could not extract LiveView SSR metadata from HTML:\n${htmlDoc}`);
  }
  return {
    csrfToken: csrfMatch[1],
    phxId: idMatch[1],
    session: sessionMatch[1],
    staticToken: staticMatch?.[1] ?? "",
  };
}

function waitForOpen(socket: WasmSocketTransportInstance): Promise<void> {
  if (socket.readyState === socket.OPEN) {
    return Promise.resolve();
  }
  return new Promise((resolveOpen, rejectOpen) => {
    const onOpen = () => {
      socket.removeEventListener("open", onOpen);
      socket.removeEventListener("error", onError);
      resolveOpen();
    };
    const onError = (ev: { error?: unknown }) => {
      socket.removeEventListener("open", onOpen);
      socket.removeEventListener("error", onError);
      rejectOpen(ev.error ?? new Error("Socket error before open"));
    };
    socket.addEventListener("open", onOpen);
    socket.addEventListener("error", onError);
  });
}

function waitForReply(
  socket: WasmSocketTransportInstance,
  predicate: (parsed: any[]) => boolean,
  timeoutMs: number = 3000
): Promise<any[]> {
  return new Promise((resolveMsg, rejectMsg) => {
    const timer = setTimeout(() => {
      socket.removeEventListener("message", listener);
      rejectMsg(new Error(`Timed out after ${timeoutMs}ms waiting for expected Phoenix reply`));
    }, timeoutMs);

    const listener = (ev: WasmSocketMessageEvent) => {
      if (typeof ev.data !== "string") return;
      const parsed = JSON.parse(ev.data) as any[];
      if (predicate(parsed)) {
        clearTimeout(timer);
        socket.removeEventListener("message", listener);
        resolveMsg(parsed);
      }
    };
    socket.addEventListener("message", listener);
  });
}

describe("liveviewjs/wasm runtime", () => {
  it("end-to-end: renderStaticRoutes + createWasmWorkerHost + createWasmSocketTransport (SSR, join 1.2.18, event diff, binary V2 upload, shutdown)", async () => {
    const memFs = new MemoryFileSystemAdaptor();
    let shutdownCalls = 0;
    let uploadedText = "";

    const homeView = createLiveView<
      { count: number; uploaded: string },
      { type: "inc" } | { type: "save" } | { type: "validate" }
    >({
      mount(socket) {
        socket.assign({ count: 0, uploaded: "" });
        socket.allowUpload("doc", {
          accept: [".txt"],
          maxEntries: 1,
          maxFileSize: 1024 * 1024,
        });
      },
      async handleEvent(event, socket) {
        if (event.type === "inc") {
          socket.assign({ count: socket.context.count + 1 });
        } else if (event.type === "save") {
          const texts = await socket.consumeUploadedEntries("doc", async (meta) => {
            const bytes = await memFs.readTempFile(meta.path);
            return new TextDecoder().decode(bytes);
          });
          uploadedText = texts.join("");
          socket.assign({ uploaded: uploadedText });
        }
      },
      shutdown() {
        shutdownCalls += 1;
      },
      render(ctx, meta) {
        return (
          <main>
            <output id="count">{ctx.count}</output>
            <button type="button" phx-click="inc">
              +1
            </button>
            <form phx-change="validate" phx-submit="save">
              <LiveFileInput upload={meta.uploads.doc} />
            </form>
            <p id="uploaded">{ctx.uploaded}</p>
          </main>
        );
      },
    });

    const aboutView = createLiveView({
      render() {
        return <section>About WASM</section>;
      },
    });

    const itemView = createLiveView<{ id: string; tab: string }>({
      mount(socket) {
        socket.assign({ id: "", tab: "overview" });
      },
      handleParams(url, socket, pathParams) {
        socket.assign({
          id: String(pathParams?.id ?? ""),
          tab: url.searchParams.get("tab") ?? "overview",
        });
      },
      render(ctx) {
        return (
          <article>
            Item {ctx.id} ({ctx.tab})
          </article>
        );
      },
    });

    const router = createModuleMapRouter({
      "index.tsx": { default: homeView },
      "about.tsx": { default: aboutView },
      "items/[id].tsx": { default: itemView },
    });

    const handler = createLiveViewHandler({
      router,
      htmlPageTemplate,
      signingSecret: "wasm-e2e-test-secret-0123456789",
      fileSystemAdaptor: memFs,
    });

    // 1. Static route pre-rendering (pure in-memory, zero node:fs)
    const pages = await renderStaticRoutes({
      handler,
      routes: ["/", "/about", "/items/42?tab=info"],
    });
    expect(pages.map((p) => p.relativeHtmlPath)).toEqual([
      "index.html",
      "about/index.html",
      "items/42/index.html",
    ]);
    expect(pages[0].headers["content-type"]).toContain("text/html");
    expect(pages[1].html).toContain("About WASM");
    expect(pages[2].html).toContain("Item 42 (info)");

    const meta = extractSsrMetadata(pages[0].html);

    // 2. Host + Transport via MessageChannel
    const host = createWasmWorkerHost({ handler, workerScope: null });
    const Transport = createWasmSocketTransport({
      connectPort(port, url) {
        host.connectPort(port, url);
      },
    });

    expect(Transport.CONNECTING).toBe(0);
    expect(Transport.OPEN).toBe(1);
    expect(Transport.CLOSING).toBe(2);
    expect(Transport.CLOSED).toBe(3);

    const socket = new Transport("ws://liveview.wasm/live/websocket");
    try {
      expect(socket.readyState).toBe(Transport.CONNECTING);
      expect(() => socket.send("too-early")).toThrow(/CONNECTING/);

      await waitForOpen(socket);
      expect(socket.readyState).toBe(Transport.OPEN);
      expect(host.activeConnections()).toBe(1);

      const topic = `lv:${meta.phxId}`;

      // 3. phx_join -> verify liveview_version 1.2.18
      const joinReplyPromise = waitForReply(socket, (m) => m[1] === "1" && m[3] === "phx_reply");
      socket.send(
        JSON.stringify([
          "1",
          "1",
          topic,
          "phx_join",
          {
            url: "http://liveview.wasm/",
            params: { _csrf_token: meta.csrfToken, _mounts: 0 },
            session: meta.session,
            static: meta.staticToken,
          },
        ])
      );
      const joinReply = await joinReplyPromise;
      expect(joinReply[4].status).toBe("ok");
      expect(joinReply[4].response.liveview_version).toBe("1.2.18");

      // 4. Click event -> diff updates count to 1
      const incReplyPromise = waitForReply(socket, (m) => m[1] === "2" && m[3] === "phx_reply");
      socket.send(
        JSON.stringify(["1", "2", topic, "event", { type: "click", event: "inc", value: {} }])
      );
      const incReply = await incReplyPromise;
      expect(incReply[4].status).toBe("ok");
      expect(JSON.stringify(incReply[4].response.diff)).toContain("1");

      // 5. Binary V2 file upload: extract connected upload ref from joinReply rendered payload
      const renderedStr = JSON.stringify(joinReply[4].response.rendered);
      const uploadRefMatch = /phx-[A-Za-z0-9_-]+/.exec(renderedStr);
      expect(uploadRefMatch).not.toBeNull();
      const uploadRef = uploadRefMatch![0];

      const allowPromise = waitForReply(socket, (m) => m[1] === "3" && m[3] === "phx_reply");
      socket.send(
        JSON.stringify([
          "1",
          "3",
          topic,
          "allow_upload",
          {
            ref: uploadRef,
            entries: [
              {
                ref: "0",
                name: "hello.txt",
                type: "text/plain",
                size: 11,
                last_modified: Date.now(),
              },
            ],
          },
        ])
      );
      const allowReply = await allowPromise;
      expect(allowReply[4].status).toBe("ok");
      const entryToken = allowReply[4].response.entries["0"] as string;
      expect(typeof entryToken).toBe("string");

      const joinUploadPromise = waitForReply(socket, (m) => m[1] === "4" && m[3] === "phx_reply");
      socket.send(JSON.stringify(["2", "4", "lvu:0", "phx_join", { token: entryToken }]));
      const joinUploadReply = await joinUploadPromise;
      expect(joinUploadReply[4].status).toBe("ok");

      const binarySerDe = new BinaryUploadSerDe();
      // Send chunk 1 as a sliced Uint8Array view (non-zero byteOffset!) to verify exact slice handling
      const rawChunk1 = binarySerDe.serialize({
        joinRef: "2",
        msgRef: "5",
        topic: "lvu:0",
        event: "chunk",
        payload: new TextEncoder().encode("hello "),
      });
      const padded = new Uint8Array(rawChunk1.byteLength + 4);
      padded.set(rawChunk1, 2);
      const chunk1View = padded.subarray(2, 2 + rawChunk1.byteLength);

      const chunk1Promise = waitForReply(socket, (m) => m[1] === "5" && m[3] === "phx_reply");
      socket.send(chunk1View);
      const chunk1Reply = await chunk1Promise;
      expect(chunk1Reply[4].status).toBe("ok");

      // Send chunk 2 as an ArrayBuffer
      const rawChunk2 = binarySerDe.serialize({
        joinRef: "2",
        msgRef: "6",
        topic: "lvu:0",
        event: "chunk",
        payload: new TextEncoder().encode("wasm!"),
      });
      const chunk2Buffer = new Uint8Array(rawChunk2).buffer;
      const chunk2Promise = waitForReply(socket, (m) => m[1] === "6" && m[3] === "phx_reply");
      socket.send(chunk2Buffer);
      const chunk2Reply = await chunk2Promise;
      expect(chunk2Reply[4].status).toBe("ok");

      // Progress 100%
      const progressPromise = waitForReply(socket, (m) => m[1] === "7" && m[3] === "phx_reply");
      socket.send(
        JSON.stringify([
          "1",
          "7",
          topic,
          "progress",
          { event: null, ref: uploadRef, entry_ref: "0", progress: 100 },
        ])
      );
      const progressReply = await progressPromise;
      expect(progressReply[4].status).toBe("ok");

      // Submit form to consumeUploadedEntries
      const savePromise = waitForReply(socket, (m) => m[1] === "8" && m[3] === "phx_reply");
      socket.send(
        JSON.stringify([
          "1",
          "8",
          topic,
          "event",
          { type: "form", event: "save", value: `_csrf_token=${encodeURIComponent(meta.csrfToken)}` },
        ])
      );
      const saveReply = await savePromise;
      expect(saveReply[4].status).toBe("ok");
      expect(uploadedText).toBe("hello wasm!");
      expect(JSON.stringify(saveReply[4].response.diff)).toContain("hello wasm!");

      // 6. Clean socket close -> triggers shutdown and idempotency
      const closePromise = new Promise<{ code: number; reason: string; wasClean: boolean }>((res) => {
        socket.onclose = (ev) => res(ev);
      });
      socket.close(1000, "done");
      const closeEvent = await closePromise;
      expect(closeEvent).toEqual({ type: "close", code: 1000, reason: "done", wasClean: true });
      expect(socket.readyState).toBe(Transport.CLOSED);
      // Second close is a safe no-op
      socket.close();

      // Wait briefly for Worker-side phx_leave / shutdown propagation over MessagePort
      await new Promise((r) => setTimeout(r, 25));
      expect(shutdownCalls).toBe(1);
      expect(host.activeConnections()).toBe(0);
    } finally {
      socket.close();
      host.close();
    }
  });

  it("BroadcastChannelPubSub supports multi-instance broadcast, unsubscribe, and close in fallback mode", async () => {
    const origBC = globalThis.BroadcastChannel;
    (globalThis as any).BroadcastChannel = undefined;
    try {
      const busA = new BroadcastChannelPubSub({ channelPrefix: "wasm-test:" });
      const busB = new BroadcastChannelPubSub({ channelPrefix: "wasm-test:" });
      const busOtherPrefix = new BroadcastChannelPubSub({ channelPrefix: "other:" });

      const gotA: any[] = [];
      const gotB: any[] = [];
      const gotOther: any[] = [];

      const idA = await busA.subscribe("room:1", (m) => gotA.push(m));
      const idB = await busB.subscribe("room:1", (m) => gotB.push(m));
      const idOther = await busOtherPrefix.subscribe("room:1", (m) => gotOther.push(m));

      await busA.broadcast("room:1", { type: "ping", n: 1 });
      // Local subscriber receives once (no duplicate), peer receives once, different prefix ignored
      expect(gotA).toEqual([{ type: "ping", n: 1 }]);
      expect(gotB).toEqual([{ type: "ping", n: 1 }]);
      expect(gotOther).toEqual([]);

      await busB.unsubscribe("room:1", idB);
      await busA.broadcast("room:1", { type: "ping", n: 2 });
      expect(gotA).toEqual([
        { type: "ping", n: 1 },
        { type: "ping", n: 2 },
      ]);
      expect(gotB).toEqual([{ type: "ping", n: 1 }]);

      await busA.unsubscribe("room:1", idA);
      await busOtherPrefix.unsubscribe("room:1", idOther);
      await busA.close();
      await busB.close();
      await busOtherPrefix.close();
      expect(busA.subscriberCount()).toBe(0);
      expect(busB.subscriberCount()).toBe(0);
    } finally {
      (globalThis as any).BroadcastChannel = origBC;
    }
  });

  it("security & HTTP bridge: ignores non-MessagePort messages, enforces allowedOrigins, and handles wasm-http", async () => {
    const view = createLiveView({
      render() {
        return <h1>Hello On-Demand</h1>;
      },
    });

    const host = createWasmWorkerHost({
      router: { "/": view },
      htmlPageTemplate,
      signingSecret: "wasm-sec-secret-0123456789",
      allowedOrigins: ["https://allowed.example"],
      requireOrigin: true,
      workerScope: null,
    });

    // Non-MessagePort message MUST be ignored
    host.handleMessageEvent({
      data: { type: WASM_CONNECT_MSG, url: "https://allowed.example/live/websocket" },
      ports: [],
    } as unknown as MessageEvent);
    expect(host.activeConnections()).toBe(0);

    // Disallowed origin MUST be rejected with code 1008
    const badChannel = new MessageChannel();
    const badClosePromise = new Promise<any>((resolveClose) => {
      badChannel.port1.addEventListener("message", (ev) => {
        if (ev.data?.type === "liveviewjs:wasm-close") {
          badChannel.port1.close();
          resolveClose(ev.data);
        }
      });
      badChannel.port1.start?.();
    });
    host.handleMessageEvent({
      data: {
        type: WASM_CONNECT_MSG,
        url: "https://allowed.example/live/websocket",
        origin: "https://evil.example",
      },
      ports: [badChannel.port2],
    } as unknown as MessageEvent);
    const badClose = await badClosePromise;
    expect(badClose.code).toBe(1008);
    expect(host.activeConnections()).toBe(0);

    // On-demand wasm-http over MessagePort (200 and 404)
    const httpChannel = new MessageChannel();
    const httpResponsePromise = new Promise<WasmHttpResponseMessage>((res) => {
      httpChannel.port1.addEventListener("message", (ev) => {
        httpChannel.port1.close();
        res(ev.data as WasmHttpResponseMessage);
      });
      httpChannel.port1.start?.();
    });
    host.handleMessageEvent({
      data: { type: WASM_HTTP_MSG, url: "https://allowed.example/", method: "GET" },
      ports: [httpChannel.port2],
    } as unknown as MessageEvent);
    const httpResponse = await httpResponsePromise;
    expect(httpResponse.status).toBe(200);
    expect(httpResponse.body).toContain("Hello On-Demand");

    const notFoundChannel = new MessageChannel();
    const notFoundPromise = new Promise<WasmHttpResponseMessage>((res) => {
      notFoundChannel.port1.addEventListener("message", (ev) => {
        notFoundChannel.port1.close();
        res(ev.data as WasmHttpResponseMessage);
      });
      notFoundChannel.port1.start?.();
    });
    host.handleMessageEvent({
      data: { type: WASM_HTTP_MSG, url: "https://allowed.example/missing" },
      ports: [notFoundChannel.port2],
    } as unknown as MessageEvent);
    const notFoundResponse = await notFoundPromise;
    expect(notFoundResponse.status).toBe(404);

    // Rejects truncated binary V2 frame cleanly
    expect(() => new BinaryUploadSerDe().deserialize(new Uint8Array([0, 5, 5]))).toThrow(
      /expected at least 5 bytes/i
    );

    host.close();
  });

  it("pure-browser bundle test: esbuild platform='browser' with NO externals produces 0 errors and 0 warnings", async () => {
    const srcRoot = resolve(__dirname, "..");
    const result = await esbuild({
      stdin: {
        contents: `
          import { createLiveView, createLiveComponent, html, Phx, safe } from "./index.ts";
          import { jsx } from "./jsx/jsx-runtime.ts";
          import { createLiveViewHandler, MemoryFileSystemAdaptor } from "./web/index.ts";
          import {
            BroadcastChannelPubSub,
            createWasmWorkerHost,
            createWasmSocketTransport,
            renderStaticRoutes,
          } from "./wasm/index.ts";

          export {
            BroadcastChannelPubSub,
            createLiveComponent,
            createLiveView,
            createLiveViewHandler,
            createWasmSocketTransport,
            createWasmWorkerHost,
            html,
            jsx,
            MemoryFileSystemAdaptor,
            Phx,
            renderStaticRoutes,
            safe,
          };
        `,
        resolveDir: srcRoot,
        loader: "ts",
      },
      bundle: true,
      platform: "browser",
      format: "esm",
      target: "es2022",
      write: false,
    });

    expect(result.errors).toEqual([]);
    expect(result.warnings).toEqual([]);
    expect(result.outputFiles).toHaveLength(1);
    const code = result.outputFiles[0].text;
    expect(code.length).toBeGreaterThan(1000);
    // Ensure zero Node built-in dynamic/static requires leaked into the browser bundle
    expect(code).not.toMatch(/["']node:(?:crypto|fs|path|http|https|net|os|stream|buffer|url|util|zlib)["']/);
  });

  it("works in non-secure HTTP contexts where crypto.subtle and crypto.randomUUID are undefined (LAN / Tailscale IPs)", async () => {
    const secret = "insecure-http-tailscale-secret";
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
        return (
          <main id="lan-counter">
            <output id="lan-count">{ctx.count}</output>
            <button type="button" phx-click="inc">
              +1
            </button>
          </main>
        );
      },
    });

    const pubSub = new BroadcastChannelPubSub({ channelPrefix: "lv-insecure-http-test:" });
    const handler = createLiveViewHandler({
      router: createModuleMapRouter({ "index.tsx": { default: counterView } }),
      htmlPageTemplate,
      signingSecret: secret,
      pubSub,
    });

    // 1. Pre-render SSR HTML & sign tokens while crypto.subtle IS available (jose path, like build-wasm.mjs in Node)
    expect(typeof globalThis.crypto?.subtle?.importKey).toBe("function");
    const [ssrPage] = await renderStaticRoutes({ handler, routes: ["/"] });
    const ssrMeta = extractSsrMetadata(ssrPage.html);
    const joseSignedCookie = await signValue("sid-from-jose", secret);
    const serDe = new WebHmacSerDe(secret);
    const joseJwt = await serDe.serialize({ userId: "ada", role: "admin" });
    const expiredJwt = await serDe.serialize({
      userId: "ada",
      exp: Math.floor(Date.now() / 1000) - 60,
    });
    const notYetValidJwt = await serDe.serialize({
      userId: "ada",
      nbf: Math.floor(Date.now() / 1000) + 3600,
    });

    // 2. Stub globalThis.crypto to simulate plain-HTTP non-localhost browser context
    const originalCryptoDescriptor = Object.getOwnPropertyDescriptor(globalThis, "crypto");
    const originalCrypto = globalThis.crypto;
    const insecureCrypto = {
      getRandomValues: originalCrypto.getRandomValues.bind(originalCrypto),
      subtle: undefined,
      randomUUID: undefined,
    };

    let fallbackSignedCookie = "";
    let fallbackJwt = "";

    Object.defineProperty(globalThis, "crypto", {
      value: insecureCrypto,
      configurable: true,
      writable: true,
    });

    const host = createWasmWorkerHost({ handler, workerScope: null });
    try {
      expect(globalThis.crypto.subtle).toBeUndefined();
      expect(globalThis.crypto.randomUUID).toBeUndefined();

      // 2a. Verify jose-signed SSR session & join LiveView over MessagePort
      const Transport = createWasmSocketTransport({
        connectPort: (port, url) => host.connectPort(port, url),
      });
      const socket = new Transport("ws://100.97.130.25:3000/live/websocket");
      await waitForOpen(socket);

      const topic = `lv:${ssrMeta.phxId}`;
      socket.send(
        JSON.stringify([
          "1",
          "1",
          topic,
          "phx_join",
          {
            url: "http://100.97.130.25:3000/",
            params: { _csrf_token: ssrMeta.csrfToken, _mounts: 0 },
            session: ssrMeta.session,
            static: ssrMeta.staticToken,
          },
        ])
      );

      const joinReply = await waitForReply(socket, (msg) => msg[1] === "1" && msg[3] === "phx_reply");
      expect(joinReply[4]?.status).toBe("ok");
      expect(JSON.stringify(joinReply[4]?.response?.rendered)).toContain("0");

      socket.send(
        JSON.stringify(["1", "2", topic, "event", { type: "click", event: "inc", value: {} }])
      );
      const incReply = await waitForReply(socket, (msg) => msg[1] === "2" && msg[3] === "phx_reply");
      expect(incReply[4]?.status).toBe("ok");
      expect(JSON.stringify(incReply[4]?.response?.diff)).toContain("1");
      socket.close();

      // 2b. Verify jose <-> @noble/hashes/hmac JWS & JWT interoperability
      expect(await verifySignedValue(joseSignedCookie, secret)).toBe("sid-from-jose");
      expect(await serDe.deserialize(joseJwt)).toEqual({ userId: "ada", role: "admin" });

      fallbackSignedCookie = await signValue("sid-from-fallback", secret);
      expect(await verifySignedValue(fallbackSignedCookie, secret)).toBe("sid-from-fallback");
      expect(await verifySignedValue(await signValue("", secret), secret)).toBe("");

      fallbackJwt = await serDe.serialize({
        userId: "grace",
        exp: Math.floor(Date.now() / 1000) + 3600,
        nbf: Math.floor(Date.now() / 1000) - 10,
      });
      const decodedFallbackJwt = await serDe.deserialize<{ userId: string }>(fallbackJwt);
      expect(decodedFallbackJwt.userId).toBe("grace");

      // 2c. Verify BroadcastChannelPubSub (and SingleProcessPubSub) without crypto.randomUUID
      const received: string[] = [];
      const subId = await pubSub.subscribe<string>("lan:room", (msg) => {
        received.push(msg);
      });
      expect(typeof subId).toBe("string");
      expect(subId.length).toBeGreaterThan(0);
      await pubSub.broadcast("lan:room", "hello-tailscale");
      expect(received).toEqual(["hello-tailscale"]);
      await pubSub.unsubscribe("lan:room", subId);

      // 2d. Security negative tests on the @noble/hashes/hmac fallback
      // Tampered payload
      const [h, p, s] = joseJwt.split(".");
      const tamperedPayload = Buffer.from(JSON.stringify({ userId: "evil", role: "admin" }))
        .toString("base64url");
      const tamperedPayloadJwt = `${h}.${tamperedPayload}.${s}`;
      await expect(serDe.deserialize(tamperedPayloadJwt)).rejects.toThrow(/signature/i);
      expect(await verifySignedValue(tamperedPayloadJwt, secret)).toBeNull();

      // Tampered signature (flip last char)
      const flippedSig = `${s.slice(0, -1)}${s.endsWith("A") ? "B" : "A"}`;
      const tamperedSigJwt = `${h}.${p}.${flippedSig}`;
      await expect(serDe.deserialize(tamperedSigJwt)).rejects.toThrow(/signature/i);
      expect(await verifySignedValue(tamperedSigJwt, secret)).toBeNull();

      // alg: "none" header (both unsigned and with 32-byte dummy sig)
      const noneHeader = Buffer.from(JSON.stringify({ alg: "none" })).toString("base64url");
      const dummySig32 = Buffer.alloc(32, 7).toString("base64url");
      await expect(serDe.deserialize(`${noneHeader}.${p}.`)).rejects.toThrow();
      await expect(serDe.deserialize(`${noneHeader}.${p}.${dummySig32}`)).rejects.toThrow(/alg/i);
      expect(await verifySignedValue(`${noneHeader}.${p}.${dummySig32}`, secret)).toBeNull();

      // Malformed segments & wrong secret
      await expect(serDe.deserialize("not-a-jwt")).rejects.toThrow();
      await expect(serDe.deserialize("a.b")).rejects.toThrow();
      await expect(serDe.deserialize("a.b.c.d")).rejects.toThrow();
      await expect(serDe.deserialize("..")).rejects.toThrow();
      expect(await verifySignedValue(joseSignedCookie, "wrong-secret")).toBeNull();

      // Expired exp and future nbf claims
      await expect(serDe.deserialize(expiredJwt)).rejects.toThrow(/expired/i);
      await expect(serDe.deserialize(notYetValidJwt)).rejects.toThrow(/not yet valid/i);
    } finally {
      host.close();
      await pubSub.close();
      if (originalCryptoDescriptor) {
        Object.defineProperty(globalThis, "crypto", originalCryptoDescriptor);
      } else {
        Object.defineProperty(globalThis, "crypto", {
          value: originalCrypto,
          configurable: true,
          writable: true,
        });
      }
    }

    // 3. Verify tokens signed by the fallback are byte-for-byte verifiable by jose once crypto.subtle is restored
    expect(typeof globalThis.crypto?.subtle?.importKey).toBe("function");
    expect(await verifySignedValue(fallbackSignedCookie, secret)).toBe("sid-from-fallback");
    const verifiedByJose = await serDe.deserialize<{ userId: string }>(fallbackJwt);
    expect(verifiedByJose.userId).toBe("grace");
  });

  it("disables wall-clock heartbeat timeout by default in createWasmWorkerHost (prevents backgrounding false positives)", async () => {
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
        return <button phx-click="inc">{ctx.count}</button>;
      },
    });
    const handler = createLiveViewHandler({
      router: { "/": counterView },
      htmlPageTemplate,
      signingSecret: "wasm-hb-default-secret-0123456789",
    });
    const [ssrPage] = await renderStaticRoutes({ handler, routes: ["/"] });
    const meta = extractSsrMetadata(ssrPage.html);
    const host = createWasmWorkerHost({ handler, workerScope: null });
    const Transport = createWasmSocketTransport({
      connectPort: (port, url) => host.connectPort(port, url),
    });

    const setIntervalSpy = jest.spyOn(global, "setInterval");
    const dateNowSpy = jest.spyOn(Date, "now");
    const baseNow = Date.now();
    dateNowSpy.mockReturnValue(baseNow);

    const socket = new Transport("ws://liveview.wasm/live/websocket");
    try {
      await waitForOpen(socket);
      const topic = `lv:${meta.phxId}`;
      const joinPromise = waitForReply(socket, (m) => m[1] === "1" && m[3] === "phx_reply");
      socket.send(
        JSON.stringify([
          "1",
          "1",
          topic,
          "phx_join",
          {
            url: "http://liveview.wasm/",
            params: { _csrf_token: meta.csrfToken, _mounts: 0 },
            session: meta.session,
            static: meta.staticToken,
          },
        ])
      );
      const joinReply = await joinPromise;
      expect(joinReply[4].status).toBe("ok");
      // No heartbeat timeout interval should be started in default WASM mode
      expect(setIntervalSpy).not.toHaveBeenCalled();

      // Simulate returning after 5 minutes in background (iOS Safari / tab sleep)
      dateNowSpy.mockReturnValue(baseNow + 300_000);
      const incPromise = waitForReply(socket, (m) => m[1] === "2" && m[3] === "phx_reply");
      socket.send(
        JSON.stringify(["1", "2", topic, "event", { type: "click", event: "inc", value: {} }])
      );
      const incReply = await incPromise;
      expect(incReply[4].status).toBe("ok");
      expect(JSON.stringify(incReply[4].response.diff)).toContain("1");
      expect(socket.readyState).toBe(Transport.OPEN);
      expect(host.activeConnections()).toBe(1);
    } finally {
      dateNowSpy.mockRestore();
      setIntervalSpy.mockRestore();
      socket.close();
      host.close();
    }
  });

  it("when heartbeatTimeoutMs is explicitly configured in WASM mode, closes with code 4000 (not 1000) and supports clean rejoin", async () => {
    let shutdownCalls = 0;
    const counterView = createLiveView<{ count: number }, { type: "inc" }>({
      mount(socket) {
        socket.assign({ count: 0 });
      },
      handleEvent(event, socket) {
        if (event.type === "inc") {
          socket.assign({ count: socket.context.count + 1 });
        }
      },
      shutdown() {
        shutdownCalls += 1;
      },
      render(ctx) {
        return <button phx-click="inc">{ctx.count}</button>;
      },
    });
    const handler = createLiveViewHandler({
      router: { "/": counterView },
      htmlPageTemplate,
      signingSecret: "wasm-hb-optin-secret-0123456789",
      heartbeatTimeoutMs: 80,
    });
    const [ssrPage] = await renderStaticRoutes({ handler, routes: ["/"] });
    const meta = extractSsrMetadata(ssrPage.html);
    const host = createWasmWorkerHost({ handler, workerScope: null });
    const Transport = createWasmSocketTransport({
      connectPort: (port, url) => host.connectPort(port, url),
    });

    const socket = new Transport("ws://liveview.wasm/live/websocket");
    let reconnectSocket: WasmSocketTransportInstance | undefined;
    try {
      await waitForOpen(socket);
      const topic = `lv:${meta.phxId}`;
      const framesAfterJoin: any[] = [];
      const closePromise = new Promise<{ code: number; reason: string; wasClean: boolean }>((res, rej) => {
        const timer = setTimeout(() => rej(new Error("Timed out waiting for WASM heartbeat close")), 3000);
        socket.addEventListener("close", (ev) => {
          clearTimeout(timer);
          res({ code: ev.code, reason: ev.reason, wasClean: ev.wasClean });
        });
      });

      const joinPromise = waitForReply(socket, (m) => m[1] === "1" && m[3] === "phx_reply");
      socket.send(
        JSON.stringify([
          "1",
          "1",
          topic,
          "phx_join",
          {
            url: "http://liveview.wasm/",
            params: { _csrf_token: meta.csrfToken, _mounts: 0 },
            session: meta.session,
            static: meta.staticToken,
          },
        ])
      );
      const joinReply = await joinPromise;
      expect(joinReply[4].status).toBe("ok");

      socket.addEventListener("message", (ev) => {
        if (typeof ev.data === "string") {
          framesAfterJoin.push(JSON.parse(ev.data));
        }
      });

      const closeEvent = await closePromise;
      expect(closeEvent).toEqual({ code: 4000, reason: "heartbeat timeout", wasClean: false });
      expect(socket.readyState).toBe(Transport.CLOSED);
      expect(host.activeConnections()).toBe(0);
      await new Promise((r) => setTimeout(r, 25));
      expect(shutdownCalls).toBe(1);
      expect(JSON.stringify(framesAfterJoin)).not.toContain("unjoined");

      // Reconnecting on a fresh transport restores full interactivity immediately
      reconnectSocket = new Transport("ws://liveview.wasm/live/websocket");
      await waitForOpen(reconnectSocket);
      const rejoinPromise = waitForReply(reconnectSocket, (m) => m[1] === "2" && m[3] === "phx_reply");
      reconnectSocket.send(
        JSON.stringify([
          "2",
          "2",
          topic,
          "phx_join",
          {
            url: "http://liveview.wasm/",
            params: { _csrf_token: meta.csrfToken, _mounts: 1 },
            session: meta.session,
            static: meta.staticToken,
          },
        ])
      );
      expect((await rejoinPromise)[4].status).toBe("ok");

      const incPromise = waitForReply(reconnectSocket, (m) => m[1] === "3" && m[3] === "phx_reply");
      reconnectSocket.send(
        JSON.stringify(["2", "3", topic, "event", { type: "click", event: "inc", value: {} }])
      );
      const incReply = await incPromise;
      expect(incReply[4].status).toBe("ok");
      expect(JSON.stringify(incReply[4].response.diff)).toContain("1");
    } finally {
      socket.close();
      reconnectSocket?.close();
      host.close();
    }
  });
});
