import { WsAdaptor } from "../../adaptor";
import { AsyncTaskCompletion, buildAssignAsyncSettledPatch } from "../../async";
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
  DEFAULT_MAX_WS_BINARY_MESSAGE_BYTES,
  DEFAULT_MAX_WS_MESSAGE_BYTES,
  PendingNavigation,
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
  DEFAULT_MAX_WS_BINARY_MESSAGE_BYTES,
  DEFAULT_MAX_WS_MESSAGE_BYTES,
  WsHandlerContext,
};
export type { PendingNavigation, WsHandlerConfig };

const wsTextDecoder = new TextDecoder();

export class WsHandler {
  #ws: WsAdaptor;
  #config: WsHandlerConfig;
  #ctx?: WsHandlerContext;
  #activeMsg: boolean = false;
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
        this.#config.onError?.(err);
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
    this.maybeDebug(JSON.stringify(msg));
    if (this.#activeMsg) {
      this.#msgQueue.push(msg);
      return;
    }
    this.#activeMsg = true;
    const send = this.send.bind(this);
    try {
      const event = msg[Phx.MsgIdx.event];
      const topic = msg[Phx.MsgIdx.topic];
      switch (event) {
        case "phx_join":
          if (topic.startsWith("lv:")) {
            const joined = await handleLiveViewJoin(msg, this.#config, {
              createSocket: (joinId, url) => this.newSocket(joinId, url),
              onContextCreated: (ctx) => {
                this.#ctx = ctx;
              },
              onSendInfo: this.handleSendInfo.bind(this),
              onPushEvent: this.handlePushEvent.bind(this),
              onAsyncComplete: this.handleAsyncComplete.bind(this),
              onComponentAsyncComplete: this.handleComponentAsyncComplete.bind(this),
              onReplacedEntries: this.cleanupUploadEntries.bind(this),
              send,
            });
            if (joined) {
              this.startHeartbeatMonitor();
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
            const payload = msg[Phx.MsgIdx.payload] as Phx.EventPayload;
            const result = await handleEvent(this.#ctx!, payload);
            if (this.#ctx!.pendingNav) {
              await finalizePendingNav(this.#ctx!, this.#config, msg, send);
              break;
            }
            let diff: Parts;
            if (result instanceof HtmlSafeString) {
              diff = await viewToDiff(this.#ctx!, this.#config, result);
            } else {
              diff = componentDiffToWire(this.#ctx!, result);
            }
            const replyPayload = this.#ctx!.consumeReply();
            if (replyPayload !== undefined) {
              diff = { ...diff, r: replyPayload };
            }
            this.send(Object.keys(diff).length > 0 ? PhxReply.diffReply(msg, diff) : PhxReply.okReply(msg, {}));
            cleanupPostReply(this.#ctx!);
          } catch (e) {
            console.error("error handling event", e);
          }
          break;
        case "info":
          try {
            const payload = msg[Phx.MsgIdx.payload] as AnyLiveInfo;
            await this.#ctx!.liveView.handleInfo(payload, this.#ctx!.socket);
            if (this.#ctx!.pendingNav) {
              await finalizePendingNav(this.#ctx!, this.#config, null, send);
              break;
            }
            const view = await this.#ctx!.liveView.render(this.#ctx!.socket.context, this.#ctx!.newMeta());
            const diff = await viewToDiff(this.#ctx!, this.#config, view);
            if (Object.keys(diff).length > 0) {
              this.send(PhxReply.diff(this.#ctx!.joinRef, this.#ctx!.joinId, diff));
            }
            cleanupPostReply(this.#ctx!);
          } catch (e) {
            /* istanbul ignore next */
            console.error(`Error sending internal info`, e);
          }
          break;
        case "async_result":
          try {
            if (!this.#ctx) break;
            const completion = msg[Phx.MsgIdx.payload] as AsyncTaskCompletion;
            if (completion.kind === "assign" && completion.keys) {
              const patch = buildAssignAsyncSettledPatch(
                this.#ctx.socket.context,
                completion.keys,
                completion.outcome
              );
              this.#ctx.socket.assign(patch);
            } else if (completion.kind === "start") {
              if (completion.onSettle) {
                await completion.onSettle(completion.outcome, this.#ctx.socket);
              } else if (this.#ctx.liveView.handleAsync) {
                await this.#ctx.liveView.handleAsync(completion.name, completion.outcome, this.#ctx.socket);
              } else {
                console.warn(`handleAsync not implemented in LiveView for async task "${completion.name}"`);
              }
            }
            if (this.#ctx.pendingNav) {
              await finalizePendingNav(this.#ctx, this.#config, null, send);
              break;
            }
            const view = await this.#ctx.liveView.render(this.#ctx.socket.context, this.#ctx.newMeta());
            const diff = await viewToDiff(this.#ctx, this.#config, view);
            if (Object.keys(diff).length > 0) {
              this.send(PhxReply.diff(this.#ctx.joinRef, this.#ctx.joinId, diff));
            }
            cleanupPostReply(this.#ctx);
          } catch (e) {
            /* istanbul ignore next */
            console.error(`Error handling async_result`, e);
          }
          break;
        case "component_async_result":
          try {
            if (!this.#ctx) break;
            const { cid, completion } = msg[Phx.MsgIdx.payload] as {
              cid: number;
              completion: AsyncTaskCompletion;
            };
            const result = await this.#ctx.components.handleAsyncCompletion(cid, completion);
            const diff = componentDiffToWire(this.#ctx, result);
            if (Object.keys(diff).length > 0) {
              this.send(PhxReply.diff(this.#ctx.joinRef, this.#ctx.joinId, diff));
            }
            cleanupPostReply(this.#ctx);
          } catch (e) {
            /* istanbul ignore next */
            console.error(`Error handling component_async_result`, e);
          }
          break;
        case "live_redirect":
          await handleLiveRedirectMessage(this.#ctx!, msg, send);
          break;
        case "live_patch":
          try {
            await handleLivePatchMessage(this.#ctx!, this.#config, msg, send);
          } catch (e) {
            /* istanbul ignore next */
            console.error("Error handling live_patch", e);
          }
          break;
        case "allow_upload":
          try {
            const payload = msg[Phx.MsgIdx.payload] as Phx.AllowUploadPayload;
            const result = await onAllowUpload(
              this.#ctx!,
              payload,
              this.#config.serDe,
              this.cleanupUploadEntries.bind(this)
            );
            const diff = await viewToDiff(this.#ctx!, this.#config, result.view);
            if (result.kind === "error") {
              this.send(PhxReply.allowUploadErrorReply(msg, diff, result.ref, result.error));
            } else {
              this.send(
                PhxReply.allowUploadReply(msg, diff, result.ref, result.configMeta, result.entries, result.errors)
              );
            }
            cleanupPostReply(this.#ctx!);
          } catch (e) {
            console.error("error handling allow_upload", e);
          }
          break;
        case "progress":
          try {
            const payload = msg[Phx.MsgIdx.payload] as Phx.ProgressUploadPayload;
            const view = await onProgressUpload(this.#ctx!, payload);
            const diff = await viewToDiff(this.#ctx!, this.#config, view);
            this.send(Object.keys(diff).length > 0 ? PhxReply.diffReply(msg, diff) : PhxReply.okReply(msg, {}));
            cleanupPostReply(this.#ctx!);
          } catch (e) {
            console.error("error handling progress", e);
          }
          break;
        case "chunk":
          try {
            const replies = await onUploadBinary(
              this.#ctx!,
              msg as Phx.Msg<Uint8Array | Buffer>,
              this.#config.fileSysAdaptor
            );
            for (const reply of replies) {
              this.send(reply);
            }
          } catch (e) {
            console.error("error handling chunk", e);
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
        this.handleMsg(nextMsg);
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
    this.#ctx!.pushEvents.push(event);
  }

  handleSendInfo(info: Info<AnyLiveInfo>) {
    if (!this.#ctx || this.#ws.isClosed()) {
      return;
    }
    const normalized = typeof info === "string" ? { type: info } : info;
    this.handleMsg([null, null, this.#ctx.joinId, "info", normalized] as Phx.Msg);
  }

  handleAsyncComplete(completion: AsyncTaskCompletion) {
    if (!this.#ctx) return;
    this.handleMsg([null, null, this.#ctx.joinId, "async_result", completion] as Phx.Msg);
  }

  handleComponentAsyncComplete(cid: number, completion: AsyncTaskCompletion) {
    if (!this.#ctx) return;
    this.handleMsg([null, null, this.#ctx.joinId, "component_async_result", { cid, completion }] as Phx.Msg);
  }

  private startHeartbeatMonitor(): void {
    this.#lastHB = Date.now();
    this.#hbInterval = setInterval(() => {
      // shutdown if we haven't received a heartbeat in 60 seconds
      if (this.#lastHB && Date.now() - this.#lastHB > 60000) {
        if (this.#hbInterval) {
          clearInterval(this.#hbInterval);
        }
        this.close();
      }
    }, 30000);
  }

  private async handleLeave(msg: Phx.Msg<unknown>, topic: string): Promise<void> {
    if (topic.startsWith("lvu:")) {
      try {
        if (this.#ctx) {
          const channel = this.#ctx.uploadChannels.get(topic);
          this.#ctx.uploadChannels.delete(topic);
          if (channel) {
            const config = Object.values(this.#ctx.uploadConfigs).find((c) => c.ref === channel.uploadRef);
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

    try {
      if (this.#hbInterval) {
        clearInterval(this.#hbInterval);
        this.#hbInterval = undefined;
      }
    } catch (e) {
      console.error("error stopping heartbeat", e);
    }

    try {
      if (this.#ctx) {
        const ctxToClose = this.#ctx;
        ctxToClose.asyncTasks.abortAll();
        ctxToClose.components.abortAllAsync();
        await this.cleanupAllUploadTempFiles(ctxToClose);
        ctxToClose.uploadChannels.clear();
        await ctxToClose.liveView.shutdown(ctxToClose.joinId, ctxToClose.socket.context);
        this.#ctx = undefined;
      }
    } catch (e) {
      console.error("error shutting down liveview:" + this.#ctx?.joinId, e);
    }

    try {
      for (const [subTopic, subId] of Object.entries(this.#subscriptionIds)) {
        await this.#config.pubSub.unsubscribe(subTopic, subId);
      }
      this.#subscriptionIds = {};
    } catch (e) {
      console.error("error unsubscribing from pubsub", e);
    }

    if (msg[Phx.MsgIdx.msgRef] !== null) {
      this.send(PhxReply.okReply(msg, {}));
    }
    this.maybeShutdown();
  }

  private async close() {
    // abort in-flight async tasks immediately upon socket close
    if (this.#ctx) {
      this.#ctx.asyncTasks.abortAll();
      this.#ctx.components.abortAllAsync();
    }
    const joinId = this.#ctx?.joinId ?? "unknown";
    this.handleMsg([null, null, joinId, "phx_leave", null]);
  }

  private maybeShutdown() {
    if (this.#ws.isClosed() && this.#ctx) {
      this.maybeDebug(`ws closed, shutting down liveview: ${this.#ctx?.joinId}`);
      this.close();
      return true;
    }
    return this.#ws.isClosed();
  }

  private maybeHandleError(err: any) {
    this.maybeShutdown();
    if (err && this.#config && this.#config.onError) {
      this.#config.onError(err);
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
        await this.#config.fileSysAdaptor.deleteTempFile?.(tempPath);
      }
    }
  }

  private async cleanupAllUploadTempFiles(ctx: WsHandlerContext): Promise<void> {
    for (const config of Object.values(ctx.uploadConfigs)) {
      for (const entry of config.entries) {
        const tempPath = entry.getTempFile();
        if (tempPath) {
          await this.#config.fileSysAdaptor.deleteTempFile?.(tempPath);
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
        this.#ctx!.pageTitle = newTitle;
      },
      pushEvent: this.handlePushEvent.bind(this),
      pushPatch: (path, params, replace) => {
        setPendingNav(this.#ctx, "live_patch", path, params, replace);
      },
      pushRedirect: (path, params, replace) => {
        setPendingNav(this.#ctx, "live_redirect", path, params, replace);
      },
      putFlash: async (key, value) => {
        await this.#config.flashAdaptor.putFlash(this.#ctx!.sessionData, key, value);
      },
      clearFlash: async (key?: string) => {
        await this.#ctx!.clearFlash(key);
      },
      getFlash: () => this.#ctx!.getFlashMap(),
      redirect: (to: string) => {
        if (this.#ctx) {
          this.#ctx.pendingNav = { type: "redirect", to };
        }
      },
      sendInfo: this.handleSendInfo.bind(this),
      sendUpdate: async (component, assigns) => {
        await this.#ctx!.components.sendUpdate(component, assigns);
      },
      subscribe: async (topic: string) => {
        if (Object.prototype.hasOwnProperty.call(this.#subscriptionIds, topic)) {
          return;
        }
        const subId = await this.#config.pubSub.subscribe<AnyLiveInfo | string>(topic, (rawInfo) => {
          if (!this.#ctx || this.#ws.isClosed()) {
            return;
          }
          const normalized = typeof rawInfo === "string" ? { type: rawInfo } : rawInfo;
          this.handleMsg([null, null, this.#ctx.joinId, "info", normalized] as Phx.Msg);
        });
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
