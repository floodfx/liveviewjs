import { BunWebSocketAdaptor, type BunServerWebSocket } from "liveviewjs/bun";
import { createWsHandler, handler, handleHttpRequest } from "./webTarget";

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

const adaptors = new WeakMap<BunServerWebSocket, BunWebSocketAdaptor>();
const port = Number.parseInt(Bun.env.PORT ?? "4104", 10);

Bun.serve({
  hostname: "127.0.0.1",
  port,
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
    return handleHttpRequest(req);
  },
  websocket: {
    open(ws) {
      const adaptor = new BunWebSocketAdaptor(ws);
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
