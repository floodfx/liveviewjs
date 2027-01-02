import { FileSystemAdaptor, FlashAdaptor, SerDe } from "../../adaptor";
import { AsyncTaskCompletion, AsyncTaskManager } from "../../async";
import {
  AnyLiveContext,
  AnyLiveInfo,
  AnyLivePushEvent,
  LayoutComponent,
  LiveComponent,
  LiveContext,
  LiveView,
  LiveViewMeta,
  LiveViewRouterInput,
  LiveViewTemplate,
  LiveViewWrapperTemplate,
  PathParams,
} from "../../live";
import { PubSub } from "../../pubsub";
import { SessionData } from "../../session";
import { Parts } from "../../templates";
import { UploadConfig, UploadEntry } from "../../upload";
import { Info, StaticAssetManifest, WsLiveViewSocket } from "../liveSocket";
import { LiveComponentsContext } from "./wsLiveComponents";
import { UploadChannelState } from "./wsUploadHandler";

export const DEFAULT_MAX_WS_MESSAGE_BYTES = 256 * 1024;
export const DEFAULT_MAX_WS_BINARY_MESSAGE_BYTES = 10 * 1024 * 1024;
export const DEFAULT_HEARTBEAT_TIMEOUT_MS = 60_000;
/**
 * Non-1000 application close code used on server heartbeat timeout so `phoenix.Socket`
 * auto-reconnects and `phoenix_live_view` rejoins without triggering a hard page reload.
 */
export const WS_CLOSE_HEARTBEAT_TIMEOUT = 4000;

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
  /**
   * Inactivity timeout (ms) after the last client heartbeat before tearing down the session
   * and closing the socket with code `4000`. Set to `false` (or `<= 0`) to disable.
   * Defaults to `60_000` (disabled by default in `createWasmWorkerHost`).
   */
  heartbeatTimeoutMs?: number | false;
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

  /**
   * Resolves an upload config by its `ref` across both the LiveView and mounted stateful LiveComponents.
   */
  findUploadConfig(
    ref: string,
    cid?: number | null
  ): { config: UploadConfig; cid?: number } | undefined {
    if (cid !== undefined && cid !== null) {
      return this.components.findUploadConfigByRef(ref, cid);
    }
    const viewConfig = Object.values(this.uploadConfigs).find((c) => c.ref === ref);
    if (viewConfig) {
      return { config: viewConfig };
    }
    return this.components.findUploadConfigByRef(ref);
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
