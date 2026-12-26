import { Buffer } from "node:buffer";
import type { WsAdaptor, WsCloseListener, WsMsgListener } from "liveviewjs";
import { createWsHandler, handleHttpRequest } from "./webTarget";

interface BunServerWebSocket {
  send(message: string | Uint8Array): void;
  readyState: number;
}

class BunWsAdaptor implements WsAdaptor {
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

declare const Bun: {
  env: Record<string, string | undefined>;
  serve(options: {
    hostname: string;
    port: number;
    fetch(req: Request, server: { upgrade(req: Request): boolean }): Response | Promise<Response> | undefined;
    websocket: {
      open(ws: BunServerWebSocket): void;
      message(ws: BunServerWebSocket, message: string | Buffer | Uint8Array): void;
      close(ws: BunServerWebSocket): void;
    };
  }): { port: number };
};

const adaptors = new WeakMap<BunServerWebSocket, BunWsAdaptor>();
const port = Number.parseInt(Bun.env.PORT ?? "4104", 10);

Bun.serve({
  hostname: "127.0.0.1",
  port,
  fetch(req, server) {
    const url = new URL(req.url);
    if (url.pathname === "/live/websocket" && req.headers.get("upgrade")?.toLowerCase() === "websocket") {
      if (server.upgrade(req)) {
        return undefined;
      }
      return new Response("WebSocket upgrade failed", { status: 400 });
    }
    return handleHttpRequest(req);
  },
  websocket: {
    open(ws) {
      const adaptor = new BunWsAdaptor(ws);
      adaptors.set(ws, adaptor);
      createWsHandler(adaptor);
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

console.log(`LiveViewJS (Bun) compatibility target listening at http://localhost:${port}`);
