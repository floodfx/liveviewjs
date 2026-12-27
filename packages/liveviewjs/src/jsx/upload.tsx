import {
  html,
  HtmlSafeString,
  resolveAcceptAttr,
  UploadConfig,
  UploadEntry,
} from "../server";
import { __jsxAttr, __jsxSpread } from "./helpers";
import type { JSX } from "./types";

export interface LiveFileInputProps
  extends Omit<JSX.IntrinsicElements["input"], "type" | "name" | "id" | "multiple" | "children"> {
  /** UploadConfig from `meta.uploads.<name>` */
  upload: UploadConfig;
}

/**
 * Typed TSX `<LiveFileInput />` component bound to an upload config from `meta.uploads`.
 * @example
 * ```tsx
 * <form phx-change="validate" phx-submit="save">
 *   <LiveFileInput upload={meta.uploads.documents} />
 *   <button type="submit">Upload</button>
 * </form>
 * ```
 */
export function LiveFileInput(props: LiveFileInputProps): HtmlSafeString {
  const { upload, accept: explicitAccept, ...rest } = props;
  const activeRefs = upload.entries.map((entry) => entry.ref).join(",");
  const doneRefs = upload.entries
    .filter((entry) => entry?.done ?? false)
    .map((entry) => entry.ref)
    .join(",");
  const preflightedRefs = upload.entries
    .filter((entry) => entry?.preflighted ?? false)
    .map((entry) => entry.ref)
    .join(",");
  const uniqueErrorRefs = Array.from(new Set(upload.errorPairs.map(([errRef]) => errRef)));
  const errorRefs = uniqueErrorRefs.length > 0 ? uniqueErrorRefs.join(",") : false;
  const acceptAttr = resolveAcceptAttr(upload, explicitAccept as string | false | undefined);
  const restAttrs = upload.max_entries > 1 ? { ...rest, multiple: true } : rest;

  return new HtmlSafeString(
    [
      `<input`,
      ` type="file"`,
      ``,
      ` data-phx-hook="Phoenix.LiveFileUpload"`,
      ``,
      ``,
      ``,
      ``,
      ``,
      ``,
      `>`,
    ],
    [
      __jsxAttr("id", upload.ref),
      __jsxAttr("name", upload.name),
      __jsxAttr("accept", acceptAttr),
      __jsxAttr("data-phx-upload-ref", upload.ref),
      __jsxAttr("data-phx-active-refs", activeRefs),
      __jsxAttr("data-phx-done-refs", doneRefs),
      __jsxAttr("data-phx-preflighted-refs", preflightedRefs),
      __jsxAttr("data-phx-error-refs", errorRefs),
      __jsxAttr("data-phx-auto-upload", upload.auto_upload || false),
      __jsxSpread(restAttrs as Record<string, unknown>),
    ],
    false,
    true
  );
}

export interface LiveImgPreviewProps
  extends Omit<JSX.IntrinsicElements["img"], "children"> {
  /** UploadEntry from `meta.uploads.<name>.entries` */
  entry: UploadEntry;
  /** Optional custom DOM id (defaults to `phx-preview-${entry.ref}`) */
  id?: string;
}

/**
 * Typed TSX `<LiveImgPreview />` component matching Phoenix LiveView 1.2.18 `<.live_img_preview />`.
 */
export function LiveImgPreview(props: LiveImgPreviewProps): HtmlSafeString {
  const { entry, id, ...rest } = props;
  const resolvedId = id ?? `phx-preview-${entry.ref}`;
  return html`<img${__jsxAttr("id", resolvedId)}${__jsxAttr("data-phx-upload-ref", entry.upload_ref)}${__jsxAttr(
    "data-phx-entry-ref",
    entry.ref
  )} data-phx-hook="Phoenix.LiveImgPreview" data-phx-update="ignore"${__jsxSpread(rest)}>`;
}
