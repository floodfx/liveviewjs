import { Buffer } from "node:buffer";
import type { WsAdaptor, WsCloseListener, WsMsgListener } from "../server";
import type { WebLiveViewHandler } from "../web";

export interface WorkerdWebSocket {
  accept(): void;
  send(message: string | ArrayBuffer | ArrayBufferView): void;
  close?(code?: number, reason?: string): void;
  addEventListener(type: "message", listener: (event: { data: string | ArrayBuffer | ArrayBufferView | Blob }) => void): void;
  addEventListener(type: "close" | "error", listener: () => void): void;
}

interface WorkerdWebSocketPairConstructor {
  new (): { 0: WorkerdWebSocket; 1: WorkerdWebSocket };
}

export class WorkerdWebSocketAdaptor implements WsAdaptor {
  #socket: WorkerdWebSocket;
  #closed = false;

  constructor(socket: WorkerdWebSocket) {
    this.#socket = socket;
    this.#socket.addEventListener("error", () => {
      this.#closed = true;
    });
  }

  send(message: string, errorHandler?: (err: any) => void): void {
    try {
      this.#socket.send(message);
    } catch (err) {
      errorHandler?.(err);
    }
  }

  subscribeToMessages(msgListener: WsMsgListener): void {
    this.#socket.addEventListener("message", async (event) => {
      if (typeof event.data === "string") {
        msgListener(Buffer.from(event.data, "utf8"), false);
      } else if (event.data instanceof ArrayBuffer) {
        msgListener(Buffer.from(new Uint8Array(event.data)), true);
      } else if (ArrayBuffer.isView(event.data)) {
        msgListener(
          Buffer.from(event.data.buffer, event.data.byteOffset, event.data.byteLength),
          true
        );
      } else if (typeof Blob !== "undefined" && event.data instanceof Blob) {
        const buf = await event.data.arrayBuffer();
        msgListener(Buffer.from(new Uint8Array(buf)), true);
      }
    });
  }

  subscribeToClose(closeListener: WsCloseListener): void {
    this.#socket.addEventListener("close", () => {
      this.#closed = true;
      closeListener();
    });
  }

  isClosed(): boolean {
    return this.#closed;
  }

  close(code?: number, reason?: string): void {
    this.#closed = true;
    this.#socket.close?.(code, reason);
  }
}

export interface CreateWorkerdHandlerOptions {
  onFallback?: (req: Request) => Response | Promise<Response>;
}

export interface WorkerdDurableObjectStub {
  fetch(req: Request): Promise<Response>;
}

export interface WorkerdDurableObjectNamespace {
  idFromName(name: string): unknown;
  get(id: unknown): WorkerdDurableObjectStub;
}

export interface WorkerdDurableObjectState {
  id?: unknown;
  storage?: unknown;
  waitUntil?(promise: Promise<unknown>): void;
}

export interface WorkerdDurableObjectInstance {
  fetch(req: Request): Promise<Response>;
}

export type WorkerdDurableObjectClass<Env = Record<string, unknown>> = new (
  state?: WorkerdDurableObjectState,
  env?: Env
) => WorkerdDurableObjectInstance;

export function createWorkerdHandler(handler: WebLiveViewHandler, options: CreateWorkerdHandlerOptions = {}) {
  return {
    async fetch(req: Request): Promise<Response> {
      const url = new URL(req.url);
      if (url.pathname === handler.wsPath && req.headers.get("upgrade")?.toLowerCase() === "websocket") {
        const rejected = handler.verifyUpgradeRequest(req);
        if (rejected) {
          return rejected;
        }
        const PairCtor = (globalThis as unknown as { WebSocketPair?: WorkerdWebSocketPairConstructor }).WebSocketPair;
        if (!PairCtor) {
          throw new Error("createWorkerdHandler() requires WebSocketPair in the Cloudflare Workers runtime");
        }
        const pair = new PairCtor();
        const client = pair[0];
        const server = pair[1];
        server.accept();
        handler.createWsHandler(new WorkerdWebSocketAdaptor(server));
        return new Response(null, { status: 101, webSocket: client } as ResponseInit);
      }
      const res = await handler.handleHttp(req);
      if (res) return res;
      if (options.onFallback) return options.onFallback(req);
      return new Response("Not Found", {
        status: 404,
        headers: { "content-type": "text/plain; charset=utf-8" },
      });
    },
  };
}

/**
 * Creates a Cloudflare Workers Durable Object class hosting a stateful LiveViewJS handler
 * (shared PubSub, sessions, and WebSocket connections inside one isolate/room).
 */
export function createWorkerdDurableObjectClass<Env = Record<string, unknown>>(
  createHandler: (state: WorkerdDurableObjectState | undefined, env: Env | undefined) =>
    | WebLiveViewHandler
    | Promise<WebLiveViewHandler>,
  options: CreateWorkerdHandlerOptions = {}
): WorkerdDurableObjectClass<Env> {
  return class LiveViewDurableObject implements WorkerdDurableObjectInstance {
    #state?: WorkerdDurableObjectState;
    #env?: Env;
    #workerPromise?: Promise<{ fetch(req: Request): Promise<Response> }>;

    constructor(state?: WorkerdDurableObjectState, env?: Env) {
      this.#state = state;
      this.#env = env;
    }

    async #getWorker(): Promise<{ fetch(req: Request): Promise<Response> }> {
      if (!this.#workerPromise) {
        this.#workerPromise = Promise.resolve(createHandler(this.#state, this.#env)).then((handler) =>
          createWorkerdHandler(handler, options)
        );
      }
      return this.#workerPromise;
    }

    async fetch(req: Request): Promise<Response> {
      const worker = await this.#getWorker();
      return worker.fetch(req);
    }
  };
}

/**
 * Routes a Cloudflare Workers Request to a named Durable Object instance.
 */
export function routeWorkerdToDurableObject(
  req: Request,
  namespaceBinding: WorkerdDurableObjectNamespace,
  roomName: string | ((req: Request) => string) = "default"
): Promise<Response> {
  const resolvedName = typeof roomName === "function" ? roomName(req) : roomName;
  const stub = namespaceBinding.get(namespaceBinding.idFromName(resolvedName));
  return stub.fetch(req);
}
