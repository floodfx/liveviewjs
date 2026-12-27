import { Buffer } from "node:buffer";
import type { WsAdaptor, WsCloseListener, WsMsgListener } from "liveviewjs";
import { createWsHandler, handleHttpRequest } from "./webTarget";

interface WorkerdWebSocket {
  accept(): void;
  send(message: string | ArrayBuffer | ArrayBufferView): void;
  addEventListener(type: "message", listener: (event: { data: string | ArrayBuffer | ArrayBufferView | Blob }) => void): void;
  addEventListener(type: "close" | "error", listener: () => void): void;
}

declare class WebSocketPair {
  0: WorkerdWebSocket;
  1: WorkerdWebSocket;
}

class WorkerdWebSocketAdaptor implements WsAdaptor {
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
}

async function handleWorkerdFetch(req: Request): Promise<Response> {
  const url = new URL(req.url);
  if (url.pathname === "/live/websocket" && req.headers.get("upgrade")?.toLowerCase() === "websocket") {
    const pair = new WebSocketPair();
    const client = pair[0];
    const server = pair[1];
    server.accept();
    createWsHandler(new WorkerdWebSocketAdaptor(server));
    return new Response(null, { status: 101, webSocket: client } as ResponseInit);
  }
  return handleHttpRequest(req);
}

interface DurableObjectStub {
  fetch(req: Request): Promise<Response>;
}

interface DurableObjectNamespace {
  idFromName(name: string): unknown;
  get(id: unknown): DurableObjectStub;
}

export class OracleRoom {
  async fetch(req: Request): Promise<Response> {
    return handleWorkerdFetch(req);
  }
}

export default {
  async fetch(req: Request, env?: { ORACLE_ROOM?: DurableObjectNamespace }): Promise<Response> {
    if (env?.ORACLE_ROOM) {
      const stub = env.ORACLE_ROOM.get(env.ORACLE_ROOM.idFromName("oracle"));
      return stub.fetch(req);
    }
    return handleWorkerdFetch(req);
  },
};
