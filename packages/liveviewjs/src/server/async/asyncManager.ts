import type { StreamOptions } from "../stream/liveStream";
import { AsyncResult, formatAsyncError, toCloneableFailure } from "./asyncResult";

export type AsyncOutcome<T = unknown> =
  | { readonly ok: true; readonly result: T }
  | { readonly ok: false; readonly error: string; readonly reason: unknown };

export type AsyncSettleHandler<T, TSocket = any> = (
  outcome: AsyncOutcome<T>,
  socket: TSocket
) => void | Promise<void>;

export interface AssignAsyncOptions {
  /**
   * When `true` (or an array of key names), clears prior `ok` results while loading.
   * Defaults to `false`, preserving any prior `ok` value during reloads.
   */
  reset?: boolean | string[];
}

/**
 * Resolved value accepted by `socket.streamAsync(name, fn, opts?)`.
 * Return either a plain item array `T[]` or an object containing `items` plus
 * per-batch stream overrides (`at`, `limit`, `reset`, `updateOnly`).
 */
export type StreamAsyncPayload<T = any> =
  | T[]
  | {
      items: T[];
      at?: number;
      limit?: number;
      reset?: boolean;
      updateOnly?: boolean;
    };

/**
 * Options for `socket.streamAsync(name, fn, opts?)`, mirroring Phoenix LiveView 1.2.18 `stream_async/4`.
 * @example
 * ```tsx
 * socket.streamAsync(
 *   "messages",
 *   async ({ signal }) => fetchMessages(channelId, { signal }),
 *   { reset: true, at: 0, limit: 50, domId: (msg) => `msg-${msg.id}` }
 * );
 * ```
 */
export interface StreamAsyncOptions<T = any> {
  /**
   * When `true`, clears prior `ok` `AsyncResult` state while loading AND resets the stream
   * on the client when the async task resolves (unless overridden by the resolved payload's `reset`).
   * Defaults to `false`.
   */
  reset?: boolean;
  /**
   * Index at which to insert resolved items on the client (`-1` appends, `0` prepends).
   */
  at?: number;
  /**
   * Maximum number of items to retain in the DOM on the client.
   * Positive limits prune from the end; negative limits prune from the start.
   */
  limit?: number;
  /**
   * When `true`, only updates items that already exist in the client DOM without inserting new ones.
   */
  updateOnly?: boolean;
  /**
   * Custom DOM ID generator (used when creating the stream if not already configured via `streamConfigure`).
   */
  domId?: (item: T) => string;
  /**
   * Context key where the `AsyncResult<true>` lifecycle state is stored.
   * Defaults to the stream `name`, while stream entries live in `meta.streams[name]`.
   */
  assignKey?: string;
  /**
   * Optional error callback invoked when the async task rejects (not invoked when aborted/cancelled).
   */
  onError?: (reason: unknown, message: string) => void | Promise<void>;
}

export type UnwrapAsyncResult<V> = 0 extends 1 & V
  ? any
  : [V] extends [AsyncResult<any, any>]
    ? Extract<V, { readonly status: "ok" }> extends { readonly result: infer T }
      ? T
      : never
    : V;

export interface AsyncTaskCompletion {
  kind: "assign" | "start" | "stream";
  name: string;
  keys?: string[];
  outcome: AsyncOutcome<any>;
  onSettle?: AsyncSettleHandler<any, any>;
  streamOptions?: StreamAsyncOptions<any>;
}

interface ActiveTask {
  id: number;
  kind: "assign" | "start" | "stream";
  name: string;
  keys: string[];
  controller: AbortController;
  onSettle?: AsyncSettleHandler<any, any>;
  streamOptions?: StreamAsyncOptions<any>;
}

export interface StreamAsyncTargetSocket {
  readonly context: Record<string, any>;
  assign(patch: Record<string, any>): void;
  stream<T = any>(name: string, items: Iterable<T>, options?: StreamOptions<T>): void;
}

