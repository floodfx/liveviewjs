import { FileSystemAdaptor } from "../adaptor";
import {
  AssignAsyncOptions,
  AsyncResult,
  AsyncSettleHandler,
  AsyncTaskManager,
  buildAssignAsyncLoadingPatch,
  StreamAsyncOptions,
  StreamAsyncPayload,
  UnwrapAsyncResult,
} from "../async";
import { AnyLiveContext, AnyLiveEvent, AnyLiveInfo, AnyLivePushEvent, LiveComponent, LiveContext, LiveEvent, LiveInfo } from "../live";
import { LiveStream, LiveStreamRegistry, StreamConfigureOptions, StreamInsertOptions, StreamOptions } from "../stream";
import { UploadConfig, UploadEntry } from "../upload";
import { UploadConfigOptions } from "../upload/uploadConfig";

/**
 * Mapping of non-digested logical asset paths (e.g. `"assets/app.css"`) to their latest
 * digested paths (e.g. `"assets/app-abc123.css"`), or a thunk returning the latest manifest
 * dynamically (matching Phoenix Endpoint `:cache_static_manifest_latest`).
 */
export type StaticAssetManifest =
  | Record<string, string>
  | (() => Record<string, string> | undefined);

/**
 * Implements exact Phoenix LiveView 1.2.18 `static_changed?/2` semantics:
 * - Returns `false` when `trackedStatics` is empty/missing or `latestManifest` is undefined.
 * - Strips `?query` strings from each tracked static URL.
 * - Returns `true` if any tracked static URL fails to end with either a non-digested key
 *   or digested value in `latestManifest`; otherwise returns `false`.
 */
export function computeStaticChanged(
  trackedStatics: unknown,
  latestManifest: Record<string, string> | undefined
): boolean {
  if (!Array.isArray(trackedStatics) || trackedStatics.length === 0) {
    return false;
  }
  if (!latestManifest || typeof latestManifest !== "object") {
    return false;
  }
  const entries = Object.entries(latestManifest);
  const allMatch = trackedStatics.every((rawStatic) => {
    if (typeof rawStatic !== "string") {
      return false;
    }
    const queryIdx = rawStatic.indexOf("?");
    const cleanUrl = queryIdx === -1 ? rawStatic : rawStatic.slice(0, queryIdx);
    return entries.some(
      ([nonDigested, digested]) =>
        (nonDigested.length > 0 && cleanUrl.endsWith(nonDigested)) ||
        (typeof digested === "string" && digested.length > 0 && cleanUrl.endsWith(digested))
    );
  });
  return !allMatch;
}

/**
 * Returns `true` when the connected client's `[phx-track-static]` assets no longer match
 * the server's configured `staticManifest` (matching Phoenix `static_changed?/1`).
 * Always returns `false` on disconnected HTTP renders.
 */
export function staticChanged(socket: LiveViewSocket<any, any>): boolean {
  return Boolean(socket.staticChanged);
}

/**
 * Returns the WebSocket connection params sent by the client during `phx_join`
 * (or `null` during disconnected HTTP renders), matching Phoenix `get_connect_params/1`.
 */
export function getConnectParams(socket: LiveViewSocket<any, any>): Record<string, unknown> | null {
  return socket.connectParams;
}

/**
 *  Type that enables Info events to be passed as plain strings
 */
export type Info<TInfo extends LiveInfo> = TInfo["type"] | TInfo;

/**
 * The type passed to the `consumeUploadedEntries` callback's "meta" parameter
 */
export type ConsumeUploadedEntriesMeta = {
  /**
   * The location of the file on the server (or virtual memory store path)
   */
  path: string;
  /**
   * The FileSystemAdaptor for the platform (Node, Bun, workerd, or memory)
   */
  fileSystem: FileSystemAdaptor;
  /**
   * Reads the uploaded file contents as raw bytes using the configured `FileSystemAdaptor`.
   */
  readBytes: () => Promise<Uint8Array>;
  /**
   * Reads the uploaded file contents decoded as UTF-8 text.
   */
  readText: () => Promise<string>;
  /**
   * Metadata returned by the `external` presigned uploader callback, if configured.
   */
  externalMeta?: Record<string, unknown>;
};

const consumeTextDecoder = new TextDecoder();

/**
 * Helper to construct `ConsumeUploadedEntriesMeta` consistently across server handlers.
 */
