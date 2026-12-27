import { FileSystemAdaptor, FlashAdaptor, SerDe, WsAdaptor } from "../../adaptor";
import {
  AsyncTaskCompletion,
  AsyncTaskManager,
  buildAssignAsyncSettledPatch,
} from "../../async";
import {
  AnyLiveContext,
  AnyLiveInfo,
  AnyLivePushEvent,
  applyLayouts,
  LayoutComponent,
  LiveComponent,
  LiveContext,
  LiveView,
  LiveViewMeta,
  LiveViewRouterInput,
  LiveViewTemplate,
  LiveViewWrapperTemplate,
  matchRoute,
  PathParams,
} from "../../live";
import { Phx } from "../../protocol/phx";
import { PhxReply } from "../../protocol/reply";
import { PubSub } from "../../pubsub";
import { SessionData } from "../../session";
import {
  deepDiff,
  encodeTemplateStatics,
  HtmlSafeString,
  Parts,
  preserveEmptyComprehensions,
  safe,
  stripStreamPayloadsForStorage,
} from "../../templates";
import { UploadConfig, UploadEntry } from "../../upload";
import {
  computeStaticChanged,
  ConsumeUploadedEntriesMeta,
  createConsumeUploadedEntriesMeta,
  Info,
  StaticAssetManifest,
  WsLiveViewSocket,
} from "../liveSocket";
import { PhxJoinPayload } from "../types";
import { handleEvent } from "./wsEventHandler";
import { LiveComponentsContext } from "./wsLiveComponents";
import {
  onAllowUpload,
  onJoinUpload,
  onProgressUpload,
  onUploadBinary,
  UploadChannelState,
} from "./wsUploadHandler";

export const DEFAULT_MAX_WS_MESSAGE_BYTES = 256 * 1024;
export const DEFAULT_MAX_WS_BINARY_MESSAGE_BYTES = 10 * 1024 * 1024;

const wsTextDecoder = new TextDecoder();

export interface WsHandlerConfig {
  serDe: SerDe;
  router: LiveViewRouterInput;
  fileSysAdaptor: FileSystemAdaptor;
  wrapperTemplate?: LiveViewWrapperTemplate;
  flashAdaptor: FlashAdaptor;
  pubSub: PubSub;
  liveViewVersion?: string;
  staticManifest?: StaticAssetManifest;
  maxWsMessageBytes?: number;
  maxWsBinaryMessageBytes?: number;
  onError?: (err: any) => void;
  debug?(msg: string): void;
}

export type PendingNavigation =
  | { type: "live_patch"; to: string; kind: "push" | "replace" }
  | { type: "live_redirect"; to: string; kind: "push" | "replace" }
  | { type: "redirect"; to: string };

export class WsHandlerContext {
  #liveView: LiveView;
  #socket: WsLiveViewSocket;
  #joinId: string;
  #joinRef: string | null;
  #csrfToken: string;
  #pageTitle?: string;
  #pageTitleChanged: boolean = false;
  #flash: FlashAdaptor;
  #sessionData: SessionData;
  components: LiveComponentsContext;
  asyncTasks: AsyncTaskManager;
  url: URL;
  routeParams: PathParams = {};
  routeLayouts: readonly LayoutComponent[] = [];
  pendingNav?: PendingNavigation;
  pendingReply?: Record<string, unknown>;
  pushEvents: AnyLivePushEvent[] = [];
  activeUploadRef: string | null = null;
  uploadConfigs: { [key: string]: UploadConfig } = {};
  uploadChannels: Map<string, UploadChannelState> = new Map();
  onReplacedEntries?: (entries: UploadEntry[]) => Promise<void>;
  parts: Parts = {};

