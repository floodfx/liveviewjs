import {
  AnyLiveContext,
  AnyLiveEvent,
  AnyLiveInfo,
  AnyLivePushEvent,
  hashLiveComponent,
  LiveComponent,
  LiveContext,
  LiveViewTemplate,
  WsLiveComponentSocket,
} from "../../../server/live";
import {
  deepDiff,
  HtmlSafeString,
  Parts,
  preserveEmptyComprehensions,
  stripStreamPayloadsForStorage,
} from "../../../server/templates";
import {
  AsyncTaskCompletion,
  AsyncTaskManager,
  buildAssignAsyncSettledPatch,
} from "../../../server/async";
import { LiveStreamRegistry } from "../../../server/stream";
import { Info } from "../liveSocket";

/**
 * State kept for each `LiveComponent` instance.
 */
export interface LiveComponentState<TContext extends LiveContext = AnyLiveContext> {
  /**
   * id (`${hash}_${params.id}`) of the component which is used to uniquely identify it
   * across the entire application.
   */
  id: string;
  /**
   * The user-supplied id passed to `live_component`.
   */
  pid: string | number;
  /**
   * The last calculated state of the component.
   */
  context: TContext;
  /**
   * The last `Parts` tree rendered by the component.
   */
  parts: Parts;
  /**
   * The last `Parts` tree sent to the client for this component (`undefined` until first flush).
   */
  lastSentParts?: Parts;
  /**
   * The internal componentId as calculated by the component manager as an
   * index into when the component was parsed via render.
   */
  cid: number;
  /**
   * The hash of the component (based on the serialized code), used for grouping components of the
   * same type together and running `handleEvent`s.
   */
  hash: string;
  /**
   * Whether this component has been rendered/updated since the last flush.
   */
  dirty: boolean;
  /**
   * Whether this component's initial full render has already been sent to the client.
   */
  sent: boolean;
  /**
   * Canonical fingerprint of the static structure of `parts`, used for Phoenix 1.2.x
   * sibling CID static sharing (`s: cid` / `s: -cid`).
   */
  staticFingerprint: string;
  /**
   * Component-scoped stream registry (refs prefixed with `${cid}-`).
   */
  streams: LiveStreamRegistry;
  /**
   * Component-scoped async task manager (aborted on CID destroy or parent disconnect).
   */
  asyncTasks: AsyncTaskManager;
}

export interface ComponentDiffFlush {
  c?: Parts;
  previousComponents: Record<string, Parts>;
}

function ensureComponentRoot(parts: Parts): Parts {
  if (parts.s !== undefined && parts.r === undefined) {
    return { ...parts, r: 1 };
  }
  return parts;
}

function extractStaticShape(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(extractStaticShape);
  }
  if (!value || typeof value !== "object") {
    return null;
  }
  const node = value as Parts;
  const shape: Parts = {};
  for (const key of Object.keys(node).sort()) {
    const entry = node[key];
    if (key === "s") {
      shape.s = entry;
    } else if (key === "r") {
      shape.r = entry;
    } else if (key === "d") {
      // Comprehensions have dynamic length; only share statics when top-level & sub-shapes match.
      shape.d = true;
    } else if (entry && typeof entry === "object") {
      shape[key] = extractStaticShape(entry);
    } else {
      shape[key] = "$";
    }
  }
  return shape;
}

function extractStaticFingerprint(parts: Parts): string {
  return JSON.stringify(extractStaticShape(parts));
}

function stripSharedStatics(parts: Parts, linkedCid?: number): Parts {
  const out: Parts = {};
  for (const [key, value] of Object.entries(parts)) {
    if (key === "s" || key === "r") {
      continue;
    }
    if (value && typeof value === "object" && !Array.isArray(value)) {
      const child = value as Parts;
      if (Array.isArray(child.d)) {
        // Preserve comprehension data while dropping duplicate static template
        const copy: Parts = { d: child.d };
        out[key] = copy;
      } else {
        out[key] = stripSharedStatics(child);
      }
    } else {
      out[key] = value;
    }
  }
  if (linkedCid !== undefined) {
    out.s = linkedCid;
  }
  return out;
}

