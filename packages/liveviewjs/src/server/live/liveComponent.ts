import { sha256 } from "@noble/hashes/sha2";
import { bytesToHex } from "@noble/hashes/utils";
import { LiveViewTemplate } from ".";

const textEncoder = new TextEncoder();
import {
  AssignAsyncOptions,
  AsyncOutcome,
  AsyncResult,
  AsyncSettleHandler,
  AsyncTaskManager,
  buildAssignAsyncLoadingPatch,
  UnwrapAsyncResult,
} from "../async";
import type { ConsumeUploadedEntriesMeta, Info } from "../socket";
import { UploadConfig, UploadConfigOptions, UploadEntry } from "../upload";
import {
  LiveStream,
  LiveStreamRegistry,
  LiveViewStreams,
  StreamConfigureOptions,
  StreamInsertOptions,
  StreamOptions,
} from "../stream";
import {
  AnyLiveContext,
  AnyLiveEvent,
  AnyLiveInfo,
  AnyLivePushEvent,
  LiveContext,
  LiveEvent,
  LiveInfo,
} from "./liveView";

export interface LiveComponentMeta<TStreams extends Record<string, any> = Record<string, any>> {
  /**
   * the id of the component if it is stateful or undefined if it is stateless.
   * Generally used to identify this component in a `phx-target` attribute of
   * a `LiveViewTemplate`.
   *
   * Note this is not the same as the `id` property of the component, rather it
   * is the index of the `LiveComponent` in the `LiveView`.
   */
  myself?: number;
  /**
   * Active streams registered on this `LiveComponent` via `socket.stream(...)`.
   */
  streams?: LiveViewStreams<TStreams>;
  /**
   * Active upload configurations registered on this `LiveComponent` via `socket.allowUpload(...)`.
   */
  readonly uploads: { [key: string]: UploadConfig };
  /**
   * Renders a nested `LiveComponent` inside this `LiveComponent`.
   */
  live_component<
    TContext extends LiveContext = AnyLiveContext,
    TEvent extends LiveEvent = AnyLiveEvent,
    TInfo extends LiveInfo = AnyLiveInfo
  >(
    liveComponent: LiveComponent<TContext, TEvent, TInfo>,
    params?: Partial<TContext & { id: string | number }>
  ): Promise<LiveViewTemplate>;
  /**
   * Batch-loads multiple nested instances of the same `LiveComponent`.
   */
  live_components?<
    TContext extends LiveContext = AnyLiveContext,
    TEvent extends LiveEvent = AnyLiveEvent,
    TInfo extends LiveInfo = AnyLiveInfo
  >(
    liveComponent: LiveComponent<TContext, TEvent, TInfo>,
    items: Array<Partial<TContext & { id: string | number }>>
  ): Promise<LiveViewTemplate[]>;
}

export interface LiveComponentUploadHost {
  allowUpload(name: string, options?: UploadConfigOptions): void | Promise<void>;
  cancelUpload(configName: string, ref: string): Promise<void>;
  consumeUploadedEntries<T>(
    configName: string,
    fn: (meta: ConsumeUploadedEntriesMeta, entry: UploadEntry) => Promise<T>
  ): Promise<T[]>;
  uploadedEntries(configName: string): Promise<{ completed: UploadEntry[]; inProgress: UploadEntry[] }>;
}

/**
 * Represents the `LiveComponent`'s websocket connectedness along with current
 * state of the component.  Also provides a method for sending messages
 * internally to the parent `LiveView`.
 */
export interface LiveComponentSocket<
  TContext extends LiveContext = AnyLiveContext,
  TInfo extends LiveInfo = AnyLiveInfo
