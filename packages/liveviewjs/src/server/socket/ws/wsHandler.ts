import { WsAdaptor } from "../../adaptor";
import { applyStreamAsyncCompletion, AsyncTaskCompletion, buildAssignAsyncSettledPatch } from "../../async";
import { AnyLiveInfo, AnyLivePushEvent } from "../../live";
import { Phx } from "../../protocol/phx";
import { PhxReply } from "../../protocol/reply";
import { HtmlSafeString, Parts } from "../../templates";
import { UploadConfig, UploadEntry } from "../../upload";
import {
  ConsumeUploadedEntriesMeta,
  createConsumeUploadedEntriesMeta,
  Info,
  WsLiveViewSocket,
  WsSocketHost,
} from "../liveSocket";
import {
  DEFAULT_HEARTBEAT_TIMEOUT_MS,
  DEFAULT_MAX_WS_BINARY_MESSAGE_BYTES,
  DEFAULT_MAX_WS_MESSAGE_BYTES,
  PendingNavigation,
  WS_CLOSE_HEARTBEAT_TIMEOUT,
  WsHandlerConfig,
  WsHandlerContext,
} from "./wsContext";
import { handleEvent } from "./wsEventHandler";
import { handleLiveViewJoin } from "./wsJoin";
import {
  finalizePendingNav,
  handleLivePatchMessage,
  handleLiveRedirectMessage,
  setPendingNav,
} from "./wsNavigation";
import { cleanupPostReply, componentDiffToWire, viewToDiff } from "./wsRenderPipeline";
import { onAllowUpload, onJoinUpload, onProgressUpload, onUploadBinary } from "./wsUploadHandler";

export {
  DEFAULT_HEARTBEAT_TIMEOUT_MS,
  DEFAULT_MAX_WS_BINARY_MESSAGE_BYTES,
  DEFAULT_MAX_WS_MESSAGE_BYTES,
  WS_CLOSE_HEARTBEAT_TIMEOUT,
  WsHandlerContext,
};
export type { PendingNavigation, WsHandlerConfig };

const wsTextDecoder = new TextDecoder();

export class WsHandler {
  #ws: WsAdaptor;
  #config: WsHandlerConfig;
  #ctx?: WsHandlerContext;
  #activeMsg: boolean = false;
  #closing: boolean = false;
  #transportClosing: boolean = false;
  #msgQueue: Phx.Msg<unknown>[] = [];
  #subscriptionIds: { [key: string]: string } = {};
  #hbInterval?: ReturnType<typeof setInterval>;
  #lastHB?: number;

  constructor(ws: WsAdaptor, config: WsHandlerConfig) {
    this.#config = config;
    this.#ws = ws;
    this.#ws.subscribeToMessages(async (data: Uint8Array | Buffer, isBinary: boolean) => {
      const maxBytes = isBinary
        ? (this.#config.maxWsBinaryMessageBytes ?? DEFAULT_MAX_WS_BINARY_MESSAGE_BYTES)
        : (this.#config.maxWsMessageBytes ?? DEFAULT_MAX_WS_MESSAGE_BYTES);
      if (data.byteLength > maxBytes) {
        const err = new Error(
          `WebSocket ${isBinary ? "binary" : "text"} message exceeds limit of ${maxBytes} bytes`
        );
        this.maybeHandleError(err);
        return;
      }
      try {
        if (isBinary) {
          await this.handleMsg(Phx.parseBinary(data));
          return;
        }
        await this.handleMsg(Phx.parse(wsTextDecoder.decode(data)));
      } catch (e) {
        console.error("error parsing Phx message", e);
        this.maybeHandleError(e);
      }
    });
    this.#ws.subscribeToClose(() => this.close());
  }

