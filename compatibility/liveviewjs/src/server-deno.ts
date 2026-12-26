import { Buffer } from "node:buffer";
import type { WsAdaptor, WsCloseListener, WsMsgListener } from "liveviewjs";
import { createWsHandler, handleHttpRequest } from "./webTarget";

class DenoWebSocketAdaptor implements WsAdaptor {
  #socket: WebSocket;
  #closed = false;

  constructor(socket: WebSocket) {
    this.#socket = socket;
  }

  send(message: string, errorHandler?: (err: any) => void): void {
    try {
      this.#socket.send(message);
    } catch (err) {
      errorHandler?.(err);
    }
  }

  subscribeToMessages(msgListener: WsMsgListener): void {
    this.#socket.addEventListener("message", (event) => {
      if (typeof event.data === "string") {
        msgListener(Buffer.from(event.data, "utf8"), false);
      } else if (event.data instanceof ArrayBuffer) {
        msgListener(Buffer.from(new Uint8Array(event.data)), true);
      } else if (event.data instanceof Uint8Array) {
        msgListener(Buffer.from(event.data), true);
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
    return this.#closed || this.#socket.readyState !== WebSocket.OPEN;
  }
}

declare const Deno: {
  env: { get(key: string): string | undefined };
  upgradeWebSocket(req: Request): { socket: WebSocket; response: Response };
  serve(
    options: { hostname: string; port: number; onListen?: (addr: { hostname: string; port: number }) => void },
    handler: (req: Request) => Response | Promise<Response>
  ): unknown;
};

const port = Number.parseInt(Deno.env.get("PORT") ?? "4105", 10);

Deno.serve(
  {
    hostname: "127.0.0.1",
    port,
    onListen() {
      console.log(`LiveViewJS (Deno) compatibility target listening at http://localhost:${port}`);
    },
  },
  (req) => {
    const url = new URL(req.url);
    if (url.pathname === "/live/websocket" && req.headers.get("upgrade")?.toLowerCase() === "websocket") {
      const { socket, response } = Deno.upgradeWebSocket(req);
      createWsHandler(new DenoWebSocketAdaptor(socket));
      return response;
    }
    return handleHttpRequest(req);
  }
);
