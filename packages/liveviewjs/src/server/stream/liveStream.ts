import { HtmlSafeString, StreamHtmlSafeString, StreamTemplateInfo } from "../templates/htmlSafeString";

export interface StreamConfigureOptions<T = any> {
  /**
   * Custom DOM ID generator for stream items. Defaults to `` `${name}-${item.id}` ``.
   */
  domId?: (item: T) => string;
}

export interface StreamOptions<T = any> {
  /**
   * Index at which to insert items on the client (`-1` appends, `0` prepends).
   */
  at?: number;
  /**
   * When `true`, removes all previously streamed client items for this stream before inserting.
   */
  reset?: boolean;
  /**
   * Maximum number of items to retain in the DOM on the client.
   * Positive limits prune from the end; negative limits prune from the start.
   */
  limit?: number;
  /**
   * Custom DOM ID generator (only used when creating a new stream that was not pre-configured).
   */
  domId?: (item: T) => string;
  /**
   * When `true`, only updates items that already exist in the client DOM without inserting new ones.
   */
  updateOnly?: boolean;
}

export interface StreamInsertOptions {
  /**
   * Index at which to insert the item on the client (`-1` appends, `0` prepends). Defaults to `-1`.
   */
  at?: number;
  /**
   * Maximum number of items to retain in the DOM on the client.
   */
  limit?: number;
  /**
   * When `true`, only updates the item if it already exists in the client DOM. Defaults to `false`.
   */
  updateOnly?: boolean;
}

export type StreamInsertTuple = [domId: string, at: number, limit: number | null, updateOnly: boolean | null];

export type StreamWireAnnotation =
  | [ref: string, inserts: StreamInsertTuple[], deletes: string[]]
  | [ref: string, inserts: StreamInsertTuple[], deletes: string[], reset: true];

export interface LiveStreamInsertEntry<T = any> {
  readonly domId: string;
  readonly at: number;
  readonly item: T;
  readonly limit: number | null;
  readonly updateOnly: boolean | null;
}

function defaultDomId(name: string, item: unknown): string {
  if (item && typeof item === "object" && "id" in item) {
    const id = (item as { id?: unknown }).id;
    if (id !== undefined && id !== null) {
      return `${name}-${String(id)}`;
    }
  }
  throw new Error(
    `Expected stream "${name}" item to be an object with an "id" property, got: ${JSON.stringify(item)}. ` +
      `Use socket.streamConfigure("${name}", { domId: (item) => ... }) to customize DOM IDs.`
  );
}

/**
 * Phoenix LiveView 1.2.x compatible LiveStream collection.
 *
 * Stores only pending `inserts` and `deletes` for the current render cycle and
 * is pruned immediately after each render so large collections are never retained
 * in server memory.
 */
export class LiveStream<T = any> implements Iterable<[string, T]>, StreamTemplateInfo {
  readonly name: string;
  readonly ref: string;
  readonly domIdFn: (item: T) => string;

  /**
   * Pending inserts stored in reverse insertion order (newest first), matching
   * `Phoenix.LiveView.LiveStream`. Cleared after every render via `prune()`.
   */
  inserts: LiveStreamInsertEntry<T>[] = [];
  /**
   * Pending DOM IDs to remove on the client. Cleared after every render via `prune()`.
   */
  deletes: string[] = [];
  /**
   * Whether the client should clear all existing elements for this stream ref before applying inserts.
   */
  reset: boolean = false;
  /**
   * Whether this stream was created or mutated since the last render cycle.
   */
  changed: boolean = false;

  constructor(name: string, ref: string, domIdFn?: (item: T) => string) {
    this.name = name;
    this.ref = ref;
    this.domIdFn = domIdFn ?? ((item: T) => defaultDomId(name, item));
  }

  insertItem(item: T, at: number, limit: number | null, updateOnly: boolean | null): void {
    const domId = this.domIdFn(item);
    this.inserts.unshift({ domId, at, item, limit, updateOnly });
    this.changed = true;
  }

  deleteItem(item: T): void {
    this.deleteByDomId(this.domIdFn(item));
  }

  deleteByDomId(domId: string): void {
    this.deletes.unshift(domId);
    this.changed = true;
  }

  markReset(): void {
    this.reset = true;
    this.changed = true;
  }

  prune(): void {
    this.inserts = [];
    this.deletes = [];
    this.reset = false;
    this.changed = false;
  }

  /**
   * Returns pending unique `[domId, item]` entries in forward insertion order,
   * keeping only the most recent insert when the same `domId` was inserted multiple times
   * in a single render cycle (matching `Phoenix.LiveView.LiveStream`'s `Enumerable` impl).
   */
  uniqueEntries(): Array<[string, T]> {
    const seen = new Set<string>();
    const out: Array<[string, T]> = [];
    for (const entry of this.inserts) {
      if (seen.has(entry.domId)) continue;
      seen.add(entry.domId);
      out.unshift([entry.domId, entry.item]);
    }
    return out;
  }

