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

export type UnwrapAsyncResult<V> = 0 extends 1 & V
  ? any
  : [V] extends [AsyncResult<any, any>]
    ? Extract<V, { readonly status: "ok" }> extends { readonly result: infer T }
      ? T
      : never
    : V;

export interface AsyncTaskCompletion {
  kind: "assign" | "start";
  name: string;
  keys?: string[];
  outcome: AsyncOutcome<any>;
  onSettle?: AsyncSettleHandler<any, any>;
}

interface ActiveTask {
  id: number;
  kind: "assign" | "start";
  name: string;
  keys: string[];
  controller: AbortController;
  onSettle?: AsyncSettleHandler<any, any>;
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
 * Manages in-flight async tasks (`assignAsync` & `startAsync`) for a connected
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
    // Abort any existing assign task that overlaps any of these keys
    for (const [existingKey, existingTask] of this.#tasks.entries()) {
      if (existingTask.kind === "assign" && existingTask.keys.some((k) => keys.includes(k))) {
        this.#tasks.delete(existingKey);
        existingTask.controller.abort(new Error(`Replaced async task for "${keys.join(", ")}"`));
      }
    }
    this.#launch(taskKey, "assign", [...keys], taskFn);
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
    this.#launch(name, "start", [name], taskFn, onSettle);
  }

  /**
   * Aborts any in-flight task matching `nameOrKey` and returns the affected assign keys
   * (if it was an `assignAsync` task) so the caller can clear loading state.
   */
  cancel(nameOrKey: string): string[] {
    const affectedAssignKeys = new Set<string>();
    for (const [taskKey, task] of this.#tasks.entries()) {
      if (task.name === nameOrKey || task.keys.includes(nameOrKey)) {
        this.#tasks.delete(taskKey);
        if (task.kind === "assign") {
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
    kind: "assign" | "start",
    keys: string[],
    taskFn: (signal: AbortSignal) => Promise<any>,
    onSettle?: AsyncSettleHandler<any, any>
  ): void {
    if (this.#disposed) return;

    const id = this.#nextId++;
    const controller = new AbortController();
    const task: ActiveTask = { id, kind, name: taskKey, keys, controller, onSettle };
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
        name: taskKey,
        keys: kind === "assign" ? keys : undefined,
        outcome,
        onSettle: current.onSettle,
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
