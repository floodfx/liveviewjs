import {
  BroadcastChannelPubSub,
  type BroadcastChannelPubSubOptions,
  type WsAdaptor,
  type WsCloseListener,
  type WsHandler,
  type WsMsgListener,
} from "../server";
import {
  createLiveViewHandler,
  WebLiveViewHandler,
  type WebLiveViewHandlerOptions,
} from "../web";

export { BroadcastChannelPubSub };
export type { BroadcastChannelPubSubOptions };

const textEncoder = new TextEncoder();

export const WASM_CONNECT_MSG = "liveviewjs:wasm-connect" as const;
export const WASM_OPEN_MSG = "liveviewjs:wasm-open" as const;
export const WASM_FRAME_MSG = "liveviewjs:wasm-frame" as const;
export const WASM_CLOSE_MSG = "liveviewjs:wasm-close" as const;
export const WASM_HTTP_MSG = "liveviewjs:wasm-http" as const;

export interface WasmConnectMessage {
  type: typeof WASM_CONNECT_MSG;
  url?: string;
  origin?: string | null;
}

export interface WasmOpenMessage {
  type: typeof WASM_OPEN_MSG;
}

export interface WasmFrameMessage {
  type: typeof WASM_FRAME_MSG;
  data: string | ArrayBuffer | ArrayBufferView;
}

export interface WasmCloseMessage {
  type: typeof WASM_CLOSE_MSG;
  code?: number;
  reason?: string;
}

export interface WasmHttpRequestMessage {
  type: typeof WASM_HTTP_MSG;
  url: string;
  method?: string;
  headers?: Record<string, string>;
}

export interface WasmHttpResponseMessage {
  status: number;
  headers: Record<string, string>;
  body: string;
}

export interface WasmWorkerLike {
  postMessage(message: unknown, transfer?: Transferable[]): void;
}

export interface WasmWorkerScope {
  addEventListener(type: "message", listener: (event: MessageEvent) => void): void;
  removeEventListener?(type: "message", listener: (event: MessageEvent) => void): void;
}

export interface WasmWorkerConnection {
  readonly adaptor: WasmMessagePortAdaptor;
  readonly wsHandler?: WsHandler;
  close(code?: number, reason?: string): void;
}

export type CreateWasmWorkerHostOptions =
  | {
      handler: WebLiveViewHandler;
      workerScope?: WasmWorkerScope | null;
    }
  | (WebLiveViewHandlerOptions & {
      workerScope?: WasmWorkerScope | null;
    });

export interface WasmWorkerHost {
  readonly handler: WebLiveViewHandler;
  connectPort(
    port: MessagePort,
    url?: string,
    options?: { origin?: string | null }
  ): WasmWorkerConnection;
  handleMessageEvent(event: MessageEvent): void;
  activeConnections(): number;
  close(): void;
}

function isObjectRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function toExactUint8Array(data: ArrayBuffer | ArrayBufferView): Uint8Array {
  if (data instanceof ArrayBuffer) {
    return new Uint8Array(data);
  }
  return new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
}

function headersToRecord(headers: Headers): Record<string, string> {
  const result: Record<string, string> = {};
  headers.forEach((value, key) => {
    result[key] = value;
  });
  return result;
}

/**
 * Pure Web-Standard `WsAdaptor` bridging a dedicated `MessagePort` inside a Web Worker
 * (or in-process `MessageChannel`) directly to LiveViewJS `WsHandler`.
 */
export class WasmMessagePortAdaptor implements WsAdaptor {
  #port: MessagePort;
  #msgListener?: WsMsgListener;
  #closeListener?: WsCloseListener;
  #pendingFrames: Array<{ data: Uint8Array; isBinary: boolean }> = [];
  #closed = false;
  #onClosedCallback?: () => void;

  constructor(port: MessagePort, onClosed?: () => void) {
    this.#port = port;
    this.#onClosedCallback = onClosed;
    this.#port.addEventListener("message", this.#onPortMessage);
  }

  #onPortMessage = (event: MessageEvent): void => {
    if (this.#closed) return;
    const msg = event.data;
    if (!isObjectRecord(msg) || typeof msg.type !== "string") {
      return;
    }

    if (msg.type === WASM_FRAME_MSG) {
      const payload = msg.data;
      if (typeof payload === "string") {
        this.#dispatchFrame(textEncoder.encode(payload), false);
      } else if (payload instanceof ArrayBuffer || ArrayBuffer.isView(payload)) {
        this.#dispatchFrame(toExactUint8Array(payload), true);
      }
      return;
    }

    if (msg.type === WASM_CLOSE_MSG) {
      this.#finalizeClose(false);
    }
  };

