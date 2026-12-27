import { __jsxChild } from "../../jsx/helpers";
import type { JSXChild } from "../../jsx/types";
import { escapehtml, HtmlSafeString } from "../templates/htmlSafeString";

/**
 * Formats an unknown rejection/error value into a clean, human-readable error string
 * (avoiding raw `"Error: ..."` prefixes when an `Error` instance is thrown).
 */
export function formatAsyncError(reason: unknown): string {
  if (typeof reason === "string") {
    return reason;
  }
  if (
    reason &&
    typeof reason === "object" &&
    "message" in reason &&
    typeof (reason as { message: unknown }).message === "string"
  ) {
    return (reason as { message: string }).message;
  }
  if (reason && typeof reason === "object") {
    try {
      const json = JSON.stringify(reason);
      if (json !== undefined) {
        return json;
      }
    } catch {
      // fall through to String(reason)
    }
  }
  return String(reason);
}

/**
 * Ensures a failure payload can safely survive `structuredClone(socket.context)`.
 * If `reason` is already cloneable, it is returned as-is; otherwise a plain
 * clone-safe error object `{ name, message, code? }` is returned.
 */
export function toCloneableFailure<E>(reason: E): E {
  try {
    structuredClone(reason);
    return reason;
  } catch {
    const obj = reason as { name?: unknown; code?: unknown } | null | undefined;
    return {
      name: typeof obj?.name === "string" ? obj.name : "Error",
      message: formatAsyncError(reason),
      ...(typeof obj?.code === "string" || typeof obj?.code === "number" ? { code: obj.code } : {}),
    } as unknown as E;
  }
}

export type AsyncStatus = "idle" | "loading" | "reloading" | "ok" | "failed";

export interface AsyncResultIdle {
  readonly status: "idle";
  readonly ok: false;
  readonly loading: null;
  readonly reloading: false;
  readonly failed: null;
  readonly error: null;
  readonly result: undefined;
}

export interface AsyncResultLoading {
  readonly status: "loading";
  readonly ok: false;
  readonly loading: unknown;
  readonly reloading: false;
  readonly failed: null;
  readonly error: null;
  readonly result: undefined;
}

export interface AsyncResultOk<T> {
  readonly status: "ok";
  readonly ok: true;
  readonly loading: null;
  readonly reloading: false;
  readonly failed: null;
  readonly error: null;
  readonly result: T;
}

export interface AsyncResultReloading<T> {
  readonly status: "reloading";
  readonly ok: true;
  readonly loading: unknown;
  readonly reloading: true;
  readonly failed: null;
  readonly error: null;
  readonly result: T;
}

export interface AsyncResultFailedEmpty<E = unknown> {
  readonly status: "failed";
  readonly ok: false;
  readonly loading: null;
  readonly reloading: false;
  readonly failed: E;
  readonly error: string;
  readonly result: undefined;
}

export interface AsyncResultFailedStale<T, E = unknown> {
  readonly status: "failed";
  readonly ok: true;
  readonly loading: null;
  readonly reloading: false;
  readonly failed: E;
  readonly error: string;
  readonly result: T;
}

/**
 * Plain-data discriminated union tracking the lifecycle state of an asynchronous assign,
 * matching `Phoenix.LiveView.AsyncResult` 1.2.18 semantics with compile-time TS narrowing
 * and `structuredClone` safety.
 */
export type AsyncResult<T, E = unknown> =
  | AsyncResultIdle
  | AsyncResultLoading
  | AsyncResultOk<T>
  | AsyncResultReloading<T>
  | AsyncResultFailedEmpty<E>
  | AsyncResultFailedStale<T, E>;

export interface AsyncRenderMeta<E = unknown> {
  readonly reloading: boolean;
  readonly error: string | null;
  readonly failed: E | null;
}

export interface AsyncResultProps<T, E = unknown> {
  of: AsyncResult<T, E>;
  idle?: JSXChild | (() => JSXChild);
  loading?: JSXChild | ((state: unknown) => JSXChild);
  reloading?: JSXChild | ((value: T, state: unknown) => JSXChild);
  failed?: JSXChild | ((error: string, reason: E, staleValue: T | undefined) => JSXChild);
  children?: ((value: T, meta: AsyncRenderMeta<E>) => JSXChild) | JSXChild;
}

function isAsyncResult(value: unknown): value is AsyncResult<unknown, unknown> {
  return (
    typeof value === "object" &&
    value !== null &&
    "ok" in value &&
    "loading" in value &&
    "failed" in value &&
    "result" in value &&
    typeof (value as AsyncResult<unknown, unknown>).ok === "boolean"
  );
}

function idle<T = never, E = unknown>(): AsyncResult<T, E> {
  return {
    status: "idle",
    ok: false,
    loading: null,
    reloading: false,
    failed: null,
    error: null,
    result: undefined,
  };
}

function loading<T = never, E = unknown>(): AsyncResult<T, E>;
function loading<T, E = unknown>(prev: AsyncResult<T, E>, state?: unknown): AsyncResult<T, E>;
function loading<T = never, E = unknown>(state: unknown): AsyncResult<T, E>;
function loading<T = never, E = unknown>(
  prevOrState?: AsyncResult<T, E> | unknown,
  state?: unknown
): AsyncResult<T, E> {
  if (isAsyncResult(prevOrState)) {
    const loadingState = state !== undefined ? state : true;
    if (prevOrState.ok) {
      return {
        status: "reloading",
        ok: true,
        loading: loadingState,
        reloading: true,
        failed: null,
        error: null,
        result: prevOrState.result as T,
      };
    }
    return {
      status: "loading",
      ok: false,
      loading: loadingState,
      reloading: false,
      failed: null,
      error: null,
      result: undefined,
    };
  }
  return {
    status: "loading",
    ok: false,
    loading: prevOrState !== undefined ? prevOrState : true,
    reloading: false,
    failed: null,
    error: null,
    result: undefined,
  };
}