  /**
   * Main entry point for handling messages from both the WebSocket and internal
   * LiveView callbacks. Serializes message processing via an internal queue so
   * state transitions occur strictly in order.
   */
  async handleMsg(msg: Phx.Msg<unknown>): Promise<void> {
    if (this.#config.debug) {
      this.maybeDebug(JSON.stringify(msg));
    }
    if (this.#activeMsg) {
      this.#msgQueue.push(msg);
      return;
    }
    this.#activeMsg = true;
    const send = this.send.bind(this);
    try {
      const event = msg[Phx.MsgIdx.event];
      const topic = msg[Phx.MsgIdx.topic];
      if (event !== "phx_leave") {
        if (this.#ws.isClosed() || this.#transportClosing) {
          return;
        }
        if (this.#closing && event !== "phx_join") {
          return;
        }
      }
      switch (event) {
        case "phx_join":
          if (topic.startsWith("lv:")) {
            if (this.#ctx) {
              await this.teardownActiveContext(true);
            }
            if (this.#ws.isClosed() || this.#transportClosing) {
              break;
            }
            this.#closing = false;
            try {
              const joined = await handleLiveViewJoin(msg, this.#config, {
                createSocket: (joinId, url) => this.newSocket(joinId, url),
                onContextCreated: (ctx) => {
                  ctx.components.setUploadSupport(
                    this.#config.fileSysAdaptor,
                    this.closeUploadChannel.bind(this)
                  );
                  this.#ctx = ctx;
                },
                onSendInfo: this.handleSendInfo.bind(this),
                onPushEvent: this.handlePushEvent.bind(this),
                onAsyncComplete: this.handleAsyncComplete.bind(this),
                onComponentAsyncComplete: this.handleComponentAsyncComplete.bind(this),
                onReplacedEntries: this.cleanupUploadEntries.bind(this),
                send,
              });
              if (joined && !this.#ws.isClosed()) {
                this.startHeartbeatMonitor();
              }
            } catch (e) {
              console.error("error handling phx_join", e);
              await this.teardownActiveContext(false);
              this.maybeHandleError(e);
              if (msg[Phx.MsgIdx.msgRef] !== null && !this.#ws.isClosed()) {
                this.send(PhxReply.errorReply(msg, { reason: "join_error" }));
              }
            }
          } else if (topic.startsWith("lvu:")) {
            const reply = await onJoinUpload(
              this.#ctx,
              msg as Phx.Msg<Phx.JoinUploadPayload>,
              this.#config.serDe
            );
            this.send(reply);
          } else {
            // istanbul ignore next
            throw new Error(`Unknown phx_join prefix: ${topic}`);
          }
          break;
        case "event":
          try {
            if (!this.#ctx) {
              if (msg[Phx.MsgIdx.msgRef] !== null && !this.#ws.isClosed()) {
                this.send(PhxReply.errorReply(msg, { reason: "unjoined" }));
              }
              break;
            }
            const ctx = this.#ctx;
            const payload = msg[Phx.MsgIdx.payload] as Phx.EventPayload;
            const result = await handleEvent(ctx, payload);
            if (!this.#ctx || this.#ctx !== ctx || this.#ws.isClosed() || this.#closing) {
              break;
            }
            if (ctx.pendingNav) {
              await finalizePendingNav(ctx, this.#config, msg, send);
              break;
            }
            let diff: Parts;
            if (result instanceof HtmlSafeString) {
              diff = await viewToDiff(ctx, this.#config, result);
            } else {
              diff = componentDiffToWire(ctx, result);
            }
            const replyPayload = ctx.consumeReply();
            if (replyPayload !== undefined) {
              diff = { ...diff, r: replyPayload };
            }
            this.send(Object.keys(diff).length > 0 ? PhxReply.diffReply(msg, diff) : PhxReply.okReply(msg, {}));
            cleanupPostReply(ctx);
          } catch (e) {
            this.resetTransientCtxState();
            console.error("error handling event", e);
            this.maybeHandleError(e);
            if (msg[Phx.MsgIdx.msgRef] !== null && !this.#ws.isClosed()) {
              this.send(PhxReply.errorReply(msg, { reason: "error" }));
            }
          }
          break;
        case "info":
          try {
            if (!this.#ctx || !this.matchesActiveContext(msg)) {
              break;
            }
            const ctx = this.#ctx;
            const payload = msg[Phx.MsgIdx.payload] as AnyLiveInfo;
            await ctx.liveView.handleInfo(payload, ctx.socket);
            if (!this.#ctx || this.#ctx !== ctx || this.#ws.isClosed() || this.#closing) {
              break;
            }
            if (ctx.pendingNav) {
              await finalizePendingNav(ctx, this.#config, null, send);
              break;
            }
            const view = await ctx.liveView.render(ctx.socket.context, ctx.newMeta());
            if (!this.#ctx || this.#ctx !== ctx || this.#ws.isClosed() || this.#closing) {
              break;
            }
            const diff = await viewToDiff(ctx, this.#config, view);
            if (Object.keys(diff).length > 0) {
              this.send(PhxReply.diff(ctx.joinRef, ctx.joinId, diff));
            }
            cleanupPostReply(ctx);
          } catch (e) {
            this.resetTransientCtxState();
            /* istanbul ignore next */
            console.error(`Error sending internal info`, e);
            this.maybeHandleError(e);
            this.sendPhxError(this.#ctx?.joinRef ?? msg[Phx.MsgIdx.joinRef], this.#ctx?.joinId ?? topic);
          }
          break;
        case "async_result":
          try {
            if (!this.#ctx || !this.matchesActiveContext(msg)) break;
            const ctx = this.#ctx;
            const completion = msg[Phx.MsgIdx.payload] as AsyncTaskCompletion;
            if (completion.kind === "assign" && completion.keys) {
              const patch = buildAssignAsyncSettledPatch(
                ctx.socket.context,
                completion.keys,
                completion.outcome
              );
              ctx.socket.assign(patch);
            } else if (completion.kind === "stream") {
              await applyStreamAsyncCompletion(ctx.socket, completion);
            } else if (completion.kind === "start") {
              if (completion.onSettle) {
                await completion.onSettle(completion.outcome, ctx.socket);
              } else if (ctx.liveView.handleAsync) {
                await ctx.liveView.handleAsync(completion.name, completion.outcome, ctx.socket);
              } else {
                console.warn(`handleAsync not implemented in LiveView for async task "${completion.name}"`);
              }
            }
            if (!this.#ctx || this.#ctx !== ctx || this.#ws.isClosed() || this.#closing) break;
            if (ctx.pendingNav) {
              await finalizePendingNav(ctx, this.#config, null, send);
              break;
            }
            const view = await ctx.liveView.render(ctx.socket.context, ctx.newMeta());
            if (!this.#ctx || this.#ctx !== ctx || this.#ws.isClosed() || this.#closing) break;
            const diff = await viewToDiff(ctx, this.#config, view);
            if (Object.keys(diff).length > 0) {
              this.send(PhxReply.diff(ctx.joinRef, ctx.joinId, diff));
            }
            cleanupPostReply(ctx);
          } catch (e) {
            this.resetTransientCtxState();
            /* istanbul ignore next */
            console.error(`Error handling async_result`, e);
            this.maybeHandleError(e);
            this.sendPhxError(this.#ctx?.joinRef ?? msg[Phx.MsgIdx.joinRef], this.#ctx?.joinId ?? topic);
          }
          break;
        case "component_async_result":
          try {
            if (!this.#ctx || !this.matchesActiveContext(msg)) break;
            const ctx = this.#ctx;
            const { cid, completion } = msg[Phx.MsgIdx.payload] as {
              cid: number;
              completion: AsyncTaskCompletion;
            };
            const result = await ctx.components.handleAsyncCompletion(cid, completion);
            if (!this.#ctx || this.#ctx !== ctx || this.#ws.isClosed() || this.#closing) break;
            const diff = componentDiffToWire(ctx, result);
            if (Object.keys(diff).length > 0) {
              this.send(PhxReply.diff(ctx.joinRef, ctx.joinId, diff));
            }
            cleanupPostReply(ctx);
          } catch (e) {
            this.resetTransientCtxState();
            /* istanbul ignore next */
            console.error(`Error handling component_async_result`, e);
            this.maybeHandleError(e);
            this.sendPhxError(this.#ctx?.joinRef ?? msg[Phx.MsgIdx.joinRef], this.#ctx?.joinId ?? topic);
          }
          break;
        case "live_redirect":
          try {
            if (!this.#ctx) {
              break;
            }
            await handleLiveRedirectMessage(this.#ctx, msg, send);
          } catch (e) {
            this.resetTransientCtxState();
            console.error("Error handling live_redirect", e);
            this.maybeHandleError(e);
            if (msg[Phx.MsgIdx.msgRef] !== null && !this.#ws.isClosed()) {
              this.send(PhxReply.errorReply(msg, { reason: "error" }));
            } else {
              this.sendPhxError(this.#ctx?.joinRef ?? msg[Phx.MsgIdx.joinRef], this.#ctx?.joinId ?? topic);
            }
          }
          break;
        case "live_patch":
          try {
            if (!this.#ctx) {
              if (msg[Phx.MsgIdx.msgRef] !== null && !this.#ws.isClosed()) {
                this.send(PhxReply.errorReply(msg, { reason: "unjoined" }));
              }
              break;
            }
            await handleLivePatchMessage(this.#ctx, this.#config, msg, send);
          } catch (e) {
            this.resetTransientCtxState();
            /* istanbul ignore next */
            console.error("Error handling live_patch", e);
            this.maybeHandleError(e);
            if (msg[Phx.MsgIdx.msgRef] !== null && !this.#ws.isClosed()) {
              this.send(PhxReply.errorReply(msg, { reason: "error" }));
            } else {
              this.sendPhxError(this.#ctx?.joinRef ?? msg[Phx.MsgIdx.joinRef], this.#ctx?.joinId ?? topic);
            }
          }
          break;
        case "allow_upload":
          try {
            if (!this.#ctx) {
              if (msg[Phx.MsgIdx.msgRef] !== null && !this.#ws.isClosed()) {
                this.send(PhxReply.errorReply(msg, { reason: "unjoined" }));
              }
              break;
            }
            const ctx = this.#ctx;
            const payload = msg[Phx.MsgIdx.payload] as Phx.AllowUploadPayload;
            const result = await onAllowUpload(
              ctx,
              payload,
              this.#config.serDe,
              this.cleanupUploadEntries.bind(this)
            );
            if (!this.#ctx || this.#ctx !== ctx || this.#ws.isClosed() || this.#closing) {
              break;
            }
            const diff =
              result.view instanceof HtmlSafeString
                ? await viewToDiff(ctx, this.#config, result.view)
                : componentDiffToWire(ctx, result.view);
            if (result.kind === "error") {
              this.send(PhxReply.allowUploadErrorReply(msg, diff, result.ref, result.error));
            } else {
              this.send(
                PhxReply.allowUploadReply(msg, diff, result.ref, result.configMeta, result.entries, result.errors)
              );
            }
            cleanupPostReply(ctx);
          } catch (e) {
            this.resetTransientCtxState();
            console.error("error handling allow_upload", e);
            this.maybeHandleError(e);
            if (msg[Phx.MsgIdx.msgRef] !== null && !this.#ws.isClosed()) {
              this.send(PhxReply.errorReply(msg, { reason: "error" }));
            }
          }
          break;
        case "progress":
          try {
            if (!this.#ctx) {
              if (msg[Phx.MsgIdx.msgRef] !== null && !this.#ws.isClosed()) {
                this.send(PhxReply.errorReply(msg, { reason: "unjoined" }));
              }
              break;
            }
            const ctx = this.#ctx;
            const payload = msg[Phx.MsgIdx.payload] as Phx.ProgressUploadPayload;
            const view = await onProgressUpload(ctx, payload);
            if (!this.#ctx || this.#ctx !== ctx || this.#ws.isClosed() || this.#closing) {
              break;
            }
            const diff =
              view instanceof HtmlSafeString
                ? await viewToDiff(ctx, this.#config, view)
                : componentDiffToWire(ctx, view);
            this.send(Object.keys(diff).length > 0 ? PhxReply.diffReply(msg, diff) : PhxReply.okReply(msg, {}));
            cleanupPostReply(ctx);
          } catch (e) {
            this.resetTransientCtxState();
            console.error("error handling progress", e);
            this.maybeHandleError(e);
            if (msg[Phx.MsgIdx.msgRef] !== null && !this.#ws.isClosed()) {
              this.send(PhxReply.errorReply(msg, { reason: "error" }));
            }
          }
          break;
        case "chunk":
          try {
            const replies = await onUploadBinary(
              this.#ctx,
              msg as Phx.Msg<Uint8Array | Buffer>,
              this.#config.fileSysAdaptor
            );
            for (const reply of replies) {
              this.send(reply);
            }
          } catch (e) {
            console.error("error handling chunk", e);
            this.maybeHandleError(e);
            if (msg[Phx.MsgIdx.msgRef] !== null && !this.#ws.isClosed()) {
              const replyMsg: Phx.Msg = [msg[0], msg[1], msg[2], msg[3], {}];
              this.send(PhxReply.errorReply(replyMsg, { reason: "error" }));
            }
          }
          break;
        case "cids_will_destroy": {
          const payload = msg[Phx.MsgIdx.payload] as { cids?: number[] } | undefined;
          if (this.#ctx && Array.isArray(payload?.cids)) {
            this.#ctx.components.destroyCids(payload.cids);
          }
          this.send(PhxReply.okReply(msg, {}));
          break;
        }
        case "cids_destroyed": {
          const payload = msg[Phx.MsgIdx.payload] as { cids?: number[] } | undefined;
          const cids = Array.isArray(payload?.cids) ? payload.cids : [];
          if (this.#ctx && cids.length > 0) {
            this.#ctx.components.destroyCids(cids);
          }
          this.send(PhxReply.okReply(msg, { cids }));
          break;
        }
        case "heartbeat":
          if (this.#closing || this.#transportClosing) {
            break;
          }
          this.#lastHB = Date.now();
          this.send(PhxReply.heartbeat(msg));
          break;
        case "phx_leave":
          await this.handleLeave(msg, topic);
          break;
        default:
          throw new Error(`unexpected phx protocol event ${event}`);
      }
    } catch (e) {
      this.maybeHandleError(e);
    } finally {
      this.#activeMsg = false;
      const nextMsg = this.#msgQueue.shift();
      if (nextMsg) {
        void this.handleMsg(nextMsg);
      }
    }
  }

  send(reply: PhxReply.Reply) {
    try {
      const shutdown = this.maybeShutdown();
      if (!shutdown) {
        this.#ws.send(PhxReply.serialize(reply), this.maybeHandleError.bind(this));
      }
    } catch (e) {
      this.maybeHandleError(e);
    }
  }

  handlePushEvent(event: AnyLivePushEvent) {
    if (!this.#ctx) return;
    this.#ctx.pushEvents.push(event);
  }

  handleSendInfo(info: Info<AnyLiveInfo>) {
    if (!this.#ctx || this.#ws.isClosed() || this.#closing) {
      return;
    }
    const normalized = typeof info === "string" ? { type: info } : info;
    void this.handleMsg([this.#ctx.joinRef, null, this.#ctx.joinId, "info", normalized] as Phx.Msg);
  }

  handleAsyncComplete(completion: AsyncTaskCompletion) {
    if (!this.#ctx || this.#ws.isClosed() || this.#closing) return;
    void this.handleMsg([this.#ctx.joinRef, null, this.#ctx.joinId, "async_result", completion] as Phx.Msg);
  }

  handleComponentAsyncComplete(cid: number, completion: AsyncTaskCompletion) {
    if (!this.#ctx || this.#ws.isClosed() || this.#closing) return;
    void this.handleMsg([
      this.#ctx.joinRef,
      null,
      this.#ctx.joinId,
      "component_async_result",
      { cid, completion },
    ] as Phx.Msg);
  }

  private matchesActiveContext(msg: Phx.Msg<unknown>): boolean {
    if (!this.#ctx) {
      return false;
    }
    const topic = msg[Phx.MsgIdx.topic];
    const joinRef = msg[Phx.MsgIdx.joinRef];
    if (topic !== this.#ctx.joinId) {
      return false;
    }
    if (joinRef !== null && joinRef !== this.#ctx.joinRef) {
      return false;
    }
    return true;
  }

  private resetTransientCtxState(): void {
    if (!this.#ctx) {
      return;
    }
    this.#ctx.pendingNav = undefined;
    this.#ctx.consumeReply();
    this.#ctx.pushEvents = [];
  }

  private sendPhxError(joinRef: string | null, topic: string): void {
    try {
      const shutdown = this.maybeShutdown();
      if (!shutdown) {
        this.#ws.send(JSON.stringify([joinRef, null, topic, "phx_error", {}]), this.maybeHandleError.bind(this));
      }
    } catch (e) {
      this.maybeHandleError(e);
    }
  }

  private startHeartbeatMonitor(): void {
    this.stopHeartbeatMonitor();
    const timeoutMs = this.#config.heartbeatTimeoutMs ?? DEFAULT_HEARTBEAT_TIMEOUT_MS;
    if (timeoutMs === false || !Number.isFinite(timeoutMs) || timeoutMs <= 0) {
      return;
    }
    const checkIntervalMs = Math.min(30_000, Math.max(10, Math.floor(timeoutMs / 2)));
    this.#lastHB = Date.now();
    this.#hbInterval = setInterval(() => {
      if (!this.#ctx || this.#closing || this.#ws.isClosed()) {
        this.stopHeartbeatMonitor();
        return;
      }
      // shutdown and close the transport if we haven't received a heartbeat within timeoutMs
      if (this.#lastHB !== undefined && Date.now() - this.#lastHB > timeoutMs) {
        this.stopHeartbeatMonitor();
        void this.close({
          code: WS_CLOSE_HEARTBEAT_TIMEOUT,
          reason: "heartbeat timeout",
        });
      }
    }, checkIntervalMs);
    if (typeof this.#hbInterval === "object" && this.#hbInterval !== null && "unref" in this.#hbInterval) {
      (this.#hbInterval as { unref?: () => void }).unref?.();
    }
  }

  private stopHeartbeatMonitor(): void {
    if (this.#hbInterval) {
      clearInterval(this.#hbInterval);
      this.#hbInterval = undefined;
    }
  }

  private async unsubscribeAll(): Promise<void> {
    const entries = Object.entries(this.#subscriptionIds);
    this.#subscriptionIds = {};
    for (const [subTopic, subId] of entries) {
      try {
        await this.#config.pubSub.unsubscribe(subTopic, subId);
      } catch (e) {
        console.error("error unsubscribing from pubsub", e);
      }
    }
  }

  private async teardownActiveContext(runShutdown: boolean): Promise<void> {
    try {
      this.stopHeartbeatMonitor();
    } catch (e) {
      console.error("error stopping heartbeat", e);
    }

    const ctxToClose = this.#ctx;
    this.#ctx = undefined;

    if (ctxToClose) {
      // Drop queued internal messages belonging to the context being torn down
      this.#msgQueue = this.#msgQueue.filter((queued) => {
        const queuedEvent = queued[Phx.MsgIdx.event];
        if (
          queuedEvent === "info" ||
          queuedEvent === "async_result" ||
          queuedEvent === "component_async_result"
        ) {
          const sameTopic = queued[Phx.MsgIdx.topic] === ctxToClose.joinId;
          const sameRef =
            queued[Phx.MsgIdx.joinRef] === null || queued[Phx.MsgIdx.joinRef] === ctxToClose.joinRef;
          return !(sameTopic && sameRef);
        }
        return true;
      });

      ctxToClose.asyncTasks.abortAll();
      ctxToClose.components.abortAllAsync();
      await this.cleanupAllUploadTempFiles(ctxToClose);
      ctxToClose.uploadChannels.clear();
      if (runShutdown) {
        try {
          await ctxToClose.liveView.shutdown(ctxToClose.joinId, ctxToClose.socket.context);
        } catch (e) {
          console.error("error shutting down liveview:" + ctxToClose.joinId, e);
          this.maybeHandleError(e);
        }
      }
    }

    await this.unsubscribeAll();
  }

  private async handleLeave(msg: Phx.Msg<unknown>, topic: string): Promise<void> {
    if (topic.startsWith("lvu:")) {
      try {
        if (this.#ctx) {
          const channel = this.#ctx.uploadChannels.get(topic);
          this.#ctx.uploadChannels.delete(topic);
          if (channel) {
            const config = this.#ctx.findUploadConfig(channel.uploadRef)?.config;
            const entry = config?.entries.find((e) => e.ref === channel.entryRef);
            if (entry && (entry.cancelled || !entry.done)) {
              const tempPath = entry.getTempFile();
              if (tempPath) {
                await this.#config.fileSysAdaptor.deleteTempFile?.(tempPath);
              }
            }
          }
        }
      } catch (e) {
        console.error("error cleaning up upload channel on phx_leave", e);
      }
      if (msg[Phx.MsgIdx.msgRef] !== null) {
        this.send(PhxReply.okReply(msg, {}));
      }
      return;
    }

    await this.teardownActiveContext(true);

    if (msg[Phx.MsgIdx.msgRef] !== null && !this.#closing && !this.#transportClosing) {
      this.send(PhxReply.okReply(msg, {}));
    }
    this.maybeShutdown();
  }

  private async close(closeTransport?: { code: number; reason: string }) {
    this.stopHeartbeatMonitor();
    // abort in-flight async tasks immediately upon socket close
    if (this.#ctx) {
      this.#ctx.asyncTasks.abortAll();
      this.#ctx.components.abortAllAsync();
    }
    if (this.#closing) {
      return;
    }
    const ctx = this.#ctx;
    const joinId = ctx?.joinId ?? "unknown";
    const shouldNotifyClient = Boolean(closeTransport) && !this.#ws.isClosed();
    const canCloseTransport =
      shouldNotifyClient && typeof this.#ws.close === "function";

    if (shouldNotifyClient && !canCloseTransport && ctx) {
      // Custom WsAdaptor lacks close(): signal phx_error before marking #closing so
      // Phoenix channels transition to errored and rejoin instead of hitting a zombie socket.
      this.sendPhxError(ctx.joinRef, ctx.joinId);
    }

    this.#closing = true;
    if (canCloseTransport) {
      this.#transportClosing = true;
      try {
        this.#ws.close!(closeTransport!.code, closeTransport!.reason);
      } catch (e) {
        this.maybeHandleError(e);
      }
    }

    void this.handleMsg([null, null, joinId, "phx_leave", null]);
  }

  private maybeShutdown() {
    if (this.#ws.isClosed() && this.#ctx) {
      this.maybeDebug(`ws closed, shutting down liveview: ${this.#ctx?.joinId}`);
      void this.close();
      return true;
    }
    return this.#ws.isClosed();
  }

  private maybeHandleError(err: any) {
    this.maybeShutdown();
    if (err && this.#config && this.#config.onError) {
      try {
        this.#config.onError(err);
      } catch (onErr) {
        console.error("error in onError callback", onErr);
      }
    }
  }

  private maybeDebug(msg: string) {
    if (this.#config.debug) {
      try {
        this.#config.debug(msg);
      } catch (e) {
        console.error("error debugging message", e);
      }
    }
  }

  private closeUploadChannel(entryRef: string): void {
    const topic = `lvu:${entryRef}`;
    const channel = this.#ctx?.uploadChannels.get(topic);
    if (channel) {
      this.#ctx?.uploadChannels.delete(topic);
      this.send(PhxReply.close(channel.joinRef, channel.joinMsgRef, topic));
    }
  }

  private async cleanupUploadEntries(entries: UploadEntry[]): Promise<void> {
    for (const entry of entries) {
      this.closeUploadChannel(entry.ref);
      const tempPath = entry.getTempFile();
      if (tempPath) {
        try {
          await this.#config.fileSysAdaptor.deleteTempFile?.(tempPath);
        } catch (e) {
          console.error("error deleting replaced upload temp file", e);
        }
      }
    }
  }

  private async cleanupAllUploadTempFiles(ctx: WsHandlerContext): Promise<void> {
    const configs = [...Object.values(ctx.uploadConfigs), ...ctx.components.allUploadConfigs()];
    for (const config of configs) {
      for (const entry of config.entries) {
        const tempPath = entry.getTempFile();
        if (tempPath) {
          try {
            await this.#config.fileSysAdaptor.deleteTempFile?.(tempPath);
          } catch (e) {
            console.error("error deleting upload temp file", e);
          }
        }
      }
    }
  }

  private newSocket(joinId: string, url: URL): WsLiveViewSocket {
    return new WsLiveViewSocket(joinId, url, this.createSocketHost());
  }

  private createSocketHost(): WsSocketHost {
    return {
      pageTitle: (newTitle: string) => {
        if (this.#ctx) {
          this.#ctx.pageTitle = newTitle;
        }
      },
      pushEvent: this.handlePushEvent.bind(this),
      pushPatch: (path, params, replace) => {
        setPendingNav(this.#ctx, "live_patch", path, params, replace);
      },
      pushRedirect: (path, params, replace) => {
        setPendingNav(this.#ctx, "live_redirect", path, params, replace);
      },
      putFlash: async (key, value) => {
        if (!this.#ctx) return;
        await this.#config.flashAdaptor.putFlash(this.#ctx.sessionData, key, value);
      },
      clearFlash: async (key?: string) => {
        if (!this.#ctx) return;
        await this.#ctx.clearFlash(key);
      },
      getFlash: () => this.#ctx?.getFlashMap() ?? {},
      redirect: (to: string) => {
        if (this.#ctx) {
          this.#ctx.pendingNav = { type: "redirect", to };
        }
      },
      sendInfo: this.handleSendInfo.bind(this),
      sendUpdate: async (component, assigns) => {
        if (!this.#ctx) return;
        await this.#ctx.components.sendUpdate(component, assigns);
      },
      subscribe: async (topic: string) => {
        const ctx = this.#ctx;
        if (!ctx || this.#ws.isClosed()) {
          return;
        }
        if (Object.prototype.hasOwnProperty.call(this.#subscriptionIds, topic)) {
          return;
        }
        const subId = await this.#config.pubSub.subscribe<AnyLiveInfo | string>(topic, (rawInfo) => {
          if (!this.#ctx || this.#ctx !== ctx || this.#ws.isClosed()) {
            return;
          }
          const normalized = typeof rawInfo === "string" ? { type: rawInfo } : rawInfo;
          void this.handleMsg([this.#ctx.joinRef, null, this.#ctx.joinId, "info", normalized] as Phx.Msg);
        });
        if (!this.#ctx || this.#ctx !== ctx || this.#ws.isClosed()) {
          await this.#config.pubSub.unsubscribe(topic, subId);
          return;
        }
        this.#subscriptionIds[topic] = subId;
      },
      unsubscribe: async (topic: string) => {
        const subId = this.#subscriptionIds[topic];
        if (!subId) {
          return;
        }
        delete this.#subscriptionIds[topic];
        await this.#config.pubSub.unsubscribe(topic, subId);
      },
      allowUpload: (name, options) => {
        this.#ctx!.uploadConfigs[name] = new UploadConfig(name, options);
      },
      cancelUpload: async (configName, ref) => {
        const uploadConfig = this.#ctx!.uploadConfigs[configName];
        if (uploadConfig) {
          const removed = uploadConfig.removeEntry(ref);
          this.closeUploadChannel(ref);
          const tempPath = removed?.getTempFile();
          if (tempPath) {
            await this.#config.fileSysAdaptor.deleteTempFile?.(tempPath);
          }
        } else {
          // istanbul ignore next
          console.warn(`Upload config ${configName} not found for cancelUpload`);
        }
      },
      consumeUploadedEntries: async <T>(
        configName: string,
        fn: (meta: ConsumeUploadedEntriesMeta, entry: UploadEntry) => Promise<T>
      ) => {
        const uploadConfig = this.#ctx!.uploadConfigs[configName];
        if (uploadConfig) {
          const inProgress = uploadConfig.entries.some((entry) => !entry.done);
          if (inProgress) {
            throw new Error("Cannot consume entries while uploads are still in progress");
          }
          const entries = uploadConfig.consumeEntries();
          return await Promise.all(
            entries.map(async (entry) => {
              const tempPath = entry.getTempFile();
              try {
                return await fn(createConsumeUploadedEntriesMeta(entry, this.#config.fileSysAdaptor), entry);
              } finally {
                this.closeUploadChannel(entry.ref);
                if (tempPath) {
                  await this.#config.fileSysAdaptor.deleteTempFile?.(tempPath);
                }
              }
            })
          );
        }
        console.warn(`Upload config ${configName} not found for consumeUploadedEntries`);
        return [];
      },
      uploadedEntries: async (configName) => {
        const completed: UploadEntry[] = [];
        const inProgress: UploadEntry[] = [];
        const uploadConfig = this.#ctx!.uploadConfigs[configName];
        if (uploadConfig) {
          uploadConfig.entries.forEach((entry) => {
            if (entry.done) {
              completed.push(entry);
            } else {
              inProgress.push(entry);
            }
          });
        } else {
          // istanbul ignore next
          console.warn(`Upload config ${configName} not found for uploadedEntries`);
        }
        return {
          completed,
          inProgress,
        };
      },
    };
  }
}
