import { __jsxChild } from "../../jsx/helpers";
import type { JSXChild } from "../../jsx/types";
import { escapehtml, HtmlSafeString } from "../templates/htmlSafeString";

/**
 * Tracks the lifecycle state of an asynchronous assign, matching
 * `Phoenix.LiveView.AsyncResult` 1.2.18 semantics.
 */
export interface AsyncResult<T, E = unknown> {
  /**
   * `true` once the async operation has resolved successfully at least once.
   */
  readonly ok: boolean;
  /**
   * Truthy loading metadata (`true`, key list, or custom state) while in flight; `null` otherwise.
   */
  readonly loading: unknown | null;
  /**
   * Failure reason when the latest attempt failed; `null` otherwise.
   */
  readonly failed: E | null;
  /**
   * Most recent successful value (preserved across reloads unless `reset: true`).
   */
  readonly result: T | undefined;
}

export interface AsyncResultProps<T, E = unknown> {
  of: AsyncResult<T, E>;
  loading?: JSXChild | ((state: unknown) => JSXChild);
  failed?: JSXChild | ((reason: E) => JSXChild);
  children?: ((value: T) => JSXChild) | JSXChild;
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

function loading<T = never, E = unknown>(): AsyncResult<T, E>;
function loading<T, E = unknown>(prev: AsyncResult<T, E>, state?: unknown): AsyncResult<T, E>;
function loading<T = never, E = unknown>(state: unknown): AsyncResult<T, E>;
function loading<T = never, E = unknown>(
  prevOrState?: AsyncResult<T, E> | unknown,
  state?: unknown
): AsyncResult<T, E> {
  if (isAsyncResult(prevOrState)) {
    return {
      ...(prevOrState as AsyncResult<T, E>),
      loading: state !== undefined ? state : true,
      failed: null,
    };
  }
  return {
    ok: false,
    loading: prevOrState !== undefined ? prevOrState : true,
    failed: null,
    result: undefined,
  };
}

function ok<T, E = unknown>(value: T): AsyncResult<T, E>;
function ok<T, E = unknown>(prev: AsyncResult<T, E>, value: T): AsyncResult<T, E>;
function ok<T, E = unknown>(prevOrValue: AsyncResult<T, E> | T, maybeValue?: T): AsyncResult<T, E> {
  if (arguments.length >= 2 && isAsyncResult(prevOrValue)) {
    return {
      ...prevOrValue,
      ok: true,
      loading: null,
      failed: null,
      result: maybeValue as T,
    };
  }
  return {
    ok: true,
    loading: null,
    failed: null,
    result: prevOrValue as T,
  };
}

function failed<T, E = unknown>(prev: AsyncResult<T, E>, reason: E): AsyncResult<T, E> {
  return {
    ...prev,
    loading: null,
    failed: reason,
  };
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
  if (asyncAssign.ok) {
    const content =
      typeof props.children === "function"
        ? (props.children as (value: T) => JSXChild)(asyncAssign.result as T)
        : props.children;
    return toSafeTemplate(content);
  }
  if (asyncAssign.loading) {
    const content =
      typeof props.loading === "function"
        ? (props.loading as (state: unknown) => JSXChild)(asyncAssign.loading)
        : props.loading;
    return toSafeTemplate(content);
  }
  if (asyncAssign.failed !== null && asyncAssign.failed !== undefined) {
    const content =
      typeof props.failed === "function"
        ? (props.failed as (reason: E) => JSXChild)(asyncAssign.failed as E)
        : props.failed;
    return toSafeTemplate(content);
  }
  return new HtmlSafeString([""], []);
}

/**
 * Declarative TSX `<AsyncResult>` component and companion factory helpers
 * (`AsyncResult.loading`, `AsyncResult.ok`, `AsyncResult.failed`).
 */
export const AsyncResult = Object.assign(AsyncResultComponent, {
  loading,
  ok,
  failed,
  isAsyncResult,
});