  #dispatchFrame(bytes: Uint8Array, isBinary: boolean): void {
    if (this.#msgListener) {
      this.#msgListener(bytes, isBinary);
    } else {
      this.#pendingFrames.push({ data: bytes, isBinary });
    }
  }

  #finalizeClose(notifyPeer: boolean, code: number = 1000, reason: string = ""): void {
    if (this.#closed) return;
    this.#closed = true;
    this.#port.removeEventListener("message", this.#onPortMessage);
    if (notifyPeer) {
      try {
        const closeMsg: WasmCloseMessage = { type: WASM_CLOSE_MSG, code, reason };
        this.#port.postMessage(closeMsg);
      } catch {
        // Ignore postMessage errors when the remote port is already closed.
      }
    }
    try {
      this.#port.close();
    } catch {
      // Ignore close errors.
    }
    this.#pendingFrames.length = 0;
    this.#closeListener?.();
    this.#onClosedCallback?.();
  }

  send(message: string, errorHandler?: (err: any) => void): void {
    if (this.#closed) {
      errorHandler?.(new Error("MessagePort WebSocket adaptor is closed"));
      return;
    }
    try {
      const frame: WasmFrameMessage = { type: WASM_FRAME_MSG, data: message };
      this.#port.postMessage(frame);
    } catch (err) {
      errorHandler?.(err);
    }
  }

  subscribeToMessages(msgListener: WsMsgListener): void {
    this.#msgListener = msgListener;
    if (this.#pendingFrames.length > 0) {
      const queued = this.#pendingFrames.splice(0, this.#pendingFrames.length);
      for (const frame of queued) {
        msgListener(frame.data, frame.isBinary);
      }
    }
  }

  subscribeToClose(closeListener: WsCloseListener): void {
    this.#closeListener = closeListener;
  }

  isClosed(): boolean {
    return this.#closed;
  }

  close(code: number = 1000, reason: string = ""): void {
    this.#finalizeClose(true, code, reason);
  }
}

function resolveDefaultWorkerScope(): WasmWorkerScope | null {
  const scope = globalThis as unknown as Partial<WasmWorkerScope> & { window?: unknown };
  if (typeof scope.addEventListener === "function") {
    return scope as WasmWorkerScope;
  }
  return null;
}

/**
 * Creates a browser Web Worker host that serves LiveViewJS WebSocket sessions over transferred
 * `MessagePort` channels (plus optional on-demand SSR via `liveviewjs:wasm-http`).
 *
 * Security: only messages carrying a transferred `MessagePort` (`event.ports[0]`) are accepted;
 * messages without a dedicated `MessagePort` are ignored.
 *
 * @example
 * ```ts
 * import { createLiveViewHandler } from "liveviewjs/web";
 * import { BroadcastChannelPubSub, createWasmWorkerHost } from "liveviewjs/wasm";
 *
 * const handler = createLiveViewHandler({
 *   router,
 *   htmlPageTemplate,
 *   signingSecret: "wasm-demo-secret",
 *   pubSub: new BroadcastChannelPubSub(),
 * });
 *
 * createWasmWorkerHost({ handler });
 * ```
 */