/**
 * Builds the synchronous loading assign patch for `assignAsync` (used in both
 * disconnected HTTP SSR and connected WebSocket lifecycles).
 */
export function buildAssignAsyncLoadingPatch(
  currentContext: Record<string, any>,
  keys: readonly string[],
  options?: AssignAsyncOptions
): Record<string, AsyncResult<any, any>> {
  const patch: Record<string, AsyncResult<any, any>> = {};
  const loadingState = keys.length === 1 ? true : [...keys];
  for (const key of keys) {
    const shouldReset = Array.isArray(options?.reset) ? options.reset.includes(key) : Boolean(options?.reset);
    const existing = currentContext[key];
    if (!shouldReset && AsyncResult.isAsyncResult(existing) && existing.ok) {
      patch[key] = AsyncResult.loading(existing, loadingState);
    } else {
      patch[key] = AsyncResult.loading(loadingState);
    }
  }
  return patch;
}

/**
 * Applies a settled `assignAsync` outcome to the current context, returning the assign patch.
 */
export function buildAssignAsyncSettledPatch(
  currentContext: Record<string, any>,
  keys: readonly string[],
  outcome: AsyncOutcome<any>
): Record<string, AsyncResult<any, any>> {
  const patch: Record<string, AsyncResult<any, any>> = {};
  if (outcome.ok) {
    const raw = outcome.result;
    if (keys.length === 1) {
      const key = keys[0];
      const existing = AsyncResult.isAsyncResult(currentContext[key])
        ? currentContext[key]
        : AsyncResult.loading();
      const value =
        raw !== null && typeof raw === "object" && !Array.isArray(raw) && Object.prototype.hasOwnProperty.call(raw, key)
          ? (raw as Record<string, any>)[key]
          : raw;
      patch[key] = AsyncResult.ok(existing, value);
    } else {
      if (raw === null || typeof raw !== "object" || Array.isArray(raw)) {
        const err = new Error(
          `Expected assignAsync for keys [${keys.join(", ")}] to resolve to an object containing all keys`
        );
        for (const key of keys) {
          const existing = AsyncResult.isAsyncResult(currentContext[key])
            ? currentContext[key]
            : AsyncResult.loading();
          patch[key] = AsyncResult.failed(existing, err);
        }
        return patch;
      }
      const record = raw as Record<string, any>;
      for (const key of keys) {
        if (!Object.prototype.hasOwnProperty.call(record, key)) {
          const err = new Error(
            `Expected assignAsync result to include key "${key}" for keys [${keys.join(", ")}]`
          );
          for (const k of keys) {
            const existing = AsyncResult.isAsyncResult(currentContext[k])
              ? currentContext[k]
              : AsyncResult.loading();
            patch[k] = AsyncResult.failed(existing, err);
          }
          return patch;
        }
      }
      for (const key of keys) {
        const existing = AsyncResult.isAsyncResult(currentContext[key])
          ? currentContext[key]
          : AsyncResult.loading();
        patch[key] = AsyncResult.ok(existing, record[key]);
      }
    }
  } else {
    for (const key of keys) {
      const existing = AsyncResult.isAsyncResult(currentContext[key])
        ? currentContext[key]
        : AsyncResult.loading();
      patch[key] = AsyncResult.failed(existing, outcome.reason);
    }
  }
  return patch;
}

/**
 * Applies a settled `streamAsync` completion onto the target socket:
 * - On success, inserts resolved items into stream `completion.name` (applying `at`, `limit`,
 *   `reset`, `updateOnly`, `domId`) and transitions the companion `AsyncResult` assign to `ok(true)`
 *   so both changes flush in the same render diff.
 * - On failure (or invalid payload), invokes `streamOptions.onError` if provided and transitions
 *   the companion `AsyncResult` assign to `failed(prev, reason)`.
 */
