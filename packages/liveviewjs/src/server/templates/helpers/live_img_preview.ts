import { UploadEntry } from "../../upload";
import { html, HtmlSafeString, safe } from "../htmlSafeString";

function escapeAttr(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/**
 * Creates an `<img>` element for client-side image upload previews matching
 * Phoenix LiveView 1.2.18 `live_img_preview/1`.
 */
export function live_img_preview(
  entry: UploadEntry,
  extraAttrs?: Record<string, unknown>
): HtmlSafeString {
  const { ref, upload_ref } = entry;
  const { id, ...rest } = extraAttrs ?? {};
  const attrs: Record<string, unknown> = {
    id: id ?? `phx-preview-${ref}`,
    "data-phx-upload-ref": upload_ref,
    "data-phx-entry-ref": ref,
    "data-phx-hook": "Phoenix.LiveImgPreview",
    "data-phx-update": "ignore",
    ...rest,
  };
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
  return html`<img${safe(serialized)} />`;
}
