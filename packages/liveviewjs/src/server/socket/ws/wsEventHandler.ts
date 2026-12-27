import qs from "qs";
import { LiveViewTemplate } from "../../../server/live";
import { Phx } from "../../../server/protocol/phx";
import { UploadEntry } from "../../../server/upload";
import { WsHandlerContext } from "./wsHandler";
import { ComponentDiffFlush } from "./wsLiveComponents";

type EventUpload = {
  path: string; // config path
  last_modified: number; // ts of last modified
  ref: string; // order of upload
  name: string; // original filename
  type: string; // mime type
  size: number; // bytes
};

interface EventUploads {
  uploads?: {
    [key: string]: EventUpload[];
  };
  meta?: Record<string, unknown>;
}

//{type: "click", event: "down", value: {value: ""}}
type ClickPayload = Phx.EventPayload<"click", { value: string }>;
// lv:clear-flash is a special click event with hardcoded "event" value
// internal message called to clear flash messages from the session
// e.g. {"type":"click","event":"lv:clear-flash","value":{"key":"info"}}
type LVClearFlashPayload = Phx.EventPayload<"click", { key: string }, "lv:clear-flash">;

//{"type":"form","event":"update","value":"seats=3&_target=seats","uploads":{}}
type FormPayload = Phx.EventPayload<"form", string> & EventUploads;

// See https://developer.mozilla.org/en-US/docs/Web/API/KeyboardEvent/key/Key_Values
// for all the string values for the key that kicked off the event
// {type: "keyup", event: "key_update", value: {key: "ArrowUp"}}
// {type: "keyup", event: "key_update", value: {key: "ArrowUp", value: ""}}
// {type: "keyup", event: "key_update", value: {key: "ArrowUp", value: "foo"}}
// NOTE: these payloads are the same for phx-window-key* events and phx-key* events
type KeyUpPayload = Phx.EventPayload<"keyup", { key: string; value?: string }>;
type KeyDownPayload = Phx.EventPayload<"keydown", { key: string; value?: string }>;

// Focus and Blur events
// {type: "focus", event: "focus", value: {value: ""}}
// {type: "blur", event: "blur", value: {value: ""}}
type FocusPayload = Phx.EventPayload<"focus", { value: string }>;
type BlurPayload = Phx.EventPayload<"blur", { value: string }>;

// Hook event
// initiated by calling this.pushEvent("edit"...) in client hook in liveview.js
// {type: "hook", event: "edit", value: {id: "abc"}}
type HookPayload = Phx.EventPayload<"hook", Record<string, string>>;

function splitBracketPath(rawPath: string): string[] {
  const firstBracket = rawPath.indexOf("[");
  if (firstBracket === -1) {
    return [rawPath];
  }
  const segments: string[] = [rawPath.slice(0, firstBracket)];
  const rest = rawPath.slice(firstBracket);
  const bracketRe = /\[([^\]]*)\]/g;
  let match: RegExpExecArray | null;
  let matchedLen = 0;
  while ((match = bracketRe.exec(rest)) !== null) {
    segments.push(match[1]);
    matchedLen += match[0].length;
  }
  if (matchedLen !== rest.length) {
    return [rawPath];
  }
  return segments;
}

function decodeTargetValue(rawTarget: unknown): unknown {
  if (Array.isArray(rawTarget)) {
    return rawTarget;
  }
  if (typeof rawTarget === "string") {
    if (rawTarget === "undefined" || rawTarget === "") {
      return rawTarget;
    }
    return splitBracketPath(rawTarget).filter((s) => s !== "");
  }
  return rawTarget;
}

/**
 * Decodes a Phoenix / Plug URL-encoded form payload into nested objects and arrays,
 * preserving flat keys (`seats=3`), Plug bracket notation (`user[name]=Alice&user[roles][]=admin`),
 * repeated keys, `_target` path parsing, and Phoenix 1.2.x `_unused_*` markers.
 */
export function decodeFormParams(encoded: string): Record<string, any> {
  const result = qs.parse(encoded, {
    depth: 5,
    parameterLimit: 1000,
    allowPrototypes: false,
    plainObjects: false,
    ignoreQueryPrefix: true,
  }) as Record<string, any>;

  if (Object.prototype.hasOwnProperty.call(result, "_target")) {
    const rawTarget = result._target;
    const normalizedTarget = Array.isArray(rawTarget) ? rawTarget[rawTarget.length - 1] : rawTarget;
    result._target = decodeTargetValue(normalizedTarget);
  }

  return result;
}