export function createWasmWorkerHost(options: CreateWasmWorkerHostOptions): WasmWorkerHost {
  const handler =
    "handler" in options && options.handler instanceof WebLiveViewHandler
      ? options.handler
      : "handler" in options && options.handler
        ? options.handler
        : createLiveViewHandler(options as WebLiveViewHandlerOptions);

  const scope =
    options.workerScope !== undefined ? options.workerScope : resolveDefaultWorkerScope();

  const connections = new Set<WasmWorkerConnection>();

  const connectPort = (
    port: MessagePort,
    url?: string,
    connectOptions?: { origin?: string | null }
  ): WasmWorkerConnection => {
    const requestUrl = url && url.length > 0 ? url : `http://liveview.wasm${handler.wsPath}`;
    let normalizedUrl: string;
    try {
      const parsed = new URL(requestUrl, "http://liveview.wasm");
      if (parsed.protocol === "ws:") parsed.protocol = "http:";
      if (parsed.protocol === "wss:") parsed.protocol = "https:";
      normalizedUrl = parsed.toString();
    } catch {
      normalizedUrl = `http://liveview.wasm${handler.wsPath}`;
    }

    const upgradeHeaders = new Headers();
    if (connectOptions?.origin) {
      upgradeHeaders.set("origin", connectOptions.origin);
    }
    const upgradeRejected = handler.verifyUpgradeRequest(
      new Request(normalizedUrl, { headers: upgradeHeaders })
    );

    if (upgradeRejected) {
      const rejectedAdaptor = new WasmMessagePortAdaptor(port);
      rejectedAdaptor.close(1008, "Forbidden");
      return {
        adaptor: rejectedAdaptor,
        close: (code?: number, reason?: string) => rejectedAdaptor.close(code, reason),
      };
    }

    let connection!: WasmWorkerConnection;
    const adaptor = new WasmMessagePortAdaptor(port, () => {
      connections.delete(connection);
    });
    // Disable wall-clock heartbeat timeouts by default in WASM worker sessions because browser
    // backgrounding pauses client and worker timers together; respect explicit handler overrides.
    const wsHandler =
      handler.wsConfig.heartbeatTimeoutMs === undefined
        ? handler.createWsHandler(adaptor, { heartbeatTimeoutMs: false })
        : handler.createWsHandler(adaptor);
    connection = {
      adaptor,
      wsHandler,
      close: (code?: number, reason?: string) => adaptor.close(code, reason),
    };
    connections.add(connection);

    port.start?.();
    const openMsg: WasmOpenMessage = { type: WASM_OPEN_MSG };
    port.postMessage(openMsg);

    return connection;
  };

  const handleHttpPort = async (port: MessagePort, msg: WasmHttpRequestMessage): Promise<void> => {
    try {
      const requestUrl = new URL(msg.url, "http://liveview.wasm").toString();
      const req = new Request(requestUrl, {
        method: msg.method ?? "GET",
        headers: msg.headers,
      });
      const res = await handler.handleHttp(req);
      if (!res) {
        const notFound: WasmHttpResponseMessage = {
          status: 404,
          headers: { "content-type": "text/plain; charset=utf-8" },
          body: "Not Found",
        };
        port.postMessage(notFound);
        return;
      }
      const responseMsg: WasmHttpResponseMessage = {
        status: res.status,
        headers: headersToRecord(res.headers),
        body: await res.text(),
      };
      port.postMessage(responseMsg);
    } catch (err) {
      const errorMsg: WasmHttpResponseMessage = {
        status: 500,
        headers: { "content-type": "text/plain; charset=utf-8" },
        body: err instanceof Error ? err.message : "Internal Server Error",
      };
      port.postMessage(errorMsg);
    } finally {
      try {
        port.close();
      } catch {
        // Ignore close errors.
      }
    }
  };

  const handleMessageEvent = (event: MessageEvent): void => {
    const port = event.ports?.[0];
    // Security invariant: ignore any message without a dedicated transferred MessagePort.
    if (!port) {
      return;
    }
    const msg = event.data;
    if (!isObjectRecord(msg) || typeof msg.type !== "string") {
      return;
    }

    if (msg.type === WASM_CONNECT_MSG) {
      const url = typeof msg.url === "string" ? msg.url : undefined;
      const origin = typeof msg.origin === "string" ? msg.origin : null;
      connectPort(port, url, { origin });
      return;
    }

    if (msg.type === WASM_HTTP_MSG && typeof msg.url === "string") {
      void handleHttpPort(port, msg as unknown as WasmHttpRequestMessage);
    }
  };

  scope?.addEventListener("message", handleMessageEvent);

  return {
    handler,
    connectPort,
    handleMessageEvent,
    activeConnections: () => connections.size,
    close: () => {
      scope?.removeEventListener?.("message", handleMessageEvent);
      for (const conn of [...connections]) {
        conn.close(1001, "Worker host closed");
      }
      connections.clear();
    },
  };
}

export type WasmSocketEventType = "open" | "message" | "error" | "close";

export interface WasmSocketOpenEvent {
  type: "open";
}

export interface WasmSocketMessageEvent {
  type: "message";
  data: string | ArrayBuffer | ArrayBufferView;
}

export interface WasmSocketErrorEvent {
  type: "error";
  error?: unknown;
}