  constructor(
    liveView: LiveView,
    socket: WsLiveViewSocket,
    joinId: string,
    joinRef: string | null,
    csrfToken: string,
    url: URL,
    sessionData: SessionData,
    flash: FlashAdaptor,
    onSendInfo: (info: Info<AnyLiveInfo>) => void,
    onPushEvent: (event: AnyLivePushEvent) => void,
    onAsyncComplete: (completion: AsyncTaskCompletion) => void,
    onComponentAsyncComplete: (cid: number, completion: AsyncTaskCompletion) => void
  ) {
    this.#liveView = liveView;
    this.#socket = socket;
    this.#joinId = joinId;
    this.#joinRef = joinRef;
    this.#csrfToken = csrfToken;
    this.url = url;
    this.#sessionData = sessionData;
    this.#flash = flash;
    this.asyncTasks = new AsyncTaskManager(onAsyncComplete);
    this.#socket.setAsyncManager(this.asyncTasks);
    this.#socket.setReplyCallback((payload) => {
      this.pendingReply = structuredClone(payload);
    });
    this.components = new LiveComponentsContext(
      joinId,
      onSendInfo,
      onPushEvent,
      onComponentAsyncComplete,
      (payload) => {
        this.pendingReply = structuredClone(payload);
      }
    );
  }

  consumeReply(): Record<string, unknown> | undefined {
    const reply = this.pendingReply;
    this.pendingReply = undefined;
    return reply;
  }

  get liveView() {
    return this.#liveView;
  }

  get socket() {
    return this.#socket;
  }

  get joinId() {
    return this.#joinId;
  }

  get joinRef() {
    return this.#joinRef;
  }

  get csrfToken() {
    return this.#csrfToken;
  }

  set pageTitle(newTitle: string) {
    if (this.#pageTitle !== newTitle) {
      this.#pageTitle = newTitle;
      this.#pageTitleChanged = true;
    }
  }

  get hasPageTitleChanged() {
    return this.#pageTitleChanged;
  }

  get pageTitle() {
    this.#pageTitleChanged = false;
    return this.#pageTitle ?? "";
  }

  get sessionData() {
    return this.#sessionData;
  }

  newMeta(): LiveViewMeta {
    return {
      csrfToken: this.csrfToken,
      live_component: async <TContext extends LiveContext = AnyLiveContext>(
        liveComponent: LiveComponent<TContext, any, any>,
        params?: Partial<TContext> & { id?: string | number }
      ): Promise<LiveViewTemplate> => await this.components.load(liveComponent, params),
      live_components: async <TContext extends LiveContext = AnyLiveContext>(
        liveComponent: LiveComponent<TContext, any, any>,
        items: Array<Partial<TContext> & { id?: string | number }>
      ): Promise<LiveViewTemplate[]> => await this.components.loadMany(liveComponent, items),
      url: this.url,
      uploads: this.uploadConfigs,
      flash: this.getFlashMap(),
      streams: this.#socket.getStreams(),
    } as LiveViewMeta;
  }

  getFlashMap(): Record<string, string> {
    const raw = this.#sessionData.__flash;
    if (!raw || typeof raw !== "object") {
      return {};
    }
    return { ...raw };
  }

  async clearFlash(key?: string): Promise<void> {
    if (key === undefined || key === "") {
      this.clearAllFlash();
      return;
    }
    await this.#flash.clearFlash(this.#sessionData, key);
  }

  clearAllFlash(): void {
    this.#sessionData.__flash = {};
  }
}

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
   * handleMsg is the main entry point for handling messages from both the websocket
   * and internal messages from the LiveView. It is responsible for routing messages
   * based on the message event and topic. It also handles queuing messages if a message
   * is already being processed since we want to ensure that messages are processed in order.
   * @param msg a Phx.Msg to be routed
   */
  async handleMsg(msg: Phx.Msg<unknown>): Promise<void> {
    this.maybeDebug(JSON.stringify(msg));
    // attempt to prevent race conditions by queuing messages
    // if we are already processing a message
    if (this.#activeMsg) {
      this.#msgQueue.push(msg);
      return;
    }
    this.#activeMsg = true;
    try {

      // we route based on the event and topic
      const event = msg[Phx.MsgIdx.event];
      const topic = msg[Phx.MsgIdx.topic];
      switch (event) {
        case "phx_join":
          // phx_join event used for both LiveView joins and LiveUpload joins
          // check prefix of topic to determine if LiveView (lv:*) or LiveViewUpload (lvu:*)
          if (topic.startsWith("lv:")) {
            const payload = msg[Phx.MsgIdx.payload] as unknown as PhxJoinPayload;

            // figure out if we are using url or redirect for join URL
            const { url: urlString, redirect: redirectString } = payload;
            if (urlString === undefined && redirectString === undefined) {
              throw new Error("Join message must have either a url or redirect property");
            }

            // checked one of these was defined in MessageRouter
            const url = new URL((urlString || redirectString)!);

            // route to the LiveView based on the URL
            const matchResult = matchRoute(this.#config.router, url.pathname);
            if (!matchResult) {
              throw Error(`no LiveView found for ${url}`);
            }
            // Found a match! so let's keep going
            const [liveView, pathParams] = matchResult;

            // extract params, session, static, and flash from payload
            const { params: payloadParams, session: payloadSession, static: payloadStatic, flash: payloadFlash } = payload;

            // attempt to deserialize session
            const sessionData = await this.#config.serDe.deserialize(payloadSession);
            // if session csrfToken does not match payload csrfToken, reject join
            if (sessionData._csrf_token !== payloadParams._csrf_token) {
              console.error(
                "Rejecting join due to mismatched csrfTokens",
                sessionData._csrf_token,
                payloadParams._csrf_token
              );
              return;
            }

            // verify signed data-phx-static token when provided
            if (typeof payloadStatic === "string" && payloadStatic.length > 0) {
              try {
                await this.#config.serDe.deserialize(payloadStatic);
              } catch (err) {
                console.error("Rejecting join due to invalid static token", err);
                return;
              }
            }

            // deserialize transferred flash token on live_redirect join when provided
            if (typeof payloadFlash === "string" && payloadFlash.length > 0) {
              try {
                const decodedFlash = await this.#config.serDe.deserialize(payloadFlash);
                sessionData.__flash = { ...(decodedFlash as Record<string, string>) };
              } catch (err) {
                console.error("Ignoring invalid flash token on join", err);
                sessionData.__flash = {};
              }
            } else if (redirectString !== undefined) {
              sessionData.__flash = {};
            }

            // success! now let's initialize this liveview
            const socket = this.newSocket(topic, url);
            const resolvedManifest =
              typeof this.#config.staticManifest === "function"
                ? this.#config.staticManifest()
                : this.#config.staticManifest;
            const isStaticChanged = computeStaticChanged(
              (payloadParams as Record<string, unknown>)["_track_static"],
              resolvedManifest
            );
            socket.setConnectInfo(isStaticChanged, { ...(payloadParams as Record<string, unknown>) });
            this.#ctx = new WsHandlerContext(
              liveView,
              socket,
              topic, // aka joinId
              msg[Phx.MsgIdx.joinRef],
              payloadParams._csrf_token,
              url,
              sessionData,
              this.#config.flashAdaptor,
              this.handleSendInfo.bind(this),
              this.handlePushEvent.bind(this),
              this.handleAsyncComplete.bind(this),
              this.handleComponentAsyncComplete.bind(this)
            );
            this.#ctx.routeParams = pathParams.params;
            this.#ctx.routeLayouts = pathParams.layouts ?? [];
            this.#ctx.onReplacedEntries = this.cleanupUploadEntries.bind(this);

            // run initial lifecycle steps for the liveview: mount => handleParams => render
            const queryParams = Object.fromEntries(url.searchParams.entries());
            await this.#ctx.liveView.mount(this.#ctx.socket, sessionData, {
              ...queryParams,
              ...payloadParams,
              ...pathParams.params,
            });
            await this.#ctx.liveView.handleParams(url, this.#ctx.socket, pathParams.params);
            const view = await this.#ctx.liveView.render(this.#ctx.socket.context, this.#ctx!.newMeta());

            // convert the view into a parts tree
            const rendered = await this.viewToRendered(view);

            // send the response and cleanup
            const container: [string, Record<string, string>] | undefined =
              redirectString !== undefined ? ["div", {}] : undefined;
            this.send(PhxReply.renderedReply(msg, rendered, this.#config.liveViewVersion, container));
            this.cleanupPostReply();
            // start heartbeat interval
            this.#lastHB = Date.now();
            this.#hbInterval = setInterval(() => {
              // shutdown if we haven't received a heartbeat in 60 seconds
              if (this.#lastHB && Date.now() - this.#lastHB > 60000) {
                this.#hbInterval && clearInterval(this.#hbInterval);
                this.close();
              }
            }, 30000);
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
              await this.finalizePendingNav(msg);
              break;
            }
            let diff: Parts;
            // check if result is a LiveViewTemplate, if so, convert to a diff
            // note: using HtmlSafeString because instanceof requires a class not an interface/alias
            if (result instanceof HtmlSafeString) {
              diff = await this.viewToDiff(result);
            } else {
              let compDiff: Parts = result.c ? { c: result.c } : {};
              compDiff = this.maybeAddEventsToParts(compDiff);
              compDiff = this.maybeAddTitleToView(compDiff);
              diff = encodeTemplateStatics(
                compDiff,
                false,
                Object.keys(result.previousComponents).length > 0 ? { c: result.previousComponents } : undefined
              );
            }
            const replyPayload = this.#ctx!.consumeReply();
            if (replyPayload !== undefined) {
              diff = { ...diff, r: replyPayload };
            }
            this.send(Object.keys(diff).length > 0 ? PhxReply.diffReply(msg, diff) : PhxReply.okReply(msg, {}));
            this.cleanupPostReply();
          } catch (e) {
            console.error("error handling event", e);
          }
          break;
        case "info":
          try {
            const payload = msg[Phx.MsgIdx.payload] as AnyLiveInfo;
            // lifecycle handleInfo => render
            await this.#ctx!.liveView.handleInfo(payload, this.#ctx!.socket);
            if (this.#ctx!.pendingNav) {
              await this.finalizePendingNav(null);
              break;
            }
            const view = await this.#ctx!.liveView.render(this.#ctx!.socket.context, this.#ctx!.newMeta());
            const diff = await this.viewToDiff(view);
            if (Object.keys(diff).length > 0) {
              this.send(PhxReply.diff(this.#ctx!.joinRef, this.#ctx!.joinId, diff));
            }
            this.cleanupPostReply();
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
              await this.finalizePendingNav(null);
              break;
            }
            const view = await this.#ctx.liveView.render(this.#ctx.socket.context, this.#ctx.newMeta());
            const diff = await this.viewToDiff(view);
            if (Object.keys(diff).length > 0) {
              this.send(PhxReply.diff(this.#ctx.joinRef, this.#ctx.joinId, diff));
            }
            this.cleanupPostReply();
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
            let compDiff: Parts = result.c ? { c: result.c } : {};
            compDiff = this.maybeAddEventsToParts(compDiff);
            compDiff = this.maybeAddTitleToView(compDiff);
            const diff = encodeTemplateStatics(
              compDiff,
              false,
              Object.keys(result.previousComponents).length > 0 ? { c: result.previousComponents } : undefined
            );
            if (Object.keys(diff).length > 0) {
              this.send(PhxReply.diff(this.#ctx.joinRef, this.#ctx.joinId, diff));
            }
            this.cleanupPostReply();
          } catch (e) {
            /* istanbul ignore next */
            console.error(`Error handling component_async_result`, e);
          }
          break;
        case "live_redirect": {
          const payload = msg[Phx.MsgIdx.payload] as Phx.LiveNavPushPayload;
          const { to } = payload;
          // to is relative so need to provide the urlBase determined on initial join
          this.#ctx!.url = new URL(to, this.#ctx!.url);
          this.#ctx!.socket.setUrl(this.#ctx!.url);
          // let the `LiveView` update its context based on the new url
          await this.#ctx!.liveView.handleParams(this.#ctx!.url, this.#ctx!.socket);
          // send the message on to the client
          this.send(msg as PhxReply.Reply);
          break;
        }
        case "live_patch":
          // two cases of live_patch: server-side (pushPatch) or client-side (click on link / popstate)
          try {
            const payload = msg[Phx.MsgIdx.payload] as Phx.LivePatchPayload | Phx.LiveNavPushPayload;
            if (Object.prototype.hasOwnProperty.call(payload, "url")) {
              // case 1: client-side live_patch
              this.#ctx!.clearAllFlash();
              const url = new URL((payload as Phx.LivePatchPayload).url);
              this.#ctx!.url = url;
              this.#ctx!.socket.setUrl(url);
              const patchedMatch = matchRoute(this.#config.router, url.pathname);
              if (patchedMatch) {
                this.#ctx!.routeParams = patchedMatch[1].params;
                if (patchedMatch[0] === this.#ctx!.liveView && patchedMatch[1].layouts) {
                  this.#ctx!.routeLayouts = patchedMatch[1].layouts;
                }
              }
              await this.#ctx!.liveView.handleParams(url, this.#ctx!.socket, this.#ctx!.routeParams);
              if (this.#ctx!.pendingNav) {
                await this.finalizePendingNav(msg);
                break;
              }
              const view = await this.#ctx!.liveView.render(this.#ctx!.socket.context, this.#ctx!.newMeta());
              const diff = await this.viewToDiff(view);
              this.send(Object.keys(diff).length > 0 ? PhxReply.diffReply(msg, diff) : PhxReply.okReply(msg, {}));
              this.cleanupPostReply();
            } else {
              // case 2: legacy internal server-side live_patch message
              const { to } = payload as Phx.LiveNavPushPayload;
              this.#ctx!.url = new URL(to, this.#ctx!.url);
              this.#ctx!.socket.setUrl(this.#ctx!.url);
              await this.#ctx!.liveView.handleParams(this.#ctx!.url, this.#ctx!.socket);
              this.send(msg as PhxReply.Reply);
            }
          } catch (e) {
            /* istanbul ignore next */
            console.error("Error handling live_patch", e);
          }
          break;
        // Start File Upload Events
        case "allow_upload":
          try {
            const payload = msg[Phx.MsgIdx.payload] as Phx.AllowUploadPayload;
            const result = await onAllowUpload(
              this.#ctx!,
              payload,
              this.#config.serDe,
              this.cleanupUploadEntries.bind(this)
            );
            const diff = await this.viewToDiff(result.view);
            if (result.kind === "error") {
              this.send(PhxReply.allowUploadErrorReply(msg, diff, result.ref, result.error));
            } else {
              this.send(
                PhxReply.allowUploadReply(msg, diff, result.ref, result.configMeta, result.entries, result.errors)
              );
            }
            this.cleanupPostReply();
          } catch (e) {
            console.error("error handling allow_upload", e);
          }
          break;
        case "progress":
          try {
            const payload = msg[Phx.MsgIdx.payload] as Phx.ProgressUploadPayload;
            const view = await onProgressUpload(this.#ctx!, payload);
            const diff = await this.viewToDiff(view);
            this.send(Object.keys(diff).length > 0 ? PhxReply.diffReply(msg, diff) : PhxReply.okReply(msg, {}));
            this.cleanupPostReply();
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
        // End File Upload Events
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
            break;
          }
          try {
            // stop the heartbeat
            if (this.#hbInterval) {
              clearInterval(this.#hbInterval);
              this.#hbInterval = undefined;
            }
          } catch (e) {
            console.error("error stopping heartbeat", e);
          }
          try {
            // abort all in-flight async tasks, delete unconsumed temp files, and shutdown the liveview
            if (this.#ctx) {
              const ctxToClose = this.#ctx;
              ctxToClose.asyncTasks.abortAll();
              ctxToClose.components.abortAllAsync();
              await this.cleanupAllUploadTempFiles(ctxToClose);
              ctxToClose.uploadChannels.clear();
              await ctxToClose.liveView.shutdown(ctxToClose.joinId, ctxToClose.socket.context);
              // clear out the context
              this.#ctx = undefined;
            }
          } catch (e) {
            console.error("error shutting down liveview:" + this.#ctx?.joinId, e);
          }

          try {
            // unsubscribe from PubSubs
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
          break;
        default:
          throw new Error(`unexpected phx protocol event ${event}`);
      }

      // done with current message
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

  private async close() {
    // abort in-flight async tasks immediately upon socket close
    if (this.#ctx) {
      this.#ctx.asyncTasks.abortAll();
      this.#ctx.components.abortAllAsync();
    }
    // redirect this through handleMsg after adding the joinId
    const joinId = this.#ctx?.joinId ?? "unknown";
    this.handleMsg([null, null, joinId, "phx_leave", null]);
  }

  /**
   * Check if the websocket is closed and if so, shutdown the liveview
   */
  private maybeShutdown() {
    if (this.#ws.isClosed() && this.#ctx) {
      this.maybeDebug(`ws closed, shutting down liveview: ${this.#ctx?.joinId}`);
      this.close();
      return true;
    }
    return this.#ws.isClosed();
  }

  /**
   * Call the config.onError callback on send errors and if the
   * websocket is closed, shutdown the liveview
   */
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

  private async cleanupPostReply() {
    // do post-send lifecycle step
    this.#ctx!.socket.updateContextWithTempAssigns();
    this.#ctx!.socket.pruneStreams();
    this.#ctx!.components.pruneStreams();
  }

  private async viewToDiff(view: LiveViewTemplate): Promise<Parts> {
    // wrap in root template if there is one
    view = await this.maybeWrapView(view);

    // diff the new view with the old view
    const prevParts = this.#ctx!.parts;
    const newParts = preserveEmptyComprehensions(prevParts, view.partsTree(true));
    let diff = deepDiff(prevParts, newParts);
    // store newParts (without transient c/e/t keys or old stream item payloads) for future diffs
    this.#ctx!.parts = stripStreamPayloadsForStorage(newParts, prevParts);

    // now add the changed components, events, and title parts
    const { c, previousComponents } = this.#ctx!.components.flushDiffs();
    if (c) {
      for (const [slotKey, slotVal] of Object.entries(newParts)) {
        if (typeof slotVal === "number" && c[String(slotVal)] !== undefined) {
          diff[slotKey] = slotVal;
        }
      }
      diff = { ...diff, c };
    }
    diff = this.maybeAddEventsToParts(diff);
    diff = this.maybeAddTitleToView(diff);
    const prevForEncoding =
      Object.keys(previousComponents).length > 0 ? { ...prevParts, c: previousComponents } : prevParts;
    return encodeTemplateStatics(diff, Array.isArray(diff.s), prevForEncoding);
  }

  private async viewToRendered(view: LiveViewTemplate): Promise<Parts> {
    // step 1: if provided, wrap the rendered `LiveView` inside the root template
    view = await this.maybeWrapView(view);

    // step 2: store raw root parts (without transient c/e/t keys or retained stream item payloads) for later diffing
    const rawParts = view.partsTree(true);
    this.#ctx!.parts = stripStreamPayloadsForStorage(rawParts);

    // step 3: add any `LiveComponent` renderings to the parts tree
    let parts: Parts = rawParts;
    const { c } = this.#ctx!.components.flushDiffs();
    if (c) {
      parts = { ...parts, c };
    }

    // step 4: add any push events to the parts tree
    parts = this.maybeAddEventsToParts(parts);

    // step 5: if set, add the page title to the parts tree
    parts = this.maybeAddTitleToView(parts);

    return encodeTemplateStatics(parts, true);
  }

  private maybeAddEventsToParts(parts: Parts) {
    if (this.#ctx!.pushEvents.length > 0) {
      const events = structuredClone(this.#ctx!.pushEvents);
      this.#ctx!.pushEvents = []; // reset
      // map events to tuples of [type, values]
      const e = events.map((event) => {
        const { type, ...values } = event;
        return [type, values];
      });
      return {
        ...parts,
        e,
      };
    }
    return parts;
  }

  private maybeAddTitleToView(parts: Parts) {
    if (this.#ctx!.hasPageTitleChanged) {
      const t = this.#ctx!.pageTitle; // resets changed flag
      parts = {
        ...parts,
        t,
      };
    }
    return parts;
  }

  private async maybeWrapView(view: LiveViewTemplate) {
    if (this.#ctx && this.#ctx.routeLayouts.length > 0) {
      view = await applyLayouts(view, this.#ctx.routeLayouts, {
        url: this.#ctx.url,
        params: this.#ctx.routeParams,
        session: this.#ctx.sessionData,
        flash: this.#ctx.getFlashMap(),
      });
    }
    if (this.#config.wrapperTemplate) {
      view = await this.#config.wrapperTemplate(this.#ctx!.sessionData, safe(view));
    }
    return view;
  }

  private async finalizePendingNav(replyMsg: Phx.Msg | null): Promise<void> {
    const nav = this.#ctx?.pendingNav;
    if (!nav || !this.#ctx) {
      return;
    }
    this.#ctx.pendingNav = undefined;

    if (nav.type === "live_patch") {
      const nextUrl = new URL(nav.to, this.#ctx.url);
      this.#ctx.url = nextUrl;
      this.#ctx.socket.setUrl(nextUrl);
      const patchedMatch = matchRoute(this.#config.router, nextUrl.pathname);
      if (patchedMatch) {
        this.#ctx.routeParams = patchedMatch[1].params;
        if (patchedMatch[0] === this.#ctx.liveView && patchedMatch[1].layouts) {
          this.#ctx.routeLayouts = patchedMatch[1].layouts;
        }
      }
      await this.#ctx.liveView.handleParams(nextUrl, this.#ctx.socket, this.#ctx.routeParams);
      if (this.#ctx.pendingNav) {
        await this.finalizePendingNav(replyMsg);
        return;
      }
      const view = await this.#ctx.liveView.render(this.#ctx.socket.context, this.#ctx.newMeta());
      const diff = await this.viewToDiff(view);
      this.send(PhxReply.livePatch(this.#ctx.joinRef, this.#ctx.joinId, { kind: nav.kind, to: nav.to }));
      if (replyMsg) {
        this.send(Object.keys(diff).length > 0 ? PhxReply.diffReply(replyMsg, diff) : PhxReply.okReply(replyMsg, {}));
      } else if (Object.keys(diff).length > 0) {
        this.send(PhxReply.diff(this.#ctx.joinRef, this.#ctx.joinId, diff));
      }
      this.cleanupPostReply();
      return;
    }

    if (nav.type === "live_redirect") {
      const flashMap = this.#ctx.getFlashMap();
      const opts: { kind: "push" | "replace"; to: string; flash?: string } = {
        kind: nav.kind,
        to: nav.to,
      };
      if (Object.keys(flashMap).length > 0) {
        opts.flash = await this.#config.serDe.serialize(flashMap);
      }
      if (replyMsg) {
        this.send(PhxReply.okReply(replyMsg, { live_redirect: opts }));
      } else {
        this.send(PhxReply.liveRedirect(this.#ctx.joinRef, this.#ctx.joinId, opts));
      }
      return;
    }

    if (nav.type === "redirect") {
      const opts = { to: nav.to };
      if (replyMsg) {
        this.send(PhxReply.okReply(replyMsg, { redirect: opts }));
      } else {
        this.send(PhxReply.redirect(this.#ctx.joinRef, this.#ctx.joinId, opts));
      }
    }
  }

  private async pushNav(
    navEvent: "live_redirect" | "live_patch",
    path: string,
    params?: URLSearchParams,
    replaceHistory: boolean = false
  ) {
    const to = params && params.toString().length > 0 ? `${path}?${params}` : path;
    const kind: "push" | "replace" = replaceHistory ? "replace" : "push";
    if (this.#ctx) {
      this.#ctx.pendingNav = { type: navEvent, to, kind };
    }
  }

  handlePushEvent(event: AnyLivePushEvent) {
    this.#ctx!.pushEvents.push(event);
  }

  handleSendInfo(info: Info<AnyLiveInfo>) {
    if (!this.#ctx || this.#ws.isClosed()) {
      return;
    }
    // info can be a string or an object so check it
    // if it's a string, we need to convert it to a LiveInfo object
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

  // liveview socket methods
  // TODO move this to context?
  private newSocket(joinId: string, url: URL) {
    const socket = new WsLiveViewSocket(
      // id
      joinId,
      // url
      url,
      // pageTitleCallback
      (newTitle: string) => {
        this.#ctx!.pageTitle = newTitle;
      },
      // pushEventCallback
      this.handlePushEvent.bind(this),
      // pushPatchCallback
      async (path, params, replace) => {
        await this.pushNav("live_patch", path, params, replace);
      },
      // pushRedirectCallback
      async (path, params, replace) => {
        await this.pushNav("live_redirect", path, params, replace);
      },
      // putFlashCallback
      async (key, value) => {
        await this.#config.flashAdaptor.putFlash(this.#ctx!.sessionData, key, value);
      },
      // sendInfoCallback
      this.handleSendInfo.bind(this),
      // subscribeCallback (idempotent per socket + topic)
      async (topic: string) => {
        if (Object.prototype.hasOwnProperty.call(this.#subscriptionIds, topic)) {
          return;
        }
        const subId = await this.#config.pubSub.subscribe<AnyLiveInfo | string>(topic, (rawInfo) => {
          if (!this.#ctx || this.#ws.isClosed()) {
            return;
          }
          const normalized = typeof rawInfo === "string" ? { type: rawInfo } : rawInfo;
          // dispatch as an "info" message
          this.handleMsg([null, null, this.#ctx.joinId, "info", normalized] as Phx.Msg);
        });
        this.#subscriptionIds[topic] = subId;
      },
      // allowUploadCallback
      async (name, options) => {
        this.#ctx!.uploadConfigs[name] = new UploadConfig(name, options);
      },
      // cancelUploadCallback
      async (configName, ref) => {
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
      // consumeUploadedEntriesCallback
      async <T>(configName: string, fn: (meta: ConsumeUploadedEntriesMeta, entry: UploadEntry) => Promise<T>) => {
        const uploadConfig = this.#ctx!.uploadConfigs[configName];
        if (uploadConfig) {
          const inProgress = uploadConfig.entries.some((entry) => !entry.done);
          if (inProgress) {
            throw new Error("Cannot consume entries while uploads are still in progress");
          }
          // nothing is in progress so we can consume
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
      // uploadedEntriesCallback
      async (configName) => {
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
      // sendUpdateCallback
      async (component, assigns) => {
        await this.#ctx!.components.sendUpdate(component, assigns);
      },
      // clearFlashCallback
      async (key?: string) => {
        await this.#ctx!.clearFlash(key);
      },
      // getFlashCallback
      () => this.#ctx!.getFlashMap(),
      // redirectCallback
      async (to: string) => {
        if (this.#ctx) {
          this.#ctx.pendingNav = { type: "redirect", to };
        }
      }
    );
    socket.setUnsubscribeCallback(async (topic: string) => {
      const subId = this.#subscriptionIds[topic];
      if (!subId) {
        return;
      }
      delete this.#subscriptionIds[topic];
      await this.#config.pubSub.unsubscribe(topic, subId);
    });
    return socket;
  }
}