export function createConsumeUploadedEntriesMeta(
  entry: UploadEntry,
  fileSystem: FileSystemAdaptor
): ConsumeUploadedEntriesMeta {
  const filePath = entry.getTempFile();
  const externalMeta = entry.getExternalMeta();
  const readBytes = async (): Promise<Uint8Array> => {
    if (!filePath) {
      throw new Error(`No temporary file stored for upload entry "${entry.ref}"`);
    }
    if (!fileSystem.readTempFile) {
      throw new Error("Configured FileSystemAdaptor does not implement readTempFile");
    }
    const raw = await fileSystem.readTempFile(filePath);
    if (raw instanceof Uint8Array) {
      return new Uint8Array(raw.buffer, raw.byteOffset, raw.byteLength);
    }
    return new Uint8Array(raw);
  };
  return {
    path: filePath,
    fileSystem,
    readBytes,
    readText: async () => consumeTextDecoder.decode(await readBytes()),
    ...(externalMeta !== undefined ? { externalMeta } : {}),
  };
}

/**
 * Main interface to update state, interact, message, and otherwise
 * manage the lifecycle of a `LiveView`.
 *
 * The `LiveView` API (i.e. `mount`, `handleParams`, `handleInfo`, `handleEvent`)
 * are all passed `LiveViewSocket` which provide access to the current `LiveView`
 * context (via `context`) as well as various methods update the `LiveView` including
 * `assign` which updates the `LiveView`'s context (i.e. state).
 */