function normalizeFieldPath(fieldPath: string | string[]): string[] {
  if (Array.isArray(fieldPath)) {
    return fieldPath.filter((s) => s.length > 0);
  }
  if (fieldPath.includes("[")) {
    return splitBracketPath(fieldPath).filter((s) => s.length > 0);
  }
  if (fieldPath.includes(".")) {
    return fieldPath.split(".").filter((s) => s.length > 0);
  }
  return [fieldPath];
}

/**
 * Returns `false` when the Phoenix 1.2.x `_unused_<field>` marker is present in `params`
 * for the given field path (flat `"email"`, bracket `"user[email]"`, dot `"user.email"`, or
 * array `["user", "email"]`), and `true` once the user has interacted with the field or on
 * `phx-submit` (where `_unused_*` markers are omitted).
 */
export function isFieldUsed(params: Record<string, any> | undefined | null, fieldPath: string | string[]): boolean {
  if (!params || typeof params !== "object") {
    return false;
  }
  const segments = normalizeFieldPath(fieldPath);
  if (segments.length === 0) {
    return false;
  }
  let container: any = params;
  for (let i = 0; i < segments.length - 1; i++) {
    const seg = segments[i];
    if (!container || typeof container !== "object" || !(seg in container)) {
      return false;
    }
    container = container[seg];
  }
  if (!container || typeof container !== "object") {
    return false;
  }
  const leaf = segments[segments.length - 1];
  return !Object.prototype.hasOwnProperty.call(container, `_unused_${leaf}`);
}

export async function handleEvent(
  ctx: WsHandlerContext,
  payload: Phx.EventPayload
): Promise<LiveViewTemplate | ComponentDiffFlush> {
  const { type, event, cid } = payload;

  let value: { [key: string]: unknown } | string | number = {};
  switch (type) {
    case "click":
    case "keyup":
    case "keydown":
    case "blur":
    case "focus":
    case "hook":
      value = payload.value;
      break;
    case "form": {
      // parse payload into nested form data (Plug/Phoenix bracket notation + _unused_* + _target)
      const pl = payload as FormPayload;
      const decoded = decodeFormParams(pl.value);
      if (pl.meta && typeof pl.meta === "object") {
        for (const [metaKey, metaVal] of Object.entries(pl.meta)) {
          if (metaKey === "_target") {
            if (decoded._target === undefined && metaVal !== "undefined") {
              decoded._target = decodeTargetValue(metaVal);
            }
          } else if (decoded[metaKey] === undefined) {
            decoded[metaKey] = metaVal;
          }
        }
      }
      value = decoded;

      // if _csrf_token is set, strictly verify it matches the session csrf token
      if (Object.prototype.hasOwnProperty.call(value, "_csrf_token")) {
        if (value._csrf_token !== ctx.csrfToken) {
          throw new Error("Mismatched CSRF token");
        }
      }

      // sync all form uploads by matching UploadConfig.ref (Phoenix 1.2.18 semantics)
      if (pl.uploads && typeof pl.uploads === "object") {
        const replacedEntries: UploadEntry[] = [];
        for (const [uploadRef, clientEntries] of Object.entries(pl.uploads)) {
          if (!Array.isArray(clientEntries)) continue;
          const config = Object.values(ctx.uploadConfigs).find((c) => c.ref === uploadRef);
          if (config) {
            const { replaced } = config.putEntries(clientEntries);
            if (replaced.length > 0) {
              replacedEntries.push(...replaced);
            }
          }
        }
        if (replacedEntries.length > 0 && ctx.onReplacedEntries) {
          await ctx.onReplacedEntries(replacedEntries);
        }
      }
      break;
    }
    default:
      throw new Error(`Unknown event type: ${type}`);
  }

  // for "lv:clear-flash" events we don't need to call handleEvent
  if (event === "lv:clear-flash") {
    const clearFlashPayload = payload as LVClearFlashPayload;
    const key = clearFlashPayload.value?.key;
    await ctx.clearFlash(key);
    // render the live view with the cleared flash
    return await ctx.liveView.render(ctx.socket.context, ctx.newMeta());
  } else {
    if (typeof value === "string" || typeof value === "number") {
      value = { value };
    }
    if (!cid) {
      // target is the LiveView
      await ctx.liveView.handleEvent({ type: event, ...value }, ctx.socket);
      if (ctx.pendingNav) {
        // Navigation (live_patch / live_redirect / redirect) is finalized by WsHandler
        return { previousComponents: {} };
      }
      return await ctx.liveView.render(ctx.socket.context, ctx.newMeta());
    }
    // target is a LiveComponent
    return await ctx.components.handleEvent(cid, { type: event, ...value });
  }
}