  wireAnnotation(): StreamWireAnnotation {
    const wireInserts: StreamInsertTuple[] = this.inserts.map((entry) => [
      entry.domId,
      entry.at,
      entry.limit,
      entry.updateOnly,
    ]);
    const wireDeletes = [...this.deletes];
    return this.reset ? [this.ref, wireInserts, wireDeletes, true] : [this.ref, wireInserts, wireDeletes];
  }

  [Symbol.iterator](): IterableIterator<[string, T]> {
    return this.uniqueEntries()[Symbol.iterator]();
  }

  /**
   * Maps each pending `[domId, item]` entry into a `LiveViewTemplate` (returning a
   * stream-annotated `HtmlSafeString` for JSX/`html` templates) or arbitrary array.
   */
  map(fn: (entry: [string, T], index: number) => HtmlSafeString): HtmlSafeString;
  map<R>(fn: (entry: [string, T], index: number) => R): R[];
  map<R>(fn: (entry: [string, T], index: number) => R): HtmlSafeString | R[] {
    const entries = this.uniqueEntries();
    const mapped = entries.map((entry, index) => fn(entry, index));
    if (mapped.length > 0 && !(mapped[0] instanceof HtmlSafeString)) {
      return mapped;
    }
    return new StreamHtmlSafeString(this, mapped as unknown as HtmlSafeString[]);
  }
}

export type LiveViewStreams<TStreams extends Record<string, any> = Record<string, any>> = {
  readonly [K in keyof TStreams]: LiveStream<TStreams[K]>;
};

/**
 * Per-LiveView or per-LiveComponent stream registry managing ref allocation,
 * `streamConfigure`, `stream`, `streamInsert`, `streamDelete`, `streamDeleteByDomId`,
 * and post-render memory pruning.
 */
export class LiveStreamRegistry {
  #nextRef = 0;
  #refPrefix: string;
  #configured = new Map<string, StreamConfigureOptions<any>>();
  #streams = new Map<string, LiveStream<any>>();

  constructor(refPrefix: string = "") {
    this.#refPrefix = refPrefix;
  }

  streamConfigure<T = any>(name: string, options: StreamConfigureOptions<T>): void {
    if (this.#streams.has(name)) {
      throw new Error(`Cannot configure stream "${name}" after it has been streamed`);
    }
    if (this.#configured.has(name)) {
      throw new Error(`Cannot re-configure stream "${name}" after it has been configured`);
    }
    if (options.domId !== undefined && typeof options.domId !== "function") {
      throw new Error(`Stream "${name}" domId option must be a function`);
    }
    this.#configured.set(name, { ...options });
  }

  stream<T = any>(name: string, items: Iterable<T>, options?: StreamOptions<T>): void {
    const existing = this.#streams.get(name) as LiveStream<T> | undefined;
    if (existing) {
      const at = options?.at ?? -1;
      const limit = options?.limit ?? null;
      const updateOnly = options?.updateOnly ?? false;
      const reset = options?.reset ?? false;
      if (reset) {
        existing.markReset();
      }
      for (const item of items) {
        existing.insertItem(item, at, limit, updateOnly);
      }
      return;
    }

    const config = this.#configured.get(name);
    const domIdFn = config?.domId ?? options?.domId;
    if (domIdFn !== undefined && typeof domIdFn !== "function") {
      throw new Error(`Stream "${name}" domId option must be a function`);
    }
    const ref = this.#refPrefix ? `${this.#refPrefix}${this.#nextRef++}` : String(this.#nextRef++);
    const liveStream = new LiveStream<T>(name, ref, domIdFn);
    const at = options?.at ?? -1;
    const limit = options?.limit ?? null;
    const updateOnly = options?.updateOnly ?? null;
    liveStream.changed = true;
    for (const item of items) {
      liveStream.insertItem(item, at, limit, updateOnly);
    }
    this.#streams.set(name, liveStream);
  }

  streamInsert<T = any>(name: string, item: T, options?: StreamInsertOptions): void {
    const stream = this.#streams.get(name) as LiveStream<T> | undefined;
    if (!stream) {
      throw new Error(`No stream with name "${name}" previously defined`);
    }
    const at = options?.at ?? -1;
    const limit = options?.limit ?? null;
    const updateOnly = options?.updateOnly ?? false;
    stream.insertItem(item, at, limit, updateOnly);
  }

  streamDelete<T = any>(name: string, item: T): void {
    const stream = this.#streams.get(name) as LiveStream<T> | undefined;
    if (!stream) {
      throw new Error(`No stream with name "${name}" previously defined`);
    }
    stream.deleteItem(item);
  }

  streamDeleteByDomId(name: string, domId: string): void {
    const stream = this.#streams.get(name);
    if (!stream) {
      throw new Error(`No stream with name "${name}" previously defined`);
    }
    stream.deleteByDomId(domId);
  }

  getStream<T = any>(name: string): LiveStream<T> | undefined {
    return this.#streams.get(name) as LiveStream<T> | undefined;
  }

  getStreamsObject(): Record<string, LiveStream<any>> {
    const obj: Record<string, LiveStream<any>> = {};
    for (const [name, stream] of this.#streams.entries()) {
      obj[name] = stream;
    }
    return obj;
  }

  pruneAll(): void {
    for (const stream of this.#streams.values()) {
      if (stream.changed) {
        stream.prune();
      }
    }
  }
}