export interface WasmSocketCloseEvent {
  type: "close";
  code: number;
  reason: string;
  wasClean: boolean;
}

export type WasmSocketEvent =
  | WasmSocketOpenEvent
  | WasmSocketMessageEvent
  | WasmSocketErrorEvent
  | WasmSocketCloseEvent;

export type WasmSocketEventListener<E extends WasmSocketEvent = WasmSocketEvent> =
  | ((event: E) => void)
  | { handleEvent(event: E): void };

export type CreateWasmSocketTransportOptions =
  | {
      worker: WasmWorkerLike | (() => WasmWorkerLike);
    }
  | {
      connectPort: (port: MessagePort, endPointUrl: string) => void;
    };

export interface WasmSocketTransportInstance {
  readonly CONNECTING: 0;
  readonly OPEN: 1;
  readonly CLOSING: 2;
  readonly CLOSED: 3;
  readonly url: string;
  readonly protocol: string;
  readonly extensions: string;
  readonly bufferedAmount: number;
  readonly readyState: number;
  binaryType: "arraybuffer" | "blob";
  timeout?: number;
  onopen: ((event: WasmSocketOpenEvent) => void) | null;
  onmessage: ((event: WasmSocketMessageEvent) => void) | null;
  onerror: ((event: WasmSocketErrorEvent) => void) | null;
  onclose: ((event: WasmSocketCloseEvent) => void) | null;
  addEventListener<K extends WasmSocketEventType>(
    type: K,
    listener: WasmSocketEventListener<
      K extends "open"
        ? WasmSocketOpenEvent
        : K extends "message"
          ? WasmSocketMessageEvent
          : K extends "error"
            ? WasmSocketErrorEvent
            : WasmSocketCloseEvent
    >
  ): void;
  removeEventListener<K extends WasmSocketEventType>(
    type: K,
    listener: WasmSocketEventListener<
      K extends "open"
        ? WasmSocketOpenEvent
        : K extends "message"
          ? WasmSocketMessageEvent
          : K extends "error"
            ? WasmSocketErrorEvent
            : WasmSocketCloseEvent
    >
  ): void;
  send(data: string | ArrayBuffer | ArrayBufferView | Blob): void;
  close(code?: number, reason?: string): void;
}

export interface WasmSocketTransportConstructor {
  readonly CONNECTING: 0;
  readonly OPEN: 1;
  readonly CLOSING: 2;
  readonly CLOSED: 3;
  new (url: string | URL, protocols?: string | string[]): WasmSocketTransportInstance;
}

function invokeListener<E extends WasmSocketEvent>(
  listener: WasmSocketEventListener<E>,
  event: E
): void {
  if (typeof listener === "function") {
    listener(event);
  } else {
    listener.handleEvent(event);
  }
}

/**
 * Creates a WebSocket-compatible transport class backed by a dedicated `MessageChannel` to a
 * LiveViewJS Web Worker (or in-process `connectPort` bridge), ready to pass as
 * `new LiveSocket("/live", Socket, { transport })` in `phoenix_live_view@1.2.18` / `phoenix@1.8.19`.
 *
 * @example
 * ```ts
 * import "phoenix_html";
 * import { Socket } from "phoenix";
 * import { LiveSocket } from "phoenix_live_view";
 * import { createWasmSocketTransport } from "liveviewjs/wasm";
 *
 * const worker = new Worker("/assets/worker.js", { type: "module" });
 * const transport = createWasmSocketTransport({ worker });
 * const csrfToken = document.querySelector("meta[name='csrf-token']")?.getAttribute("content");
 * const liveSocket = new LiveSocket("/live", Socket, {
 *   transport,
 *   params: { _csrf_token: csrfToken },
 * });
 * liveSocket.connect();
 * ```
 */