function componentHash(c: LiveComponent<any, any, any>): string {
  return c.hash ?? hashLiveComponent(c);
}

/**
 * The LiveComponentsContext is used to manage the lifecycle of `LiveComponent`s
 * for a `LiveView` instance.
 */
export class LiveComponentsContext {
  #hashToComponent: { [key: string]: LiveComponent<any> } = {};
  #idToState: { [key: string]: LiveComponentState } = {};
  #cidIndex = 1;
  #joinId: string;
  #onSendInfo: (info: Info<AnyLiveInfo>) => void;
  #onPushEvent: (event: AnyLivePushEvent) => void;
  #onAsyncComplete?: (cid: number, completion: AsyncTaskCompletion) => void;
  #onReply?: (payload: Record<string, unknown>) => void;

  constructor(
    joinId: string,
    onSendInfo: (info: Info<AnyLiveInfo>) => void,
    onPushEvent: (event: AnyLivePushEvent) => void,
    onAsyncComplete?: (cid: number, completion: AsyncTaskCompletion) => void,
    onReply?: (payload: Record<string, unknown>) => void
  ) {
    this.#joinId = joinId;
    this.#onSendInfo = onSendInfo;
    this.#onPushEvent = onPushEvent;
    this.#onAsyncComplete = onAsyncComplete;
    this.#onReply = onReply;
  }

