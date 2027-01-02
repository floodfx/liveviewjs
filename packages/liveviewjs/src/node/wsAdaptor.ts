import { WebSocket } from "ws";
import { WsAdaptor, WsCloseListener, WsMsgListener } from "../server";

/**
 * Node specific adaptor to enable the WsHandler to send messages back
 * to the client via WebSockets.
 */
export class NodeWsAdaptor implements WsAdaptor {
  #ws: WebSocket;
  constructor(ws: WebSocket) {
    this.#ws = ws;
  }
  subscribeToMessages(msgListener: WsMsgListener): void | Promise<void> {
    this.#ws.on("message", msgListener);
  }
  subscribeToClose(closeListener: WsCloseListener): void | Promise<void> {
    this.#ws.on("close", closeListener);
  }
  send(message: string, errorHandler?: (err: any) => void): void {
    this.#ws.send(message, errorHandler);
  }
  isClosed(): boolean {
    return this.#ws.readyState === WebSocket.CLOSED;
  }
  close(code?: number, reason?: string): void {
    this.#ws.close(code, reason);
  }
}