export function createWasmSocketTransport(
  options: CreateWasmSocketTransportOptions
): WasmSocketTransportConstructor {
  return class WasmSocketTransport implements WasmSocketTransportInstance {
    static readonly CONNECTING = 0 as const;
    static readonly OPEN = 1 as const;
    static readonly CLOSING = 2 as const;
    static readonly CLOSED = 3 as const;

    readonly CONNECTING = 0 as const;
    readonly OPEN = 1 as const;
    readonly CLOSING = 2 as const;
    readonly CLOSED = 3 as const;

    readonly url: string;
    readonly protocol: string = "";
    readonly extensions: string = "";
    readonly bufferedAmount: number = 0;

    binaryType: "arraybuffer" | "blob" = "arraybuffer";
    timeout?: number;

    onopen: ((event: WasmSocketOpenEvent) => void) | null = null;
    onmessage: ((event: WasmSocketMessageEvent) => void) | null = null;
    onerror: ((event: WasmSocketErrorEvent) => void) | null = null;
    onclose: ((event: WasmSocketCloseEvent) => void) | null = null;

    #readyState: number = WasmSocketTransport.CONNECTING;
    #port: MessagePort;
    #listeners: Record<WasmSocketEventType, Set<WasmSocketEventListener<any>>> = {
      open: new Set(),
      message: new Set(),
      error: new Set(),
      close: new Set(),
    };

    constructor(url: string | URL, _protocols?: string | string[]) {
      this.url = typeof url === "string" ? url : url.toString();

      const channel = new MessageChannel();
      this.#port = channel.port1;
      this.#port.addEventListener("message", this.#onPortMessage);
      this.#port.start?.();

      try {
        if ("connectPort" in options) {
          options.connectPort(channel.port2, this.url);
        } else {
          const worker =
            typeof options.worker === "function" ? options.worker() : options.worker;
          const origin =
            typeof globalThis.location === "object" &&
            globalThis.location &&
            typeof globalThis.location.origin === "string" &&
            globalThis.location.origin !== "null"
              ? globalThis.location.origin
              : null;
          const connectMsg: WasmConnectMessage = {
            type: WASM_CONNECT_MSG,
            url: this.url,
            origin,
          };
          worker.postMessage(connectMsg, [channel.port2]);
        }
      } catch (err) {
        this.#dispatchError(err);
        this.#transitionClosed(1006, err instanceof Error ? err.message : "Connection failed", false, false);
      }
    }

    get readyState(): number {
      return this.#readyState;
    }

    #onPortMessage = (event: MessageEvent): void => {
      const msg = event.data;
      if (!isObjectRecord(msg) || typeof msg.type !== "string") {
        return;
      }

      if (msg.type === WASM_OPEN_MSG) {
        if (this.#readyState !== WasmSocketTransport.CONNECTING) return;
        this.#readyState = WasmSocketTransport.OPEN;
        const openEvent: WasmSocketOpenEvent = { type: "open" };
        this.onopen?.(openEvent);
        for (const listener of [...this.#listeners.open]) {
          invokeListener(listener, openEvent);
        }
        return;
      }

      if (msg.type === WASM_FRAME_MSG) {
        if (this.#readyState !== WasmSocketTransport.OPEN) return;
        const data = msg.data;
        if (
          typeof data === "string" ||
          data instanceof ArrayBuffer ||
          ArrayBuffer.isView(data)
        ) {
          const msgEvent: WasmSocketMessageEvent = { type: "message", data };
          this.onmessage?.(msgEvent);
          for (const listener of [...this.#listeners.message]) {
            invokeListener(listener, msgEvent);
          }
        }
        return;
      }

      if (msg.type === WASM_CLOSE_MSG) {
        const code = typeof msg.code === "number" ? msg.code : 1000;
        const reason = typeof msg.reason === "string" ? msg.reason : "";
        this.#transitionClosed(code, reason, code === 1000, false);
      }
    };

    #dispatchError(error: unknown): void {
      const errorEvent: WasmSocketErrorEvent = { type: "error", error };
      this.onerror?.(errorEvent);
      for (const listener of [...this.#listeners.error]) {
        invokeListener(listener, errorEvent);
      }
    }

    #transitionClosed(
      code: number,
      reason: string,
      wasClean: boolean,
      notifyWorker: boolean
    ): void {
      if (this.#readyState === WasmSocketTransport.CLOSED) {
        return;
      }
      this.#readyState = WasmSocketTransport.CLOSING;
      this.#port.removeEventListener("message", this.#onPortMessage);
      if (notifyWorker) {
        try {
          const closeMsg: WasmCloseMessage = { type: WASM_CLOSE_MSG, code, reason };
          this.#port.postMessage(closeMsg);
        } catch {
          // Ignore errors when remote port is already closed.
        }
      }
      try {
        this.#port.close();
      } catch {
        // Ignore close errors.
      }
      this.#readyState = WasmSocketTransport.CLOSED;
      const closeEvent: WasmSocketCloseEvent = {
        type: "close",
        code,
        reason,
        wasClean,
      };
      this.onclose?.(closeEvent);
      for (const listener of [...this.#listeners.close]) {
        invokeListener(listener, closeEvent);
      }
    }

    addEventListener<K extends WasmSocketEventType>(
      type: K,
      listener: WasmSocketEventListener<any>
    ): void {
      this.#listeners[type]?.add(listener);
    }

    removeEventListener<K extends WasmSocketEventType>(
      type: K,
      listener: WasmSocketEventListener<any>
    ): void {
      this.#listeners[type]?.delete(listener);
    }

    send(data: string | ArrayBuffer | ArrayBufferView | Blob): void {
      if (this.#readyState === WasmSocketTransport.CONNECTING) {
        throw new Error("Failed to execute 'send' on 'WasmSocketTransport': Still in CONNECTING state.");
      }
      if (this.#readyState !== WasmSocketTransport.OPEN) {
        return;
      }

      if (typeof data === "string") {
        const frame: WasmFrameMessage = { type: WASM_FRAME_MSG, data };
        this.#port.postMessage(frame);
        return;
      }

      if (data instanceof ArrayBuffer) {
        const copy = data.slice(0);
        const frame: WasmFrameMessage = { type: WASM_FRAME_MSG, data: copy };
        this.#port.postMessage(frame, [copy]);
        return;
      }

      if (ArrayBuffer.isView(data)) {
        const copy = new Uint8Array(data.byteLength);
        copy.set(new Uint8Array(data.buffer, data.byteOffset, data.byteLength));
        const frame: WasmFrameMessage = { type: WASM_FRAME_MSG, data: copy.buffer };
        this.#port.postMessage(frame, [copy.buffer]);
        return;
      }

      if (typeof Blob !== "undefined" && data instanceof Blob) {
        void data.arrayBuffer().then(
          (buf) => {
            if (this.#readyState !== WasmSocketTransport.OPEN) return;
            const frame: WasmFrameMessage = { type: WASM_FRAME_MSG, data: buf };
            this.#port.postMessage(frame, [buf]);
          },
          (err) => {
            this.#dispatchError(err);
          }
        );
      }
    }

    close(code: number = 1000, reason: string = ""): void {
      this.#transitionClosed(code, reason, true, true);
    }
  };
}

export interface RenderStaticRoutesOptions {
  handler: WebLiveViewHandler;
  routes: readonly string[];
  baseUrl?: string;
}

export interface StaticRouteRenderResult {
  route: string;
  relativeHtmlPath: string;
  html: string;
  headers: Record<string, string>;
}

function routeToRelativeHtmlPath(pathname: string): string {
  const trimmed = pathname.replace(/^\/+|\/+$/g, "");
  if (trimmed.length === 0) {
    return "index.html";
  }
  return `${trimmed}/index.html`;
}

/**
 * Pure in-memory static-site generator (zero `node:fs` usage) that pre-renders LiveViewJS
 * routes into static HTML documents using `WebLiveViewHandler.handleHttp(...)`.
 *
 * @example
 * ```ts
 * import { renderStaticRoutes } from "liveviewjs/wasm";
 *
 * const pages = await renderStaticRoutes({
 *   handler,
 *   routes: ["/", "/about", "/items/42?tab=info"],
 * });
 * // pages[0].relativeHtmlPath === "index.html"
 * // pages[1].relativeHtmlPath === "about/index.html"
 * // pages[2].relativeHtmlPath === "items/42/index.html"
 * ```
 */
export async function renderStaticRoutes(
  options: RenderStaticRoutesOptions
): Promise<StaticRouteRenderResult[]> {
  const baseUrl = options.baseUrl ?? "http://liveview.wasm";
  const results: StaticRouteRenderResult[] = [];

  for (const route of options.routes) {
    const url = new URL(route, baseUrl);
    const response = await options.handler.handleHttp(
      new Request(url.toString(), { method: "GET" })
    );
    if (!response) {
      throw new Error(`renderStaticRoutes: no LiveView route matched "${route}"`);
    }
    if (response.status !== 200) {
      throw new Error(
        `renderStaticRoutes: route "${route}" returned HTTP ${response.status} (expected 200)`
      );
    }
    results.push({
      route,
      relativeHtmlPath: routeToRelativeHtmlPath(url.pathname),
      html: await response.text(),
      headers: headersToRecord(response.headers),
    });
  }

  return results;
}