function ok<T, E = unknown>(value: T): AsyncResult<T, E>;
function ok<T, E = unknown>(prev: AsyncResult<T, E>, value: T): AsyncResult<T, E>;
function ok<T, E = unknown>(prevOrValue: AsyncResult<T, E> | T, maybeValue?: T): AsyncResult<T, E> {
  const value = arguments.length >= 2 && isAsyncResult(prevOrValue) ? (maybeValue as T) : (prevOrValue as T);
  return {
    status: "ok",
    ok: true,
    loading: null,
    reloading: false,
    failed: null,
    error: null,
    result: value,
  };
}

function failed<T = never, E = unknown>(reason: E): AsyncResult<T, E>;
function failed<T, E = unknown>(prev: AsyncResult<T, E>, reason: E): AsyncResult<T, E>;
function failed<T = never, E = unknown>(
  prevOrReason: AsyncResult<T, E> | E,
  maybeReason?: E
): AsyncResult<T, E> {
  const hasPrev = arguments.length >= 2 && isAsyncResult(prevOrReason);
  const rawReason = (hasPrev ? maybeReason : prevOrReason) as E;
  const safeReason = toCloneableFailure(rawReason);
  const errText = formatAsyncError(rawReason);
  if (hasPrev && (prevOrReason as AsyncResult<T, E>).ok) {
    return {
      status: "failed",
      ok: true,
      loading: null,
      reloading: false,
      failed: safeReason,
      error: errText,
      result: (prevOrReason as AsyncResult<T, E>).result as T,
    };
  }
  return {
    status: "failed",
    ok: false,
    loading: null,
    reloading: false,
    failed: safeReason,
    error: errText,
    result: undefined,
  };
}

function cancel<T, E = unknown>(prev: AsyncResult<T, E>): AsyncResult<T, E> {
  if (prev.ok) {
    return {
      status: "ok",
      ok: true,
      loading: null,
      reloading: false,
      failed: null,
      error: null,
      result: prev.result,
    };
  }
  if (prev.failed !== null && prev.failed !== undefined) {
    return {
      status: "failed",
      ok: false,
      loading: null,
      reloading: false,
      failed: prev.failed,
      error: prev.error ?? formatAsyncError(prev.failed),
      result: undefined,
    };
  }
  return idle<T, E>();
}

function toSafeTemplate(content: JSXChild): HtmlSafeString {
  const normalized = __jsxChild(content);
  if (normalized instanceof HtmlSafeString) {
    return normalized;
  }
  if (Array.isArray(normalized)) {
    return new HtmlSafeString(["", ""], [normalized]);
  }
  if (normalized === "") {
    return new HtmlSafeString([""], []);
  }
  return new HtmlSafeString([escapehtml(String(normalized))], []);
}

function AsyncResultComponent<T, E = unknown>(props: AsyncResultProps<T, E>): HtmlSafeString {
  const asyncAssign = props.of;
  if (!asyncAssign) {
    if (props.idle !== undefined) {
      const content = typeof props.idle === "function" ? (props.idle as () => JSXChild)() : props.idle;
      return toSafeTemplate(content);
    }
    return new HtmlSafeString([""], []);
  }
  if (asyncAssign.status === "failed" && props.failed !== undefined) {
    const content =
      typeof props.failed === "function"
        ? (props.failed as (error: string, reason: E, staleValue: T | undefined) => JSXChild)(
            asyncAssign.error,
            asyncAssign.failed as E,
            asyncAssign.result
          )
        : props.failed;
    return toSafeTemplate(content);
  }
  if (asyncAssign.reloading && props.reloading !== undefined) {
    const content =
      typeof props.reloading === "function"
        ? (props.reloading as (value: T, state: unknown) => JSXChild)(asyncAssign.result as T, asyncAssign.loading)
        : props.reloading;
    return toSafeTemplate(content);
  }
  if (asyncAssign.ok) {
    const meta: AsyncRenderMeta<E> = {
      reloading: Boolean(asyncAssign.reloading),
      error: asyncAssign.error ?? null,
      failed: (asyncAssign.failed as E | null) ?? null,
    };
    const content =
      typeof props.children === "function"
        ? (props.children as (value: T, meta: AsyncRenderMeta<E>) => JSXChild)(asyncAssign.result as T, meta)
        : props.children;
    return toSafeTemplate(content);
  }
  if (asyncAssign.status === "loading" || Boolean(asyncAssign.loading)) {
    const content =
      typeof props.loading === "function"
        ? (props.loading as (state: unknown) => JSXChild)(asyncAssign.loading)
        : props.loading;
    return toSafeTemplate(content);
  }
  if (asyncAssign.status === "idle") {
    const content = typeof props.idle === "function" ? (props.idle as () => JSXChild)() : props.idle;
    return toSafeTemplate(content);
  }
  return new HtmlSafeString([""], []);
}

/**
 * Declarative TSX `<AsyncResult>` component and companion factory helpers
 * (`AsyncResult.idle`, `AsyncResult.loading`, `AsyncResult.ok`, `AsyncResult.failed`, `AsyncResult.cancel`).
 * @example
 * ```tsx
 * <AsyncResult
 *   of={ctx.profile}
 *   loading={() => <p>Loading profile...</p>}
 *   failed={(err) => <p>Failed: {err}</p>}
 * >
 *   {(profile) => <p>Welcome, {profile.name}</p>}
 * </AsyncResult>
 * ```
 */
export const AsyncResult = Object.assign(AsyncResultComponent, {
  idle,
  loading,
  ok,
  failed,
  cancel,
  isAsyncResult,
});