export interface LiveViewSocket<TContext extends LiveContext = AnyLiveContext, TInfos extends LiveInfo = AnyLiveInfo> {
  /**
   * The id of the `LiveView`
   */
  readonly id: string;
  /**
   * Whether the websocket is connected.
   * true if connected to a websocket, false for http request
   */
  readonly connected: boolean;
  /**
   * The current context (i.e. state) of the `LiveView`
   */
  readonly context: TContext;
  /**
   * The current URL of the `LiveView`
   */
  readonly url: URL;
  /**
   * Active flash messages for the current `LiveView` (e.g. `{ info: "Saved" }`).
   */
  readonly flash: Record<string, string>;
  /**
   * Whether any client `[phx-track-static]` asset URLs differ from the server's latest
   * `staticManifest` (always `false` during disconnected HTTP renders).
   */
  readonly staticChanged: boolean;
  /**
   * Connection params supplied by the client on WebSocket `phx_join`, or `null` during
   * disconnected HTTP renders.
   */
  readonly connectParams: Record<string, unknown> | null;
  /**
   * `assign` is used to update the context (i.e. state) of the `LiveView`.
   * Accepts either a partial context object or a functional updater receiving the current readonly context.
   * @param context a `Partial` of the LiveView's context or updater function
   */
  assign(context: Partial<TContext> | ((context: Readonly<TContext>) => Partial<TContext>)): void;
  /**
   * Marks any set properties as temporary and will be reset to the given
   * value after the next render cycle.  Typically used to ensure large but
   * infrequently updated values are not kept in memory.
   *
   * @param context a partial of the context that should be temporary and the value to reset it to
   */
  tempAssign(context: Partial<TContext>): void;
  /**
   * Updates the `<title>` tag of the `LiveView` page.  Requires using the
   * `live_title` helper in rendering the page.
   *
   * @param newPageTitle the new text value of the page - note the prefix and suffix will not be changed
   */
  pageTitle(newPageTitle: string): void;
  /**
   * Pushes and event (possibly with data) from the server to the client.  Requires
   * either a `window.addEventListener` defined for that event or a client `Hook`
   * to be defined and to be listening for the event via `this.handleEvent` callback.
   *
   * @param pushEvent the event to push to the client
   */
  pushEvent(pushEvent: AnyLivePushEvent): void;
  /**
   * Attaches a JSON reply payload (`r`) to the outgoing `phx_reply` for the current event,
   * delivered to a client hook's `this.pushEvent(event, payload, (reply, ref) => ...)` callback
   * (matching Phoenix `{:reply, map, socket}`).
   */
  reply(payload: Record<string, unknown>): void;
  /**
   * Updates the LiveView's browser URL with the given path and query parameters.
   *
   * @param path the path whose query params are being updated
   * @param params the query params to update the path with
   * @param replaceHistory whether to replace the current history entry or push a new one (defaults to false)
   */
  pushPatch(path: string, params?: URLSearchParams, replaceHistory?: boolean): Promise<void>;
  /**
   * Shuts down the current `LiveView` and loads another `LiveView` over the existing WebSocket
   * without a full HTTP page reload. Transfers active flash messages via a signed token.
   */
  pushNavigate(path: string, params?: URLSearchParams, replaceHistory?: boolean): Promise<void>;
  /**
   * Alias for `pushNavigate`. Shuts down the current `LiveView` and loads another `LiveView`
   * in its place without reloading the whole page.
   *
   * @param path the path whose query params are being updated
   * @param params the query params to update the path with
   * @param replaceHistory whether to replace the current history entry or push a new one (defaults to false)
   */
  pushRedirect(path: string, params?: URLSearchParams, replaceHistory?: boolean): Promise<void>;
  /**
   * Add flash to the socket for a given key and value.
   * @param key the key to add the flash to
   * @param value the flash value
   */
  putFlash(key: string, value: string): Promise<void>;
  /**
   * Clears a specific flash key or all active flash messages when `key` is omitted.
   */
  clearFlash(key?: string): Promise<void>;
  /**
   * Send an internal event (a.k.a "Info") to the LiveView's `handleInfo` method
   *
   * @param event the event to send to `handleInfo`
   */
  sendInfo(info: Info<TInfos>): void;
  /**
   * Updates a mounted stateful `LiveComponent`'s assigns and includes its diff
   * in the outgoing reply/diff.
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
   * Subscribe to the given topic using pub/sub. Events published to this topic
   * will be delivered to `handleInfo`.
   *
   * @param topic the topic to subscribe this `LiveView`to
   */
  subscribe(topic: string): Promise<void>;
  /**
   * Unsubscribe this `LiveView` from a previously subscribed pub/sub topic.
   *
   * @param topic the topic to unsubscribe from
   */
  unsubscribe(topic: string): Promise<void>;
  /**
   * Allows file uploads for the given `LiveView`and configures the upload
   * options (filetypes, size, etc).
   * @param name the name of the upload
   * @param options the options for the upload (optional)
   */
  allowUpload(name: string, options?: UploadConfigOptions): Promise<void>;
  /**
   * Cancels the file upload for a given UploadConfig by config name and file ref.
   * @param name the name of the upload from which to cancel
   * @param ref the ref of the upload entry to cancel
   */
  cancelUpload(configName: string, ref: string): Promise<void>;
  /**
   * Consume the uploaded files for a given UploadConfig (by name). This
   * should only be called after the form's "save" event has occurred which
   * guarantees all the files for the upload have been fully uploaded.
   * @param name the name of the upload from which to consume
   * @param fn the callback to run for each entry
   * @returns an array of promises based on the return type of the callback function
   * @throws if any of the entries are not fully uploaded (i.e. completed)
   */
  consumeUploadedEntries<T>(
    configName: string,
    fn: (meta: ConsumeUploadedEntriesMeta, entry: UploadEntry) => Promise<T>
  ): Promise<T[]>;
  /**
   * Returns two sets of files that are being uploaded, those `completed` and
   * those `inProgress` for a given UploadConfig (by name).  Unlike `consumeUploadedEntries`,
   * this does not require the form's "save" event to have occurred and will not
   * throw if any of the entries are not fully uploaded.
   * @param name the name of the upload from which to get the entries
   * @returns an object with `completed` and `inProgress` entries
   */
  uploadedEntries(configName: string): Promise<{
    completed: UploadEntry[];
    inProgress: UploadEntry[];
  }>;
  /**
   * Configures a stream (such as custom `domId` generation) before items are streamed.
   */
  streamConfigure<T = any>(name: string, options: StreamConfigureOptions<T>): void;
  /**
   * Streams a collection of items to the client (creating the stream if not yet defined).
   */
  stream<T = any>(name: string, items: Iterable<T>, options?: StreamOptions<T>): void;
  /**
   * Inserts a new item or updates an existing item in a previously defined stream.
   */
  streamInsert<T = any>(name: string, item: T, options?: StreamInsertOptions): void;
  /**
   * Deletes an item from a stream using its configured `domId` function.
   */
  streamDelete<T = any>(name: string, item: T): void;
  /**
   * Deletes an item from a stream by its precomputed DOM ID.
   */
  streamDeleteByDomId(name: string, domId: string): void;
  /**
   * Assigns one or more `AsyncResult` context keys asynchronously.
   * Sets loading state immediately (preserving prior `ok` values unless `reset` is true)
   * and spawns the background task only when the WebSocket is connected.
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
   * Starts a named background async task (only when connected). When `onSettle` is
   * provided, the typed outcome is delivered directly to that colocated callback;
   * otherwise it falls back to the LiveView's `handleAsync(name, outcome, socket)` callback.
   */
  startAsync<T = unknown>(
    name: string,
    taskFn: (signal: AbortSignal) => Promise<T>,
    onSettle?: AsyncSettleHandler<T, LiveViewSocket<TContext, TInfos>>
  ): void;
  /**
   * Asynchronously populates or updates stream `name` while tracking loading, ok, and failed
   * states on `socket.context[opts?.assignKey ?? name]` as an `AsyncResult<true>`.
   *
   * Mirrors Phoenix LiveView 1.2.18 `stream_async/4` ergonomics:
   * - Synchronously ensures stream `name` exists (so `meta.streams[name]` is always safe to render)
   *   and sets `socket.context[opts?.assignKey ?? name]` to `AsyncResult.loading` (preserving prior
   *   `ok` state as `reloading` unless `opts.reset` is `true`).
   * - Spawns `fn({ signal })` only when the WebSocket is connected (never during HTTP SSR).
   * - On resolve, inserts items into stream `name` and transitions the `AsyncResult` to `ok(true)`
   *   in the same diff flush.
   * - On non-abort rejection, transitions the `AsyncResult` to `failed(prev, err)` and calls
   *   `opts.onError` if provided.
   * - Aborts `signal` on replacement, `socket.cancelAsync(name)`, or WebSocket disconnect.
   *
   * @example
   * ```tsx
   * mount(socket) {
   *   socket.streamAsync(
   *     "posts",
   *     async ({ signal }) => {
   *       const res = await fetch("/api/posts", { signal });
   *       return (await res.json()) as Post[];
   *     },
   *     { limit: 25 }
   *   );
   * }
   *
   * render(ctx, meta) {
   *   return (
   *     <AsyncResult
   *       of={ctx.posts}
   *       loading={<p>Loading posts...</p>}
   *       failed={(err) => <p>Failed: {err}</p>}
   *     >
   *       {() => (
   *         <ul id="posts" phx-update="stream">
   *           {meta.streams.posts.map(([domId, post]) => (
   *             <li id={domId}>{post.title}</li>
   *           ))}
   *         </ul>
   *       )}
   *     </AsyncResult>
   *   );
   * }
   * ```
   */
  streamAsync<T = any>(
    name: string,
    fn: (ctx: { signal: AbortSignal }) => Promise<StreamAsyncPayload<T>>,
    opts?: StreamAsyncOptions<T>
  ): void;
  /**
   * Cancels an in-flight `assignAsync`, `startAsync`, or `streamAsync` task, aborting its
   * `AbortSignal`, suppressing stale completions, and clearing loading state on matching
   * `AsyncResult` assigns.
   */
  cancelAsync(nameOrKey: string): void;
}

