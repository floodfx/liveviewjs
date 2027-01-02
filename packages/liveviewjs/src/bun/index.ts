import { Buffer } from "node:buffer";
import type { WsAdaptor, WsCloseListener, WsMsgListener } from "../server";
import type { WebLiveViewHandler } from "../web";

export interface BunServerWebSocket {
  send(message: string | Uint8Array): void;
  close?(code?: number, reason?: string): void;
  readyState: number;
}

export class BunWebSocketAdaptor implements WsAdaptor {
  #ws: BunServerWebSocket;
  #msgListener?: WsMsgListener;
  #closeListener?: WsCloseListener;
  #closed = false;

  constructor(ws: BunServerWebSocket) {
    this.#ws = ws;
  }

  send(message: string, errorHandler?: (err: any) => void): void {
    try {
      this.#ws.send(message);
    } catch (err) {
      errorHandler?.(err);
    }
  }

  subscribeToMessages(msgListener: WsMsgListener): void {
    this.#msgListener = msgListener;
  }

  subscribeToClose(closeListener: WsCloseListener): void {
    this.#closeListener = closeListener;
  }

  isClosed(): boolean {
    return this.#closed || this.#ws.readyState !== 1;
  }

  close(code?: number, reason?: string): void {
    this.#closed = true;
    this.#ws.close?.(code, reason);
  }

  dispatchMessage(message: string | Buffer | Uint8Array): void {
    if (!this.#msgListener) return;
    if (typeof message === "string") {
      this.#msgListener(Buffer.from(message, "utf8"), false);
    } else {
      this.#msgListener(Buffer.from(message), true);
    }
  }

  dispatchClose(): void {
    this.#closed = true;
    this.#closeListener?.();
  }
}

export interface ServeBunOptions {
  port?: number;
  hostname?: string;
  onFallback?: (req: Request) => Response | Promise<Response>;
}

interface BunGlobal {
  serve(options: {
    hostname?: string;
    port?: number;
    fetch(req: Request, server: { upgrade(req: Request): boolean }): Response | Promise<Response> | undefined;
    websocket: {
      open(ws: BunServerWebSocket): void;
      message(ws: BunServerWebSocket, message: string | Buffer | Uint8Array): void;
      close(ws: BunServerWebSocket): void;
    };
  }): { port: number; stop(closeActiveConnections?: boolean): void };
}

export function serveBun(handler: WebLiveViewHandler, options: ServeBunOptions = {}) {
  const bunRuntime = (globalThis as unknown as { Bun?: BunGlobal }).Bun;
  if (!bunRuntime) {
    throw new Error("serveBun() requires the Bun runtime (globalThis.Bun is not defined)");
  }

  const adaptors = new WeakMap<BunServerWebSocket, BunWebSocketAdaptor>();

  return bunRuntime.serve({
    hostname: options.hostname ?? "127.0.0.1",
    port: options.port ?? 3000,
    fetch(req, server) {
      const url = new URL(req.url);
      if (url.pathname === handler.wsPath && req.headers.get("upgrade")?.toLowerCase() === "websocket") {
        const rejected = handler.verifyUpgradeRequest(req);
        if (rejected) {
          return rejected;
        }
        if (server.upgrade(req)) {
          return undefined;
        }
        return new Response("WebSocket upgrade failed", { status: 400 });
      }
      if (options.onFallback) {
        return handler.handleHttp(req).then((res) => res ?? options.onFallback!(req));
      }
      return handler.fetch(req);
    },
    websocket: {
      open(ws) {
        const adaptor = new BunWebSocketAdaptor(ws);
        adaptors.set(ws, adaptor);
        handler.createWsHandler(adaptor);
      },
      message(ws, message) {
        adaptors.get(ws)?.dispatchMessage(message);
      },
      close(ws) {
        adaptors.get(ws)?.dispatchClose();
        adaptors.delete(ws);
      },
    },
  });
}