> {
  /**
   * The id of the parent `LiveView`
   */
  id: string;
  // cid: number; TODO should we provide this as well?
  /**
   * Whether the websocket is connected (i.e. http request or joined via websocket)
   * true if connected to a websocket, false for http request
   */
  connected: boolean;
  /**
   * Read-only, current state of the `LiveComponent`
   */
  context: TContext;
  /**
   * helper method to send messages to the parent `LiveView` via the `handleInfo`
   */
  sendParentInfo(info: Info<TInfo>): void;
  /**
   * `assign` is used to update the `Context` (i.e. state) of the `LiveComponent`.
   * Accepts either a partial context object or a functional updater receiving the current readonly context.
   */
  assign(context: Partial<TContext> | ((context: Readonly<TContext>) => Partial<TContext>)): void;
  /**
   * helper method to send events to Hooks on the parent `LiveView`
   */
  pushEvent(pushEvent: AnyLivePushEvent): void;
  /**
   * Attaches a JSON reply payload (`r`) to the outgoing `phx_reply` for the current event,
   * delivered to a client hook's `this.pushEventTo(..., (reply, ref) => ...)` callback.
   */
  reply(payload: Record<string, unknown>): void;
  /**
   * Updates another mounted stateful `LiveComponent` by component reference and `id`.
   */
  sendUpdate<
    TChildContext extends LiveContext = AnyLiveContext,
    TChildEvent extends LiveEvent = AnyLiveEvent,
    TChildInfo extends LiveInfo = AnyLiveInfo
  >(
    component: LiveComponent<TChildContext, TChildEvent, TChildInfo>,
    assigns: Partial<TChildContext> & { id: string | number }
  ): Promise<void>;
  /**
   * Configures a component-scoped stream before items are streamed.
   */
  streamConfigure<T = any>(name: string, options: StreamConfigureOptions<T>): void;
  /**
   * Streams a collection of items scoped to this `LiveComponent`.
   */
  stream<T = any>(name: string, items: Iterable<T>, options?: StreamOptions<T>): void;
  /**
   * Inserts or updates a single item in a component-scoped stream.
   */
  streamInsert<T = any>(name: string, item: T, options?: StreamInsertOptions): void;
  /**
   * Deletes an item from a component-scoped stream.
   */
  streamDelete<T = any>(name: string, item: T): void;
  /**
   * Deletes an item from a component-scoped stream by DOM ID.
   */
  streamDeleteByDomId(name: string, domId: string): void;
  /**
   * Assigns one or more `AsyncResult` component context keys asynchronously.
   */
  assignAsync<K extends keyof TContext & string>(
    key: K,
    taskFn: (
      signal: AbortSignal
    ) => Promise<UnwrapAsyncResult<TContext[K]> | Record<K, UnwrapAsyncResult<TContext[K]>>>,
    options?: AssignAsyncOptions
  ): void;
  assignAsync<K extends keyof TContext & string>(
    keys: readonly K[],
    taskFn: (signal: AbortSignal) => Promise<{ [P in K]: UnwrapAsyncResult<TContext[P]> }>,
    options?: AssignAsyncOptions
  ): void;
  /**
   * Starts a named background async task scoped to this stateful `LiveComponent`.
   * When `onSettle` is provided, the typed outcome is delivered directly to that
   * callback; otherwise it falls back to `handleAsync(name, outcome, socket)`.
   */
  startAsync<T = unknown>(
    name: string,
    taskFn: (signal: AbortSignal) => Promise<T>,
    onSettle?: AsyncSettleHandler<T, LiveComponentSocket<TContext, TInfo>>
  ): void;
  /**
   * Cancels an in-flight component async task and clears loading state on matching `AsyncResult` assigns.
   */
  cancelAsync(nameOrKey: string): void;
  /**
   * Allows a component-scoped file upload configuration.
   */
  allowUpload(name: string, options?: UploadConfigOptions): Promise<void>;
  /**
   * Cancels a component-scoped upload entry by ref.
   */
  cancelUpload(configName: string, ref: string): Promise<void>;
  /**
   * Consumes completed entries from a component-scoped upload.
   */
  consumeUploadedEntries<T>(
    configName: string,
    fn: (meta: ConsumeUploadedEntriesMeta, entry: UploadEntry) => Promise<T>
  ): Promise<T[]>;
  /**
   * Returns completed and in-progress upload entries for a component-scoped upload.
   */
  uploadedEntries(configName: string): Promise<{ completed: UploadEntry[]; inProgress: UploadEntry[] }>;
}

abstract class BaseLiveComponentSocket<
  TContext extends LiveContext = AnyLiveContext,
  TInfo extends LiveInfo = AnyLiveInfo
