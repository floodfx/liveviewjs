import { UploadConfig } from "../../upload/uploadConfig";
import { html, HtmlSafeString, safe } from "../htmlSafeString";

function escapeAttr(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function resolveAcceptAttr(uploadConfig: UploadConfig, explicitAccept?: string | false): string | undefined {
  if (explicitAccept === false) {
    return undefined;
  }
  if (typeof explicitAccept === "string") {
    return explicitAccept.length > 0 ? explicitAccept : undefined;
  }
  const { accept } = uploadConfig;
  if (accept === "any" || !Array.isArray(accept) || accept.length === 0) {
    return undefined;
  }
  return accept.join(",");
}

export function buildLiveFileInputAttrs(
  uploadConfig: UploadConfig,
  extraAttrs?: Record<string, unknown>
): Record<string, unknown> {
  const { name, max_entries: maxEntries, ref, entries, auto_upload: autoUpload, errorPairs } = uploadConfig;
  const activeRefs = entries.map((entry) => entry.ref).join(",");
  const doneRefs = entries
    .filter((entry) => entry?.done ?? false)
    .map((entry) => entry.ref)
    .join(",");
  const preflightedRefs = entries
    .filter((entry) => entry?.preflighted ?? false)
    .map((entry) => entry.ref)
    .join(",");
  const uniqueErrorRefs = Array.from(new Set(errorPairs.map(([errRef]) => errRef)));
  const errorRefs = uniqueErrorRefs.length > 0 ? uniqueErrorRefs.join(",") : undefined;

  const { accept: explicitAccept, ...rest } = extraAttrs ?? {};
  const acceptAttr = resolveAcceptAttr(
    uploadConfig,
    explicitAccept as string | false | undefined
  );

  const attrs: Record<string, unknown> = {
    id: ref,
    type: "file",
    name,
    ...(acceptAttr !== undefined ? { accept: acceptAttr } : {}),
    "data-phx-hook": "Phoenix.LiveFileUpload",
    "data-phx-upload-ref": ref,
    "data-phx-active-refs": activeRefs,
    "data-phx-done-refs": doneRefs,
    "data-phx-preflighted-refs": preflightedRefs,
    ...(errorRefs !== undefined ? { "data-phx-error-refs": errorRefs } : {}),
    ...(autoUpload ? { "data-phx-auto-upload": true } : {}),
    ...rest,
    ...(maxEntries > 1 ? { multiple: true } : {}),
  };

  return attrs;
}

/**
 * Creates the HTML for a file input matching Phoenix LiveView 1.2.18 `live_file_input/1`.
 * Note: intentionally omits `data-phx-update="ignore"` so morphdom patches
 * `data-phx-active-refs`, `data-phx-done-refs`, `data-phx-preflighted-refs`, and `data-phx-error-refs`
 * (the client `Phoenix.LiveFileUpload` hook ignores `value` via `ignoreAttributes`).
 */
export function live_file_input(
  uploadConfig: UploadConfig,
  extraAttrs?: Record<string, unknown>
): HtmlSafeString {
  const attrs = buildLiveFileInputAttrs(uploadConfig, extraAttrs);
  let serialized = "";
  for (const [rawKey, value] of Object.entries(attrs)) {
    if (value === false || value === null || value === undefined) continue;
    const key = rawKey === "className" ? "class" : rawKey;
    if (value === true) {
      serialized += ` ${key}`;
    } else {
      serialized += ` ${key}="${escapeAttr(String(value))}"`;
    }
  }
  return html`<input${safe(serialized)} />`;
}
