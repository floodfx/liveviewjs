---
sidebar_position: 1
---

import LiveExample from "@site/src/components/LiveExample";

# Overview

**LiveViewJS** supports chunked file uploads over binary WebSocket channels as well as direct-to-cloud external uploaders (`external`), with native TSX components (`<LiveFileInput />`, `<LiveImgPreview />`), typed validation helpers (`uploadErrors`, `uploadErrorToString`), and cross-runtime temporary storage (`NodeFileSystemAdaptor` on Node.js and `MemoryFileSystemAdaptor` on Bun, Cloudflare Workers, and edge runtimes).

## TSX Example

```tsx
import {
  createLiveView,
  LiveFileInput,
  LiveImgPreview,
  uploadErrors,
  uploadErrorToString,
} from "liveviewjs";

export const documentsLiveView = createLiveView<
  { saved: string[] },
  { type: "validate" } | { type: "cancel"; ref: string } | { type: "save" }
>({
  async mount(socket) {
    socket.assign({ saved: [] });
    await socket.allowUpload("documents", {
      accept: [".txt", "image/*"],
      max_entries: 3,
      max_file_size: 2 * 1024 * 1024,
      auto_upload: true,
    });
  },
  async handleEvent(event, socket) {
    if (event.type === "cancel") {
      await socket.cancelUpload("documents", event.ref);
    } else if (event.type === "save") {
      const results = await socket.consumeUploadedEntries(
        "documents",
        async (meta, entry) => {
          const bytes = await meta.readBytes();
          return `${entry.name} (${bytes.byteLength} bytes)`;
        }
      );
      socket.assign({ saved: [...socket.context.saved, ...results] });
    }
  },
  render(ctx, meta) {
    const upload = meta.uploads.documents;
    return (
      <form phx-change="validate" phx-submit="save">
        <div phx-drop-target={upload.ref}>
          <LiveFileInput upload={upload} />
        </div>
        {uploadErrors(upload).map((err) => (
          <p className="invalid-feedback">{uploadErrorToString(err)}</p>
        ))}
        {upload.entries.map((entry) => (
          <div id={`entry-${entry.ref}`}>
            {entry.type.startsWith("image/") ? (
              <LiveImgPreview entry={entry} width={64} />
            ) : null}
            <span>
              {entry.name} ({entry.progress}%)
            </span>
            {uploadErrors(upload, entry).map((err) => (
              <p className="invalid-feedback">{uploadErrorToString(err)}</p>
            ))}
            <button type="button" phx-click="cancel" phx-value-ref={entry.ref}>
              Cancel
            </button>
          </div>
        ))}
        <button type="submit">Save</button>
      </form>
    );
  },
});
```

## Try It Live (SQLite WASM Persistence)

The interactive demo below runs completely client-side via `liveviewjs/wasm` and persists uploaded files locally inside `@sqlite.org/sqlite-wasm` in your browser—no files leave your machine:

<LiveExample path="/uploads" title="Interactive File Uploads LiveView" height={540} />

## Runtime-Neutral Consumption & Cleanup

Inside `socket.consumeUploadedEntries(name, async (meta, entry) => ...)`, `meta` provides:

- `meta.readBytes(): Promise<Uint8Array>` — reads uploaded bytes across Node, Bun, and Cloudflare `workerd`
- `meta.readText(): Promise<string>` — decodes uploaded bytes as UTF-8
- `meta.path` and `meta.fileSystem` — access to the configured `FileSystemAdaptor` (`NodeFileSystemAdaptor` on Node or `MemoryFileSystemAdaptor` by default in `WebLiveViewHandler`)
- `meta.externalMeta` — presigned metadata returned by your `external` callback when using direct-to-cloud uploads

Temporary files and chunks are automatically cleaned up when an entry is consumed, cancelled (`socket.cancelUpload`), replaced, or when the LiveView socket disconnects.

## External (Direct-to-Cloud) Uploads

Pass an `external(entry, socket)` callback to `allowUpload` returning `{ uploader: string, ...meta }`, and register the matching client uploader on `new LiveSocket("/live", Socket, { uploaders: { ... } })`:

```ts
await socket.allowUpload("avatar", {
  accept: ["image/*"],
  auto_upload: true,
  external: async (entry) => ({
    uploader: "S3",
    key: `uploads/${entry.uuid}-${entry.name}`,
    url: await createPresignedUrl(entry),
  }),
});
```

## Standardized Error Codes

LiveViewJS emits standardized upload error codes via `uploadErrors(config)` (config-level) and `uploadErrors(config, entry)` (entry-level):

- `"too_large"` — file exceeds `max_file_size`
- `"too_many_files"` — selected entries exceed `max_entries`
- `"not_accepted"` — file extension / MIME type does not match `accept`
- `"external_client_failure"` — client reported an error from an external uploader

Use `uploadErrorToString(code)` to map codes to display strings.