> implements LiveComponentSocket<TContext, TInfo>
{
  readonly id: string;
  private _context: TContext;
  private _streams: LiveStreamRegistry;
  protected _asyncManager?: AsyncTaskManager;
  protected _uploadConfigs: Record<string, UploadConfig>;

  constructor(
    id: string,
    context: TContext,
    streamRegistry?: LiveStreamRegistry,
    asyncManager?: AsyncTaskManager,
    uploadConfigs?: Record<string, UploadConfig>
  ) {
    this.id = id;
    this._context = context ?? ({} as TContext);
    this._streams = streamRegistry ?? new LiveStreamRegistry();
    this._asyncManager = asyncManager;
    this._uploadConfigs = uploadConfigs ?? {};
  }

  get context(): TContext {
    return this._context;
  }

  assign(context: Partial<TContext> | ((context: Readonly<TContext>) => Partial<TContext>)) {
    const current = this.context;
    const patch = typeof context === "function" ? context(current) : context;
    this._context = {
      ...current,
      ...patch,
    };
  }

  sendParentInfo(info: Info<TInfo>) {
    // no-op
  }

  pushEvent(pushEvent: AnyLivePushEvent) {
    // no-op
  }

  reply(_payload: Record<string, unknown>) {
    // no-op
  }

  sendUpdate<
    TChildContext extends LiveContext = AnyLiveContext,
    TChildEvent extends LiveEvent = AnyLiveEvent,
    TChildInfo extends LiveInfo = AnyLiveInfo
  >(
    _component: LiveComponent<TChildContext, TChildEvent, TChildInfo>,
    _assigns: Partial<TChildContext> & { id: string | number }
  ): Promise<void> {
    return Promise.resolve();
  }

  streamConfigure<T = any>(name: string, options: StreamConfigureOptions<T>): void {
    this._streams.streamConfigure(name, options);
  }

  stream<T = any>(name: string, items: Iterable<T>, options?: StreamOptions<T>): void {
    this._streams.stream(name, items, options);
  }

  streamInsert<T = any>(name: string, item: T, options?: StreamInsertOptions): void {
    this._streams.streamInsert(name, item, options);
  }

  streamDelete<T = any>(name: string, item: T): void {
    this._streams.streamDelete(name, item);
  }

  streamDeleteByDomId(name: string, domId: string): void {
    this._streams.streamDeleteByDomId(name, domId);
  }

  getStreams(): Record<string, LiveStream<any>> {
    return this._streams.getStreamsObject();
  }

  pruneStreams(): void {
    this._streams.pruneAll();
  }

  assignAsync<K extends keyof TContext & string>(
    key: K,
    taskFn: (
      signal: AbortSignal
    ) => Promise<UnwrapAsyncResult<TContext[K]> | Record<K, UnwrapAsyncResult<TContext[K]>>>,
    options?: AssignAsyncOptions
  ): void;
  assignAsync<K extends keyof TContext & string>(
    keys: readonly K[],
    taskFn: (signal: AbortSignal) => Promise<{ [P in K]: UnwrapAsyncResult<TContext[P]> }>,
    options?: AssignAsyncOptions
  ): void;
  assignAsync(
    keyOrKeys: string | readonly string[],
    taskFn: (signal: AbortSignal) => Promise<any>,
    options?: AssignAsyncOptions
  ): void {
    const keys = Array.isArray(keyOrKeys) ? [...keyOrKeys] : [keyOrKeys];
    const patch = buildAssignAsyncLoadingPatch(this.context as Record<string, any>, keys, options);
    this.assign(patch as Partial<TContext>);
    if (this.connected && this._asyncManager) {
      this._asyncManager.startAssign(keys, taskFn);
    }
  }

  startAsync<T = unknown>(
    name: string,
    taskFn: (signal: AbortSignal) => Promise<T>,
    onSettle?: AsyncSettleHandler<T, LiveComponentSocket<TContext, TInfo>>
  ): void {
    if (this.connected && this._asyncManager) {
      this._asyncManager.startTask(name, taskFn, onSettle);
    }
  }

  cancelAsync(nameOrKey: string): void {
    const affectedKeys = this._asyncManager ? this._asyncManager.cancel(nameOrKey) : [];
    const keysToClear = new Set<string>(affectedKeys);
    keysToClear.add(nameOrKey);
    const current = this.context as Record<string, any>;
    const patch: Record<string, any> = {};
    for (const key of keysToClear) {
      const existing = current[key];
      if (AsyncResult.isAsyncResult(existing) && existing.loading !== null) {
        patch[key] = AsyncResult.cancel(existing);
      }
    }
    if (Object.keys(patch).length > 0) {
      this.assign(patch as Partial<TContext>);
    }
  }

  get uploadConfigs(): Record<string, UploadConfig> {
    return this._uploadConfigs;
  }

  allowUpload(name: string, options?: UploadConfigOptions): Promise<void> {
    this._uploadConfigs[name] = new UploadConfig(name, options);
    return Promise.resolve();
  }

  cancelUpload(_configName: string, _ref: string): Promise<void> {
    return Promise.resolve();
  }

  consumeUploadedEntries<T>(
    _configName: string,
    _fn: (meta: ConsumeUploadedEntriesMeta, entry: UploadEntry) => Promise<T>
  ): Promise<T[]> {
    return Promise.resolve([]);
  }

  uploadedEntries(_configName: string): Promise<{ completed: UploadEntry[]; inProgress: UploadEntry[] }> {
    return Promise.resolve({ completed: [], inProgress: [] });
  }

  abstract connected: boolean;
}