  /**
   * Returns an array of all the LiveComponent instances.
   */
  all(): LiveComponentState[] {
    return Object.values(this.#idToState);
  }

  /**
   * Batch-loads multiple instances of the same `LiveComponent`, calling `preload`
   * once for all items before running each component's lifecycle.
   */
  async loadMany<TContext extends LiveContext>(
    c: LiveComponent<TContext, any, any>,
    items: Array<Partial<TContext> & { id?: number | string }>
  ): Promise<LiveViewTemplate[]> {
    if (items.length === 0) {
      return [];
    }
    const pids = items.map((item) => item.id);
    const assignsList = items.map((item) => {
      const copy = { ...item };
      delete copy.id;
      return copy as Partial<TContext>;
    });
    let preloadedList: Partial<TContext>[] = assignsList;
    if (c.preload) {
      const result = await c.preload(assignsList);
      if (Array.isArray(result) && result.length === assignsList.length) {
        preloadedList = assignsList.map((orig, idx) => ({ ...orig, ...result[idx] }));
      }
    }
    const rendered: LiveViewTemplate[] = [];
    for (let i = 0; i < preloadedList.length; i++) {
      const pid = pids[i];
      const nextParams =
        pid !== undefined
          ? ({ ...preloadedList[i], id: pid } as Partial<TContext> & { id?: number | string })
          : preloadedList[i];
      rendered.push(await this.load(c, nextParams, true));
    }
    return rendered;
  }

  /**
   * `load` runs a "stateless" or "stateful" lifecycle for the given `LiveComponent` and params
   * based on the presence of an `id` param. For "stateful", components we run the lifecycle
   * and store the state of the component and use it for subsequent renders and return a "placeholder"
   * LiveViewTemplate.  For "stateless" components we run the lifecycle
   * and simply return the rendered LiveViewTemplate.
   * @param c the `LiveComponent` to load
   * @param params the params to initialize the `LiveComponent` lifecycle with
   * @param skipPreload internal flag used when `loadMany` already invoked `preload`
   */
  async load<TContext extends LiveContext>(
    c: LiveComponent<TContext, any, any>,
    params: Partial<TContext> & { id?: number | string } = {} as TContext,
    skipPreload: boolean = false
  ): Promise<LiveViewTemplate> {
    const incoming = { ...params };
    const pid = incoming.id;
    delete incoming.id; // remove id from param to use as assigns

    let incomingAssigns = incoming as Partial<TContext>;
    if (!skipPreload && c.preload) {
      const preloaded = await c.preload([incomingAssigns]);
      if (Array.isArray(preloaded) && preloaded.length === 1) {
        incomingAssigns = { ...incomingAssigns, ...preloaded[0] };
      }
    }

    // LiveComponents with "id" attributes are "stateful" which means the state of
    // context is maintained across multiple renders and it can "handleEvents"
    // Note: the id is how events are routed back to the `LiveComponent`
    if (pid !== undefined) {
      // stateful `LiveComponent`
      // lifecycle is:
      //   On First Load:
      //     preload => mount => update(socket, assigns) => render
      //   On Subsequent Loads:
      //     preload => update(socket, assigns) => render
      //   On Events:
      //     handleEvent => render

      const hash = componentHash(c);
      const id = `${hash}_${pid}`;
      let state = this.#idToState[id];

      let socket: WsLiveComponentSocket<TContext>;
      if (state === undefined) {
        // First load: initialize socket with incoming assigns, then run mount
        const cid = this.nextCid();
        const streamRegistry = new LiveStreamRegistry(`${cid}-`);
        const asyncTasks = new AsyncTaskManager((completion) => {
          this.#onAsyncComplete?.(cid, completion);
        });
        socket = this.newSocket(structuredClone(incomingAssigns) as TContext, streamRegistry, asyncTasks);
        await c.mount(socket);

        state = {
          id,
          pid,
          cid,
          hash,
          context: socket.context,
          parts: {},
          dirty: true,
          sent: false,
          staticFingerprint: "",
          streams: streamRegistry,
          asyncTasks,
        };
      } else {
        // Subsequent parent render: merge incoming parent props into existing context
        const mergedContext = {
          ...structuredClone(state.context),
          ...structuredClone(incomingAssigns),
        } as TContext;
        socket = this.newSocket(mergedContext, state.streams, state.asyncTasks);
      }

      await c.update(socket, structuredClone(incomingAssigns) as Partial<TContext>);
      const newView = await c.render({ ...socket.context }, { myself: state.cid, streams: state.streams.getStreamsObject() });
      let newParts = ensureComponentRoot(newView.partsTree(true));
      if (state.lastSentParts) {
        newParts = preserveEmptyComprehensions(state.lastSentParts, newParts);
      }

      this.saveComponent<TContext>(hash, c);
      this.saveState(id, {
        ...state,
        context: socket.context,
        parts: newParts,
        staticFingerprint: extractStaticFingerprint(newParts),
        dirty: true,
      });

      // since "stateful" components are sent back as part of the render
      // tree (under the `c` key) we return a "placeholder" HtmlSafeString
      // that includes the cid of the component
      return new HtmlSafeString([String(state.cid)], [], true);
    }

    // Stateless `LiveComponent`
    if (c.handleEvent) {
      console.warn(`a LiveComponent has a handleEvent method but no "id" attribute so it cannot be targeted.`);
    }

    const socket = this.newSocket(structuredClone(incomingAssigns) as TContext);
    await c.mount(socket);
    await c.update(socket, structuredClone(incomingAssigns) as Partial<TContext>);
    const rendered = c.render(socket.context, { myself: undefined, streams: socket.getStreams() });
    socket.pruneStreams();
    return rendered;
  }

  /**
   * Updates an already-mounted stateful `LiveComponent`'s assigns (analogous to
   * Phoenix `Phoenix.LiveView.send_update/2`), marking it dirty so its diff is
   * included in the next outgoing reply/diff.
   */
  async sendUpdate<TContext extends LiveContext>(
    c: LiveComponent<TContext, any, any>,
    assignsWithId: Partial<TContext> & { id: string | number }
  ): Promise<void> {
    const incoming = { ...assignsWithId };
    const pid = incoming.id;
    delete (incoming as { id?: string | number }).id;

    const hash = componentHash(c);
    const id = `${hash}_${pid}`;
    const state = this.#idToState[id];
    if (!state) {
      return;
    }

    let incomingAssigns = incoming as Partial<TContext>;
    if (c.preload) {
      const preloaded = await c.preload([incomingAssigns]);
      if (Array.isArray(preloaded) && preloaded.length === 1) {
        incomingAssigns = { ...incomingAssigns, ...preloaded[0] };
      }
    }

    const mergedContext = {
      ...structuredClone(state.context),
      ...structuredClone(incomingAssigns),
    } as TContext;
    const socket = this.newSocket(mergedContext, state.streams, state.asyncTasks);
    await c.update(socket, structuredClone(incomingAssigns) as Partial<TContext>);
    const newView = await c.render({ ...socket.context }, { myself: state.cid, streams: state.streams.getStreamsObject() });
    let newParts = ensureComponentRoot(newView.partsTree(true));
    if (state.lastSentParts) {
      newParts = preserveEmptyComprehensions(state.lastSentParts, newParts);
    }

    this.saveState(id, {
      ...state,
      context: socket.context,
      parts: newParts,
      staticFingerprint: extractStaticFingerprint(newParts),
      dirty: true,
    });
  }

  /**
   * handleEvent routes an event to the correct `LiveComponent` instance based on the
   * `cid` (component id), runs the handleEvent => render lifecycle,
   * saves the updated state of the component and flushes dirty component diffs.
   *
   * @param cid the component id from the client event
   * @param event the event from the client
   * @returns the flushed component diffs and previous component parts for static encoding
   */
  async handleEvent(cid: number, event: AnyLiveEvent): Promise<ComponentDiffFlush> {
    const state = this.findState(cid);
    if (state === undefined) {
      throw new Error(`Could not find component for cid:${cid}`);
    }
    const { context, id } = state;
    const c = this.findComponent(id);
    if (!c) {
      throw new Error(`Could not find component for id:${id}, cid:${cid}`);
    }

    const socket = this.newSocket(structuredClone(context) as LiveContext, state.streams, state.asyncTasks);
    if (!c.handleEvent) {
      // istanbul ignore next
      console.warn(`LiveComponent with cid:${cid} has not implemented handleEvent() method`);
    } else {
      await c.handleEvent(event, socket);
    }

    const newView = await c.render(socket.context, { myself: cid, streams: state.streams.getStreamsObject() });
    let newParts = ensureComponentRoot(newView.partsTree(true));
    const prevParts = state.lastSentParts ?? state.parts;
    newParts = preserveEmptyComprehensions(prevParts, newParts);

    this.saveState(id, {
      ...state,
      context: socket.context,
      parts: newParts,
      staticFingerprint: extractStaticFingerprint(newParts),
      dirty: true,
    });

    return this.flushDiffs();
  }

  /**
   * Handles a settled component-scoped `assignAsync` or `startAsync` completion,
   * re-rendering the component and returning flushed diffs.
   */
  async handleAsyncCompletion(cid: number, completion: AsyncTaskCompletion): Promise<ComponentDiffFlush> {
    const state = this.findState(cid);
    if (state === undefined) {
      return { c: undefined, previousComponents: {} };
    }
    const { context, id } = state;
    const c = this.findComponent(id);
    if (!c) {
      return { c: undefined, previousComponents: {} };
    }

    const socket = this.newSocket(structuredClone(context) as LiveContext, state.streams, state.asyncTasks);
    if (completion.kind === "assign" && completion.keys) {
      const patch = buildAssignAsyncSettledPatch(socket.context, completion.keys, completion.outcome);
      socket.assign(patch);
    } else if (completion.kind === "start") {
      if (completion.onSettle) {
        await completion.onSettle(completion.outcome, socket);
      } else if (c.handleAsync) {
        await c.handleAsync(completion.name, completion.outcome, socket);
      }
    }

    const newView = await c.render(socket.context, { myself: cid, streams: state.streams.getStreamsObject() });
    let newParts = ensureComponentRoot(newView.partsTree(true));
    const prevParts = state.lastSentParts ?? state.parts;
    newParts = preserveEmptyComprehensions(prevParts, newParts);

    this.saveState(id, {
      ...state,
      context: socket.context,
      parts: newParts,
      staticFingerprint: extractStaticFingerprint(newParts),
      dirty: true,
    });

    return this.flushDiffs();
  }

  /**
   * Computes minimal `c` diffs for all dirty components (with Phoenix 1.2.x sibling
   * CID static sharing for newly rendered components) and advances `lastSentParts`.
   */
  flushDiffs(): ComponentDiffFlush {
    const allStates = Object.values(this.#idToState).sort((a, b) => a.cid - b.cid);
    const dirtyStates = allStates.filter((lc) => lc.dirty);
    if (dirtyStates.length === 0) {
      return { c: undefined, previousComponents: {} };
    }

    // Track already-sent live components for negative sibling CID static references (`s: -cid`)
    const sentByKey = new Map<string, number>();
    for (const lc of allStates) {
      if (lc.sent && lc.staticFingerprint) {
        const key = `${lc.hash}:${lc.staticFingerprint}`;
        if (!sentByKey.has(key)) {
          sentByKey.set(key, lc.cid);
        }
      }
    }

    // Track newly-rendered components in this batch for positive sibling CID references (`s: cid`)
    const batchByKey = new Map<string, number>();
    const cParts: Parts = {};
    const previousComponents: Record<string, Parts> = {};

    for (const lc of dirtyStates) {
      const key = `${lc.hash}:${lc.staticFingerprint}`;
      if (!lc.sent) {
        const existingCid = sentByKey.get(key);
        const batchCid = batchByKey.get(key);
        if (existingCid !== undefined && existingCid !== lc.cid) {
          cParts[String(lc.cid)] = stripSharedStatics(structuredClone(lc.parts), -existingCid);
        } else if (batchCid !== undefined && batchCid !== lc.cid) {
          cParts[String(lc.cid)] = stripSharedStatics(structuredClone(lc.parts), batchCid);
        } else {
          cParts[String(lc.cid)] = structuredClone(lc.parts);
          batchByKey.set(key, lc.cid);
        }
      } else {
        const prev = lc.lastSentParts ?? {};
        previousComponents[String(lc.cid)] = prev;
        const diff = deepDiff(prev, lc.parts);
        if (Object.keys(diff).length > 0) {
          cParts[String(lc.cid)] = diff;
        }
      }

      lc.lastSentParts = stripStreamPayloadsForStorage(lc.parts, lc.lastSentParts);
      lc.sent = true;
      lc.dirty = false;
    }

    return {
      c: Object.keys(cParts).length > 0 ? cParts : undefined,
      previousComponents,
    };
  }

  /**
   * Prunes pending stream mutations across all stateful components after a render cycle.
   */
  pruneStreams(): void {
    for (const state of Object.values(this.#idToState)) {
      state.streams.pruneAll();
    }
  }

  /**
   * Aborts all in-flight async tasks across all stateful components (on view disconnect).
   */
  abortAllAsync(): void {
    for (const state of Object.values(this.#idToState)) {
      state.asyncTasks.abortAll();
    }
  }

  /**
   * Removes destroyed component states by CID (handling `cids_will_destroy` / `cids_destroyed`).
   */
  destroyCids(cids: number[]): number[] {
    const cidSet = new Set(cids);
    const removed: number[] = [];
    for (const [id, state] of Object.entries(this.#idToState)) {
      if (cidSet.has(state.cid)) {
        state.asyncTasks.abortAll();
        removed.push(state.cid);
        delete this.#idToState[id];
      }
    }
    return removed;
  }

  private findComponent(id: string): LiveComponent | undefined {
    const state = this.#idToState[id];
    if (state) {
      return this.#hashToComponent[state.hash];
    }
    return undefined;
  }

  private saveComponent<TContext extends AnyLiveContext>(hash: string, component: LiveComponent<TContext>): void {
    if (!this.#hashToComponent[hash]) {
      this.#hashToComponent[hash] = component;
    }
  }

  private findState(cid: number): LiveComponentState | undefined {
    return Object.values(this.#idToState).find((state) => state.cid === cid);
  }

  private saveState(id: string, state: LiveComponentState): void {
    this.#idToState[id] = state;
  }

  private newSocket<TContext extends LiveContext = AnyLiveContext>(
    context: TContext,
    streamRegistry?: LiveStreamRegistry,
    asyncTasks?: AsyncTaskManager
  ) {
    return new WsLiveComponentSocket(
      this.#joinId,
      context,
      (info) => this.#onSendInfo(info),
      (event) => this.#onPushEvent(event),
      (component, assigns) => this.sendUpdate(component, assigns),
      streamRegistry,
      asyncTasks,
      (payload) => this.#onReply?.(payload)
    );
  }

  private nextCid() {
    return this.#cidIndex++;
  }
}