export async function applyStreamAsyncCompletion(
  socket: StreamAsyncTargetSocket,
  completion: AsyncTaskCompletion
): Promise<void> {
  const assignKey = completion.keys?.[0] ?? completion.name;
  const streamOpts = completion.streamOptions;
  const currentContext = socket.context as Record<string, any>;
  const existing = AsyncResult.isAsyncResult(currentContext[assignKey])
    ? currentContext[assignKey]
    : AsyncResult.loading();

  const reportError = async (reason: unknown, message: string) => {
    if (streamOpts?.onError) {
      try {
        await streamOpts.onError(reason, message);
      } catch (callbackErr) {
        console.error(`Error in streamAsync("${completion.name}") onError callback`, callbackErr);
      }
    }
  };

  if (completion.outcome.ok) {
    const raw = completion.outcome.result;
    let items: any[];
    let resolvedAt = streamOpts?.at;
    let resolvedLimit = streamOpts?.limit;
    let resolvedReset = streamOpts?.reset;
    let resolvedUpdateOnly = streamOpts?.updateOnly;

    if (Array.isArray(raw)) {
      items = raw;
    } else if (
      raw !== null &&
      typeof raw === "object" &&
      Array.isArray((raw as { items?: unknown }).items)
    ) {
      const payload = raw as {
        items: any[];
        at?: number;
        limit?: number;
        reset?: boolean;
        updateOnly?: boolean;
      };
      items = payload.items;
      if (payload.at !== undefined) resolvedAt = payload.at;
      if (payload.limit !== undefined) resolvedLimit = payload.limit;
      if (payload.reset !== undefined) resolvedReset = payload.reset;
      if (payload.updateOnly !== undefined) resolvedUpdateOnly = payload.updateOnly;
    } else {
      const err = new Error(
        `Expected streamAsync("${completion.name}") to resolve to an array or { items: T[], ... }`
      );
      await reportError(err, err.message);
      socket.assign({ [assignKey]: AsyncResult.failed(existing, err) });
      return;
    }

    const finalStreamOpts: StreamOptions<any> = {};
    if (resolvedAt !== undefined) finalStreamOpts.at = resolvedAt;
    if (resolvedLimit !== undefined) finalStreamOpts.limit = resolvedLimit;
    if (resolvedReset !== undefined) finalStreamOpts.reset = resolvedReset;
    if (resolvedUpdateOnly !== undefined) finalStreamOpts.updateOnly = resolvedUpdateOnly;
    if (streamOpts?.domId !== undefined) finalStreamOpts.domId = streamOpts.domId;

    try {
      socket.stream(completion.name, items, finalStreamOpts);
      socket.assign({ [assignKey]: AsyncResult.ok(existing, true) });
    } catch (err) {
      const cloneableErr = toCloneableFailure(err);
      const message = formatAsyncError(err);
      await reportError(cloneableErr, message);
      socket.assign({ [assignKey]: AsyncResult.failed(existing, cloneableErr) });
    }
  } else {
    await reportError(completion.outcome.reason, completion.outcome.error);
    socket.assign({ [assignKey]: AsyncResult.failed(existing, completion.outcome.reason) });
  }
}

/**
 * Manages in-flight async tasks (`assignAsync`, `startAsync`, and `streamAsync`) for a connected
 * LiveView or stateful LiveComponent with replacement, cancellation, stale
 * suppression, and disconnect abort cleanup.
 */
export class AsyncTaskManager {
  #nextId = 1;
  #tasks = new Map<string, ActiveTask>();
  #disposed = false;
  #onComplete: (completion: AsyncTaskCompletion) => void;

  constructor(onComplete: (completion: AsyncTaskCompletion) => void) {
    this.#onComplete = onComplete;
  }

  get activeCount(): number {
    return this.#tasks.size;
  }

  startAssign(keys: readonly string[], taskFn: (signal: AbortSignal) => Promise<any>): void {
    const taskKey = keys.join("\0");
    // Abort any existing assign/stream task that overlaps any of these keys
    for (const [existingKey, existingTask] of this.#tasks.entries()) {
      if (
        (existingTask.kind === "assign" || existingTask.kind === "stream") &&
        existingTask.keys.some((k) => keys.includes(k))
      ) {
        this.#tasks.delete(existingKey);
        existingTask.controller.abort(new Error(`Replaced async task for "${keys.join(", ")}"`));
      }
    }
    this.#launch(taskKey, taskKey, "assign", [...keys], taskFn);
  }