export class HttpLiveComponentSocket<
  TContext extends LiveContext = AnyLiveContext,
  TInfo extends LiveInfo = AnyLiveInfo
> extends BaseLiveComponentSocket<TContext, TInfo> {
  readonly connected: boolean = false;

  constructor(id: string, context: TContext, streamRegistry?: LiveStreamRegistry) {
    super(id, context, streamRegistry);
  }
}

export class WsLiveComponentSocket<
  TContext extends LiveContext = AnyLiveContext,
  TInfo extends LiveInfo = AnyLiveInfo
> extends BaseLiveComponentSocket<TContext, TInfo> {
  readonly connected: boolean = true;

  private sendParentCallback: (info: Info<TInfo>) => void;
  private pushEventCallback: (pushEvent: AnyLivePushEvent) => void;
  private sendUpdateCallback?: (
    component: LiveComponent<any, any, any>,
    assigns: Partial<any> & { id: string | number }
  ) => Promise<void>;
  private replyCallback?: (payload: Record<string, unknown>) => void;
  private uploadHost?: LiveComponentUploadHost;

  constructor(
    id: string,
    context: TContext,
    sendParentCallback: (info: Info<TInfo>) => void,
    pushEventCallback: (pushEvent: AnyLivePushEvent) => void,
    sendUpdateCallback?: (
      component: LiveComponent<any, any, any>,
      assigns: Partial<any> & { id: string | number }
    ) => Promise<void>,
    streamRegistry?: LiveStreamRegistry,
    asyncManager?: AsyncTaskManager,
    replyCallback?: (payload: Record<string, unknown>) => void,
    uploadConfigs?: Record<string, UploadConfig>,
    uploadHost?: LiveComponentUploadHost
  ) {
    super(id, context, streamRegistry, asyncManager, uploadConfigs);
    this.sendParentCallback = sendParentCallback;
    this.pushEventCallback = pushEventCallback;
    this.sendUpdateCallback = sendUpdateCallback;
    this.replyCallback = replyCallback;
    this.uploadHost = uploadHost;
  }

  override sendParentInfo(info: Info<TInfo>) {
    this.sendParentCallback(info);
  }

  override pushEvent(pushEvent: AnyLivePushEvent): void {
    this.pushEventCallback(pushEvent);
  }

  override reply(payload: Record<string, unknown>): void {
    if (this.replyCallback) {
      this.replyCallback(payload);
    }
  }

  override async sendUpdate<
    TChildContext extends LiveContext = AnyLiveContext,
    TChildEvent extends LiveEvent = AnyLiveEvent,
    TChildInfo extends LiveInfo = AnyLiveInfo
  >(
    component: LiveComponent<TChildContext, TChildEvent, TChildInfo>,
    assigns: Partial<TChildContext> & { id: string | number }
  ): Promise<void> {
    if (this.sendUpdateCallback) {
      await this.sendUpdateCallback(component, assigns);
    }
  }

  override async allowUpload(name: string, options?: UploadConfigOptions): Promise<void> {
    if (this.uploadHost) {
      await this.uploadHost.allowUpload(name, options);
    } else {
      await super.allowUpload(name, options);
    }
  }

  override async cancelUpload(configName: string, ref: string): Promise<void> {
    if (this.uploadHost) {
      await this.uploadHost.cancelUpload(configName, ref);
    }
  }

  override async consumeUploadedEntries<T>(
    configName: string,
    fn: (meta: ConsumeUploadedEntriesMeta, entry: UploadEntry) => Promise<T>
  ): Promise<T[]> {
    if (this.uploadHost) {
      return await this.uploadHost.consumeUploadedEntries(configName, fn);
    }
    return [];
  }

  override async uploadedEntries(
    configName: string
  ): Promise<{ completed: UploadEntry[]; inProgress: UploadEntry[] }> {
    if (this.uploadHost) {
      return await this.uploadHost.uploadedEntries(configName);
    }
    return { completed: [], inProgress: [] };
  }
}