abstract class BaseLiveViewSocket<TContext extends LiveContext = AnyLiveContext, TInfo extends LiveInfo = AnyLiveInfo>
  implements LiveViewSocket<TContext, TInfo>
{
  abstract url: URL;
  abstract connected: boolean;
  abstract id: string;

  private _context: TContext;
  private _tempContext: Partial<TContext> = {}; // values to reset the context to post render cycle
  private _streams: LiveStreamRegistry = new LiveStreamRegistry();
  protected _asyncManager?: AsyncTaskManager;

  get flash(): Record<string, string> {
    return {};
  }

  get staticChanged(): boolean {
    return false;
  }

  get connectParams(): Record<string, unknown> | null {
    return null;
  }

  get context(): TContext {
    return structuredClone(this._context || ({} as TContext));
  }

  assign(context: Partial<TContext> | ((context: Readonly<TContext>) => Partial<TContext>)) {
    const current = this.context;
    const patch = typeof context === "function" ? context(current) : context;
    this._context = {
      ...current,
      ...patch,
    };
  }

  tempAssign(tempContext: Partial<TContext>) {
    this._tempContext = {
      ...this._tempContext,
      ...tempContext,
    };
  }

  pageTitle(newPageTitle: string) {
    // no-op
  }
  pushEvent(pushEvent: AnyLivePushEvent) {
    // no-op
  }
  reply(_payload: Record<string, unknown>) {
    // no-op
  }
  pushPatch(path: string, params?: URLSearchParams, replaceHistory?: boolean) {
    // no-op
    // istanbul ignore next
    return Promise.resolve();
  }
  pushNavigate(path: string, params?: URLSearchParams, replaceHistory?: boolean) {
    return this.pushRedirect(path, params, replaceHistory);
  }
  pushRedirect(path: string, params?: URLSearchParams, replaceHistory?: boolean) {
    // no-op
    // istanbul ignore next
    return Promise.resolve();
  }
  putFlash(key: string, value: string) {
    // no-op
    // istanbul ignore next
    return Promise.resolve();
  }
  clearFlash(_key?: string) {
    // no-op
    // istanbul ignore next
    return Promise.resolve();
  }
  sendInfo(info: Info<TInfo>) {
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
    // no-op
    // istanbul ignore next
    return Promise.resolve();
  }
  subscribe(topic: string) {
    // no-op
    // istanbul ignore next
    return Promise.resolve();
  }
  unsubscribe(topic: string) {
    // no-op
    // istanbul ignore next
    return Promise.resolve();
  }
  allowUpload(name: string, options?: UploadConfigOptions): Promise<void> {
    // no-op
    // istanbul ignore next
    return Promise.resolve();
  }
  cancelUpload(configName: string, ref: string): Promise<void> {
    // no-op
    // istanbul ignore next
    return Promise.resolve();
  }
  consumeUploadedEntries<T>(
    configName: string,
    fn: (meta: ConsumeUploadedEntriesMeta, entry: UploadEntry) => Promise<T>
  ): Promise<T[]> {
    // no-op
    // istanbul ignore next
    return Promise.resolve([]);
  }
  uploadedEntries(configName: string): Promise<{ completed: UploadEntry[]; inProgress: UploadEntry[] }> {
    // no-op
    // istanbul ignore next
    return Promise.resolve({ completed: [], inProgress: [] });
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

  getStream<T = any>(name: string): LiveStream<T> | undefined {
    return this._streams.getStream<T>(name);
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
    onSettle?: AsyncSettleHandler<T, LiveViewSocket<TContext, TInfo>>
  ): void {
    if (this.connected && this._asyncManager) {
      this._asyncManager.startTask(name, taskFn, onSettle);
    }
  }

  streamAsync<T = any>(
    name: string,
    fn: (ctx: { signal: AbortSignal }) => Promise<StreamAsyncPayload<T>>,
    opts?: StreamAsyncOptions<T>
  ): void {
    const assignKey = opts?.assignKey ?? name;
    if (!this._streams.getStream(name)) {
      this._streams.stream(name, [], opts?.domId ? { domId: opts.domId } : undefined);
    }
    const patch = buildAssignAsyncLoadingPatch(
      this.context as Record<string, any>,
      [assignKey],
      opts?.reset !== undefined ? { reset: opts.reset } : undefined
    );
    this.assign(patch as Partial<TContext>);
    if (this.connected && this._asyncManager) {
      this._asyncManager.startStream(name, assignKey, fn, opts);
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

  updateContextWithTempAssigns() {
    if (Object.keys(this._tempContext).length > 0) {
      this.assign(this._tempContext);
    }
  }
}

/**
 * Used to render Http requests for `LiveView`s.  Only support setting the context via
 * `assign` and reading the context via `context`.
 */
export class HttpLiveViewSocket<
  TContext extends LiveContext = AnyLiveContext,
  TInfo extends LiveInfo = AnyLiveInfo
> extends BaseLiveViewSocket<TContext, TInfo> {
  readonly id: string;
  readonly connected: boolean = false;
  readonly uploadConfigs: { [name: string]: UploadConfig } = {};
  readonly url: URL;

  private _redirect: { to: string; replace: boolean } | undefined;
  private _pageTitle: string | undefined;
  private _flash: Record<string, string>;

  constructor(id: string, url: URL, initialFlash: Record<string, string> = {}) {
    super();
    this.id = id;
    this.url = url;
    this._flash = { ...initialFlash };
  }

  get redirect(): { to: string; replace: boolean } | undefined {
    return this._redirect;
  }

  get currentPageTitle(): string | undefined {
    return this._pageTitle;
  }

  override get flash(): Record<string, string> {
    return { ...this._flash };
  }

  override pageTitle(newPageTitle: string) {
    this._pageTitle = newPageTitle;
  }

  override putFlash(key: string, value: string) {
    this._flash[key] = value;
    return Promise.resolve();
  }

  override clearFlash(key?: string) {
    if (key === undefined) {
      this._flash = {};
    } else {
      delete this._flash[key];
    }
    return Promise.resolve();
  }

  override pushNavigate(path: string, params?: URLSearchParams, replaceHistory?: boolean) {
    return this.pushRedirect(path, params, replaceHistory);
  }

  override pushRedirect(path: string, params?: URLSearchParams, replaceHistory?: boolean) {
    const to = params ? `${path}?${params}` : path;
    this._redirect = {
      to,
      replace: replaceHistory || false,
    };
    return Promise.resolve();
  }

  override allowUpload(name: string, options?: UploadConfigOptions | undefined): Promise<void> {
    this.uploadConfigs[name] = new UploadConfig(name, options);
    return Promise.resolve();
  }
}

/**
 * Delegate interface implemented by `WsHandler` (or test harnesses) to handle
 * side-effecting operations invoked on a connected `WsLiveViewSocket`.
 */
export interface WsSocketHost<TInfo extends LiveInfo = AnyLiveInfo> {
  pageTitle(newPageTitle: string): void;
  pushEvent(pushEvent: AnyLivePushEvent): void;
  pushPatch(path: string, params?: URLSearchParams, replaceHistory?: boolean): void | Promise<void>;
  pushRedirect(path: string, params?: URLSearchParams, replaceHistory?: boolean): void | Promise<void>;
  putFlash(key: string, value: string): void | Promise<void>;
  sendInfo(info: Info<TInfo>): void;
  subscribe(topic: string): void | Promise<void>;
  unsubscribe?(topic: string): void | Promise<void>;
  allowUpload(name: string, options?: UploadConfigOptions): void | Promise<void>;
  cancelUpload(configName: string, ref: string): void | Promise<void>;
  consumeUploadedEntries<T>(
    configName: string,
    fn: (meta: ConsumeUploadedEntriesMeta, entry: UploadEntry) => Promise<T>
  ): Promise<T[]>;
  uploadedEntries(configName: string): Promise<{ completed: UploadEntry[]; inProgress: UploadEntry[] }>;
  sendUpdate?<
    TChildContext extends LiveContext = AnyLiveContext,
    TChildEvent extends LiveEvent = AnyLiveEvent,
    TChildInfo extends LiveInfo = AnyLiveInfo
  >(
    component: LiveComponent<TChildContext, TChildEvent, TChildInfo>,
    assigns: Partial<TChildContext> & { id: string | number }
  ): Promise<void>;
  clearFlash?(key?: string): void | Promise<void>;
  getFlash?(): Record<string, string>;
  redirect?(to: string): void | Promise<void>;
  reply?(payload: Record<string, unknown>): void;
}

/**
 * Full implementation used once a `LiveView` is mounted to a WebSocket.
 * Delegates connection-scoped side effects to its `WsSocketHost` (provided by `WsHandler`).
 */
export class WsLiveViewSocket<
  TContext extends LiveContext = AnyLiveContext,
  TInfo extends LiveInfo = AnyLiveInfo
> extends BaseLiveViewSocket<TContext, TInfo> {
  readonly id: string;
  readonly connected: boolean = true;
  private _url: URL;
  private readonly host: WsSocketHost<TInfo>;
  private replyOverride?: (payload: Record<string, unknown>) => void;
  private unsubscribeOverride?: (topic: string) => Promise<void> | void;
  private _staticChanged: boolean = false;
  private _connectParams: Record<string, unknown> | null = null;

  constructor(id: string, url: URL, host: WsSocketHost<TInfo>) {
    super();
    this.id = id;
    this._url = url;
    this.host = host;
  }

  get url(): URL {
    return this._url;
  }

  /**
   * Internal helper used by `WsHandler` when `live_patch` updates the active URL.
   */
  setUrl(nextUrl: URL): void {
    this._url = nextUrl;
  }

  /**
   * Internal helper used by `WsHandler` to bind the connected `AsyncTaskManager`.
   */
  setAsyncManager(manager: AsyncTaskManager): void {
    this._asyncManager = manager;
  }

  /**
   * Internal helper used by `WsHandler` to bind the event reply callback (`r`).
   */
  setReplyCallback(callback: (payload: Record<string, unknown>) => void): void {
    this.replyOverride = callback;
  }

  /**
   * Internal helper used by `WsHandler` to bind the PubSub `unsubscribe` callback.
   */
  setUnsubscribeCallback(callback: (topic: string) => Promise<void> | void): void {
    this.unsubscribeOverride = callback;
  }

  /**
   * Internal helper used by `WsHandler` to populate `staticChanged` and `connectParams` on WS join.
   */
  setConnectInfo(isStaticChanged: boolean, connectParams: Record<string, unknown>): void {
    this._staticChanged = isStaticChanged;
    this._connectParams = structuredClone(connectParams);
  }

  override get staticChanged(): boolean {
    return this._staticChanged;
  }

  override get connectParams(): Record<string, unknown> | null {
    return this._connectParams ? structuredClone(this._connectParams) : null;
  }

  override get flash(): Record<string, string> {
    return this.host.getFlash ? { ...this.host.getFlash() } : {};
  }

  override async putFlash(key: string, value: string) {
    await this.host.putFlash(key, value);
  }

  override async clearFlash(key?: string) {
    if (this.host.clearFlash) {
      await this.host.clearFlash(key);
    }
  }

  override pageTitle(newPageTitle: string) {
    this.host.pageTitle(newPageTitle);
  }

  override pushEvent(pushEvent: AnyLivePushEvent) {
    this.host.pushEvent(pushEvent);
  }

  override reply(payload: Record<string, unknown>) {
    const fn = this.replyOverride ?? this.host.reply;
    if (fn) {
      fn(payload);
    }
  }

  override async pushPatch(path: string, params?: URLSearchParams, replaceHistory: boolean = false) {
    await this.host.pushPatch(path, params, replaceHistory);
  }

  override async pushNavigate(path: string, params?: URLSearchParams, replaceHistory: boolean = false) {
    await this.host.pushRedirect(path, params, replaceHistory);
  }

  override async pushRedirect(path: string, params?: URLSearchParams, replaceHistory: boolean = false) {
    await this.host.pushRedirect(path, params, replaceHistory);
  }

  /**
   * Triggers a full HTTP redirect on the connected client (`{ redirect: { to } }`).
   */
  async redirect(to: string): Promise<void> {
    if (this.host.redirect) {
      await this.host.redirect(to);
    }
  }

  override sendInfo(info: Info<TInfo>): void {
    this.host.sendInfo(info);
  }

  override async sendUpdate<
    TChildContext extends LiveContext = AnyLiveContext,
    TChildEvent extends LiveEvent = AnyLiveEvent,
    TChildInfo extends LiveInfo = AnyLiveInfo
  >(
    component: LiveComponent<TChildContext, TChildEvent, TChildInfo>,
    assigns: Partial<TChildContext> & { id: string | number }
  ): Promise<void> {
    if (this.host.sendUpdate) {
      await this.host.sendUpdate(component, assigns);
    }
  }

  override async subscribe(topic: string) {
    await this.host.subscribe(topic);
  }

  override async unsubscribe(topic: string) {
    const fn = this.unsubscribeOverride ?? this.host.unsubscribe;
    if (fn) {
      await fn(topic);
    }
  }

  override async allowUpload(name: string, options?: UploadConfigOptions | undefined): Promise<void> {
    await this.host.allowUpload(name, options);
  }

  override async cancelUpload(configName: string, ref: string): Promise<void> {
    await this.host.cancelUpload(configName, ref);
  }

  override async consumeUploadedEntries<T>(
    configName: string,
    fn: (meta: ConsumeUploadedEntriesMeta, entry: UploadEntry) => Promise<T>
  ): Promise<T[]> {
    return await this.host.consumeUploadedEntries<T>(configName, fn);
  }

  override async uploadedEntries(configName: string): Promise<{ completed: UploadEntry[]; inProgress: UploadEntry[] }> {
    return await this.host.uploadedEntries(configName);
  }
}
