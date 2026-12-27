import http, { IncomingMessage, Server, ServerResponse } from "node:http";
import { Readable } from "node:stream";
import type { TLSSocket } from "node:tls";
import { WebSocketServer } from "ws";
import type { WebLiveViewHandler } from "../web";
import { NodeWsAdaptor } from "./wsAdaptor";

export interface ServeNodeOptions {
  port?: number;
  hostname?: string;
  onFallback?: (req: Request, rawReq: IncomingMessage, rawRes: ServerResponse) => Response | void | Promise<Response | void>;
}

export interface NodeLiveViewServerHandle {
  server: Server;
  wss: WebSocketServer;
  close(): Promise<void>;
}

function incomingMessageToRequest(req: IncomingMessage): Request {
  const proto =
    (req.headers["x-forwarded-proto"] as string | undefined)?.split(",")[0]?.trim() ||
    ((req.socket as TLSSocket).encrypted ? "https" : "http");
  const host = req.headers.host ?? "localhost";
  const url = `${proto}://${host}${req.url ?? "/"}`;
  const headers = new Headers();
  for (const [key, value] of Object.entries(req.headers)) {
    if (value === undefined) continue;
    if (Array.isArray(value)) {
      for (const item of value) headers.append(key, item);
    } else {
      headers.set(key, value);
    }
  }
  const method = req.method ?? "GET";
  const init: RequestInit & { duplex?: "half" } = {
    method,
    headers,
  };
  if (method !== "GET" && method !== "HEAD") {
    init.body = Readable.toWeb(req) as unknown as ReadableStream;
    init.duplex = "half";
  }
  return new Request(url, init);
}

async function writeWebResponse(res: ServerResponse, webRes: Response): Promise<void> {
  res.statusCode = webRes.status;
  const setCookies = webRes.headers.getSetCookie();
  if (setCookies.length > 0) {
    res.setHeader("set-cookie", setCookies);
  }
  webRes.headers.forEach((value, key) => {
    if (key.toLowerCase() === "set-cookie") return;
    res.setHeader(key, value);
  });
  if (webRes.body === null) {
    res.end();
    return;
  }
  const body = await webRes.arrayBuffer();
  res.end(Buffer.from(body));
}

export function serveNode(handler: WebLiveViewHandler, options: ServeNodeOptions = {}): NodeLiveViewServerHandle {
  const server = http.createServer(async (req, res) => {
    try {
      const webReq = incomingMessageToRequest(req);
      const liveRes = await handler.handleHttp(webReq);
      if (liveRes) {
        await writeWebResponse(res, liveRes);
        return;
      }
      if (options.onFallback) {
        const fallbackRes = await options.onFallback(webReq, req, res);
        if (fallbackRes && !res.writableEnded) {
          await writeWebResponse(res, fallbackRes);
        }
        return;
      }
      res.statusCode = 404;
      res.setHeader("content-type", "text/plain; charset=utf-8");
      res.end("Not Found");
    } catch (err) {
      if (!res.writableEnded) {
        res.statusCode = 500;
        res.end(String(err));
      }
    }
  });

  const wss = new WebSocketServer({ noServer: true });
  server.on("upgrade", (req, socket, head) => {
    const upgradeReq = incomingMessageToRequest(req);
    const pathname = new URL(upgradeReq.url).pathname;
    if (pathname !== handler.wsPath) {
      socket.destroy();
      return;
    }
    const rejected = handler.verifyUpgradeRequest(upgradeReq);
    if (rejected) {
      socket.write("HTTP/1.1 403 Forbidden\r\nContent-Type: text/plain; charset=utf-8\r\nConnection: close\r\n\r\nForbidden");
      socket.destroy();
      return;
    }
    wss.handleUpgrade(req, socket, head, (ws) => {
      handler.createWsHandler(new NodeWsAdaptor(ws));
    });
  });

  if (options.port !== undefined) {
    server.listen(options.port, options.hostname ?? "127.0.0.1");
  }

  return {
    server,
    wss,
    close(): Promise<void> {
      return new Promise((resolve, reject) => {
        wss.close(() => {
          server.close((err) => (err ? reject(err) : resolve()));
        });
      });
    },
  };
}