/**
 * A `LiveComponent` is a component that is embedded in a `LiveView` via
 * the `live_component` helper.  Their lifecycle is managed by and the same length
 * as their parent `LiveView`.
 *
 * `LiveComponent`s can be stateless or stateful.  Stateless components' lifecycle
 * consists of running `preload`, `mount`, `update`, and `render` when any new data is received
 * (via the `live_component` helper).  Stateful components' lifecycle consists is different.
 * Stateful components' lifecycle consists of running `preload` `mount`, `update`, and `render`
 * on the first time a `LiveComponent` is loaded followed by `preload`, `update`, and `render` on
 * subsequent renders.  In other words, subsequent updates only run `preload`, `update` and `render`
 * and the state (contenxt) is managed for the lifecycle of the `LiveView`.
 *
 * To make a `LiveComponent` stateful, you must pass an `id` to the `live_component` helper in the
 * `LiveView` template.
 */
export interface LiveComponent<
  TContext extends LiveContext = AnyLiveContext,
  TEvents extends LiveEvent = AnyLiveEvent,
  TInfo extends LiveInfo = AnyLiveInfo
> {
  readonly hash: string;
  /**
   * `preload` is useful when multiple `LiveComponent`s of the same type are loaded
   * within the same `LiveView` and you want to preload data for all of them in batch.
   * This helps to solve the N+1 query problem.
   * @param assignsList list of incoming assigns for each component instance
   */
  preload?(assignsList: Partial<TContext>[]): Partial<TContext>[] | Promise<Partial<TContext>[]>;

  /**
   * Mounts the `LiveComponent`'s stateful context.  This is called only once
   * for stateful `LiveComponent` and every render for a stateless `LiveComponent`.
   * This is called prior to `update` and `render`.
   *
   * @param socket a `LiveComponentSocket` with the context for this `LiveComponent`
   */
  mount(socket: LiveComponentSocket<TContext, TInfo>): void | Promise<void>;

  /**
   * Allows the `LiveComponent` to update its stateful context.  This is called
   * prior to `render` for both stateful and stateless `LiveComponent`s.  This is a
   * good place to add additional business logic to the `LiveComponent` if you
   * need to change the context (e.g. derive data from or transform) of the `LiveComponentSocket`.
   *
   * @param socket a `LiveComponentSocket` with the context for this `LiveComponent`
   * @param assigns incoming assigns passed by the parent render or `sendUpdate`
   */
  update(socket: LiveComponentSocket<TContext, TInfo>, assigns?: Partial<TContext>): void | Promise<void>;

  /**
   * Optional method that handles events from the `LiveComponent` initiated by the end-user. Only
   * called for "stateful" `LiveComponent`s (i.e. `LiveComponent`s with an "id" in their context).
   * In other words, only components with an `id` attribute in their "LiveContext" can handleEvents.
   * @param event the `TEvents` received from client
   * @param socket a `LiveComponentSocket` with the context for this `LiveComponent`
   */
  handleEvent?(event: TEvents, socket: LiveComponentSocket<TContext, TInfo>): void | Promise<void>;
  /**
   * Optional callback invoked when a component-scoped `startAsync` task settles.
   */
  handleAsync?(
    name: string,
    outcome: AsyncOutcome<any>,
    socket: LiveComponentSocket<TContext, TInfo>
  ): void | Promise<void>;

  /**
   * Renders the `LiveComponent` by returning a `LiveViewTemplate`.  Each time a
   * a `LiveComponent` receives new data, it will be re-rendered.
   * @param context the current state for this `LiveComponent`
   * @param meta a `LiveComponentMeta` with additional meta data for this `LiveComponent`
   */
  render(context: TContext, meta: LiveComponentMeta): LiveViewTemplate | Promise<LiveViewTemplate>;
}

/**
 * Abstract base class implementation of a `LiveComponent` which can be used by
 * either a stateful or stateless `LiveComponent`.  `BaseLiveComponent` implements
 * `preload`, `mount`, `update`, and `handleEvent` with no-op implementations. Therefore
 * one can extend this class and simply implement the `render` function.  If you have
 * a stateful `LiveComponent` you most likely want to implement at least `mount` and
 * perhaps `update` as well.  See `LiveComponent` for more details.
 */