  startTask<T>(
    name: string,
    taskFn: (signal: AbortSignal) => Promise<T>,
    onSettle?: AsyncSettleHandler<T, any>
  ): void {
    const existing = this.#tasks.get(name);
    if (existing) {
      this.#tasks.delete(name);
      existing.controller.abort(new Error(`Replaced async task "${name}"`));
    }
    this.#launch(name, name, "start", [name], taskFn, onSettle);
  }

  startStream<T>(
    name: string,
    assignKey: string,
    taskFn: (ctx: { signal: AbortSignal }) => Promise<StreamAsyncPayload<T>>,
    streamOptions?: StreamAsyncOptions<T>
  ): void {
    const taskKey = `stream\0${name}`;
    for (const [existingKey, existingTask] of this.#tasks.entries()) {
      if (
        (existingTask.kind === "stream" && (existingTask.name === name || existingTask.keys.includes(assignKey))) ||
        (existingTask.kind === "assign" && existingTask.keys.includes(assignKey))
      ) {
        this.#tasks.delete(existingKey);
        existingTask.controller.abort(new Error(`Replaced async stream task "${name}"`));
      }
    }
    this.#launch(
      taskKey,
      name,
      "stream",
      [assignKey],
      (signal) => taskFn({ signal }),
      undefined,
      streamOptions
    );
  }

  /**
   * Aborts any in-flight task matching `nameOrKey` and returns the affected assign keys
   * (for `assignAsync` and `streamAsync` tasks) so the caller can clear loading state.
   */
  cancel(nameOrKey: string): string[] {
    const affectedAssignKeys = new Set<string>();
    for (const [taskKey, task] of this.#tasks.entries()) {
      if (task.name === nameOrKey || task.keys.includes(nameOrKey)) {
        this.#tasks.delete(taskKey);
        if (task.kind === "assign" || task.kind === "stream") {
          for (const k of task.keys) affectedAssignKeys.add(k);
        }
        task.controller.abort(new Error(`Cancelled async task "${nameOrKey}"`));
      }
    }
    return [...affectedAssignKeys];
  }

  abortAll(): void {
    this.#disposed = true;
    const tasks = [...this.#tasks.values()];
    this.#tasks.clear();
    for (const task of tasks) {
      task.controller.abort(new Error("LiveView disconnected"));
    }
  }

  #launch(
    taskKey: string,
    name: string,
    kind: "assign" | "start" | "stream",
    keys: string[],
    taskFn: (signal: AbortSignal) => Promise<any>,
    onSettle?: AsyncSettleHandler<any, any>,
    streamOptions?: StreamAsyncOptions<any>
  ): void {
    if (this.#disposed) return;

    const id = this.#nextId++;
    const controller = new AbortController();
    const task: ActiveTask = { id, kind, name, keys, controller, onSettle, streamOptions };
    this.#tasks.set(taskKey, task);

    const settle = (outcome: AsyncOutcome<any>) => {
      if (this.#disposed) return;
      const current = this.#tasks.get(taskKey);
      if (!current || current.id !== id || controller.signal.aborted) {
        return;
      }
      this.#tasks.delete(taskKey);
      this.#onComplete({
        kind,
        name,
        keys: kind === "assign" || kind === "stream" ? keys : undefined,
        outcome,
        onSettle: current.onSettle,
        streamOptions: current.streamOptions,
      });
    };

    const toFailure = (err: unknown): AsyncOutcome<any> => ({
      ok: false,
      error: formatAsyncError(err),
      reason: toCloneableFailure(err),
    });

    try {
      Promise.resolve(taskFn(controller.signal)).then(
        (result) => settle({ ok: true, result }),
        (err) => settle(toFailure(err))
      );
    } catch (err) {
      Promise.resolve().then(() => settle(toFailure(err)));
    }
  }
}
