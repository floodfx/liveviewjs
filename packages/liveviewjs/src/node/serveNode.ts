import http, { IncomingMessage, Server, ServerResponse } from "node:http";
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
  const host = req.headers.host ?? "localhost";
  const url = `http://${host}${req.url ?? "/"}`;
  const headers = new Headers();
  for (const [key, value] of Object.entries(req.headers)) {
    if (value === undefined) continue;
    if (Array.isArray(value)) {
      for (const item of value) headers.append(key, item);
    } else {
      headers.set(key, value);
    }
  }
  return new Request(url, {
    method: req.method ?? "GET",
    headers,
  });
}

async function writeWebResponse(res: ServerResponse, webRes: Response): Promise<void> {
  res.statusCode = webRes.status;
  webRes.headers.forEach((value, key) => {
    res.setHeader(key, value);
  });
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
    const pathname = new URL(req.url ?? "/", `http://${req.headers.host ?? "localhost"}`).pathname;
    if (pathname !== handler.wsPath) {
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