export abstract class BaseLiveComponent<
  TContext extends LiveContext = AnyLiveContext,
  TEvents extends LiveEvent = AnyLiveEvent,
  TInfo extends LiveInfo = AnyLiveInfo
> implements LiveComponent<TContext, TEvents, TInfo>
{
  readonly hash: string;
  preload?(assignsList: Partial<TContext>[]): Partial<TContext>[] | Promise<Partial<TContext>[]>;

  mount(socket: LiveComponentSocket<TContext, TInfo>) {
    // no-op
  }

  update(socket: LiveComponentSocket<TContext, TInfo>, _assigns?: Partial<TContext>) {
    // no-op
  }

  handleAsync?(
    name: string,
    outcome: AsyncOutcome<any>,
    socket: LiveComponentSocket<TContext, TInfo>
  ): void | Promise<void>;

  // leave handleEvent unimplemented by default

  abstract render(context: TContext, meta: LiveComponentMeta): LiveViewTemplate | Promise<LiveViewTemplate>;
}

/**
 * Shape of parameters passed to the `createLiveComponent` factory function to create a `LiveComponent`.
 * @see `createLiveComponent`
 * @see `LiveComponent`
 */
interface CreateLiveComponentParams<
  TContext extends LiveContext = AnyLiveContext,
  TEvents extends LiveEvent = AnyLiveEvent,
  TInfos extends LiveInfo = AnyLiveInfo
> {
  preload?(assignsList: Partial<TContext>[]): Partial<TContext>[] | Promise<Partial<TContext>[]>;
  mount?: (socket: LiveComponentSocket<TContext, TInfos>) => void | Promise<void>;
  update?: (socket: LiveComponentSocket<TContext, TInfos>, assigns?: Partial<TContext>) => void | Promise<void>;
  handleEvent?: (event: TEvents, socket: LiveComponentSocket<TContext, TInfos>) => void | Promise<void>;
  handleAsync?: (
    name: string,
    outcome: AsyncOutcome<any>,
    socket: LiveComponentSocket<TContext, TInfos>
  ) => void | Promise<void>;
  render(context: TContext, meta: LiveComponentMeta): LiveViewTemplate | Promise<LiveViewTemplate>;
}

/**
 * Creates a `LiveComponent` given the `CreateLiveComponentParams` and shape of the `LiveContext`, `LiveEvent` and `LiveInfo`.
 * @param params the `CreateLiveComponentParams` with optionally implemented methods for each
 * @returns the `LiveComponent` instance
 * @example
 * ```tsx
 * import { createLiveComponent } from "liveviewjs";
 *
 * export const badgeComponent = createLiveComponent<{ label: string; clicks: number }, { type: "bump" }>({
 *   mount(socket) {
 *     socket.assign({ clicks: 0 });
 *   },
 *   handleEvent(event, socket) {
 *     if (event.type === "bump") socket.assign({ clicks: socket.context.clicks + 1 });
 *   },
 *   render(ctx, meta) {
 *     return <button type="button" phx-click="bump" phx-target={meta.myself}>{ctx.label}: {ctx.clicks}</button>;
 *   },
 * });
 * ```
 */
export const createLiveComponent = <
  TContext extends LiveContext = AnyLiveContext,
  TEvents extends LiveEvent = AnyLiveEvent,
  TInfos extends LiveInfo = AnyLiveInfo
>(
  params: CreateLiveComponentParams<TContext, TEvents, TInfos>
): LiveComponent<TContext, TEvents, TInfos> => {
  // calculate the component's hash
  const hash = hashLiveComponent(params);
  return {
    hash,
    // default imps
    mount: () => {},
    update: () => {},
    // replace default impls with params if they are defined
    ...params,
  };
};

/**
 * Calculates the "hash" (opaque string) of a `LiveComponent` given its `CreateLiveComponentParams`.
 * @param c
 * @returns
 */
export function hashLiveComponent<
  TContext extends LiveContext = AnyLiveContext,
  TEvents extends LiveEvent = AnyLiveEvent,
  TInfos extends LiveInfo = AnyLiveInfo
>(c: CreateLiveComponentParams<TContext, TEvents, TInfos>): string {
  const code =
    (c.preload?.toString() ?? "") +
    (c.mount?.toString() ?? "") +
    (c.update?.toString() ?? "") +
    (c.render?.toString() ?? "") +
    (c.handleEvent?.toString() ?? "") +
    (c.handleAsync?.toString() ?? "");
  return bytesToHex(sha256(textEncoder.encode(code)));
}
