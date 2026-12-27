import {
  createLiveView,
  LiveFileInput,
  LiveImgPreview,
  uploadErrors,
  uploadErrorToString,
} from "liveviewjs";

export const MAX_UPLOADS_STORE_BYTES = 16 * 1024 * 1024;

const ALLOWED_PREVIEW_MIMES = new Set([
  "image/png",
  "image/jpeg",
  "image/gif",
  "image/webp",
]);

export interface SavedUploadRow {
  id: number;
  name: string;
  mimeType: string;
  size: number;
  sha256: string;
  previewDataUrl?: string;
  createdAt: string;
}

export interface InsertUploadInput {
  name: string;
  mimeType: string;
  size: number;
  sha256: string;
  data: Uint8Array;
}

export interface UploadsStore {
  getBackendLabel(): Promise<string> | string;
  list(): Promise<SavedUploadRow[]> | SavedUploadRow[];
  insert(input: InsertUploadInput): Promise<SavedUploadRow> | SavedUploadRow;
  remove(id: number): Promise<void> | void;
  reset(): Promise<void> | void;
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.byteLength; i += chunkSize) {
    const slice = bytes.subarray(i, Math.min(i + chunkSize, bytes.byteLength));
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

/**
 * Safely encodes an uploaded image as a data URL ONLY for allowlisted raster MIME types
 * (explicitly excludes image/svg+xml and text/html).
 */
export function buildSafeImagePreviewDataUrl(
  mimeType: string,
  bytes: Uint8Array
): string | undefined {
  const normalized = mimeType.trim().toLowerCase();
  if (!ALLOWED_PREVIEW_MIMES.has(normalized) || bytes.byteLength === 0) {
    return undefined;
  }
  return `data:${normalized};base64,${bytesToBase64(bytes)}`;
}

async function computeSha256Hex(bytes: Uint8Array): Promise<string> {
  if (typeof globalThis.crypto?.subtle?.digest === "function") {
    const copy = new Uint8Array(bytes.byteLength);
    copy.set(bytes);
    const digest = await globalThis.crypto.subtle.digest("SHA-256", copy.buffer);
    return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
  }
  return "0".repeat(64);
}

export function createMemoryUploadsStore(
  backendLabel: string = "Memory (Node)",
  maxBytes: number = MAX_UPLOADS_STORE_BYTES
): UploadsStore {
  let nextId = 1;
  let totalBytes = 0;
  const rows: Array<SavedUploadRow & { byteSize: number }> = [];

  return {
    getBackendLabel() {
      return backendLabel;
    },
    list() {
      return rows.map(({ byteSize: _byteSize, ...row }) => ({ ...row }));
    },
    insert(input) {
      while (rows.length > 0 && totalBytes + input.size > maxBytes) {
        const oldest = rows.shift();
        if (oldest) {
          totalBytes -= oldest.byteSize;
        }
      }
      const row: SavedUploadRow & { byteSize: number } = {
        id: nextId++,
        name: input.name,
        mimeType: input.mimeType || "application/octet-stream",
        size: input.size,
        sha256: input.sha256,
        previewDataUrl: buildSafeImagePreviewDataUrl(input.mimeType, input.data),
        createdAt: new Date().toISOString(),
        byteSize: input.size,
      };
      rows.push(row);
      totalBytes += input.size;
      const { byteSize: _byteSize, ...publicRow } = row;
      return publicRow;
    },
    remove(id) {
      const idx = rows.findIndex((r) => r.id === id);
      if (idx !== -1) {
        const [removed] = rows.splice(idx, 1);
        totalBytes -= removed.byteSize;
      }
    },
    reset() {
      rows.length = 0;
      totalBytes = 0;
    },
  };
}

export type UploadsTsxContext = {
  uploadedSummaries: string[];
  savedUploads?: SavedUploadRow[];
  storageBackend?: string;
};

export type UploadsTsxEvents =
  | { type: "validate" }
  | { type: "cancel"; ref: string }
  | { type: "save" }
  | { type: "delete-saved"; id: string }
  | { type: "reset-uploads" };

export function createTsxUploadsLiveView(store: UploadsStore = createMemoryUploadsStore()) {
  return createLiveView<UploadsTsxContext, UploadsTsxEvents>({
    async mount(socket) {
      const [backendLabel, existingRows] = socket.connected
        ? await Promise.all([store.getBackendLabel(), store.list()])
        : ["Memory", [] as SavedUploadRow[]];

      socket.assign({
        uploadedSummaries: existingRows.map((r) => `${r.name} (${r.size} bytes)`),
        savedUploads: existingRows,
        storageBackend: backendLabel,
      });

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
        await socket.consumeUploadedEntries("documents", async (meta, entry) => {
          const bytes = await meta.readBytes();
          const ownedBytes = new Uint8Array(bytes.byteLength);
          ownedBytes.set(bytes);
          const sha256 = await computeSha256Hex(ownedBytes);
          await store.insert({
            name: entry.name,
            mimeType: entry.type || "application/octet-stream",
            size: ownedBytes.byteLength,
            sha256,
            data: ownedBytes,
          });
          return `${entry.name} (${ownedBytes.byteLength} bytes)`;
        });
        const [backendLabel, rows] = await Promise.all([store.getBackendLabel(), store.list()]);
        socket.assign({
          uploadedSummaries: rows.map((r) => `${r.name} (${r.size} bytes)`),
          savedUploads: rows,
          storageBackend: backendLabel,
        });
      } else if (event.type === "delete-saved") {
        const parsedId = Number.parseInt(event.id, 10);
        if (Number.isFinite(parsedId)) {
          await store.remove(parsedId);
        }
        const rows = await store.list();
        socket.assign({
          uploadedSummaries: rows.map((r) => `${r.name} (${r.size} bytes)`),
          savedUploads: rows,
        });
      } else if (event.type === "reset-uploads") {
        await store.reset();
        socket.assign({
          uploadedSummaries: [],
          savedUploads: [],
        });
      }
    },
    render(ctx, meta) {
      const upload = meta.uploads.documents;
      const configErrors = uploadErrors(upload);
      const savedRows = ctx.savedUploads;
      return (
        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h1 className="mb-0">TSX File Uploads</h1>
            <div className="flex items-center gap-2">
              <span id="uploads-storage-backend" className="badge">
                {ctx.storageBackend ?? "Memory"}
              </span>
              <button
                id="reset-uploads-btn"
                type="button"
                phx-click="reset-uploads"
                className="text-xs"
              >
                Reset DB
              </button>
            </div>
          </div>
          <form
            id="tsx-upload-form"
            phx-change="validate"
            phx-submit="save"
            className="flex max-w-lg flex-col gap-4"
          >
            <div
              phx-drop-target={upload.ref}
              className="rounded-xl border-2 border-dashed border-slate-300 bg-slate-50 p-5 text-center transition"
            >
              <LiveFileInput upload={upload} />
            </div>
            {configErrors.map((err) => (
              <p className="invalid-feedback">{uploadErrorToString(err)}</p>
            ))}
            <ul id="selected-files" className="m-0 flex list-none flex-col gap-2 p-0">
              {upload.entries.map((entry) => (
                <li
                  id={`entry-${entry.ref}`}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50 px-4 py-2.5 text-sm"
                >
                  {entry.type.startsWith("image/") ? <LiveImgPreview entry={entry} width={48} /> : null}
                  <span className="font-medium text-slate-800">{entry.name}</span>
                  <progress value={entry.progress} max={100} className="h-2.5 w-36 accent-blue-600" />
                  {uploadErrors(upload, entry).map((err) => (
                    <span className="entry-error">{uploadErrorToString(err)}</span>
                  ))}
                  <button type="button" phx-click="cancel" phx-value-ref={entry.ref}>
                    Cancel
                  </button>
                </li>
              ))}
            </ul>
            <div>
              <button type="submit">Save Uploads</button>
            </div>
          </form>
          <ul id="saved-uploads" className="mt-4 flex list-none flex-col gap-2 p-0">
            {savedRows
              ? savedRows.map((row) => (
                  <li
                    id={`saved-upload-${row.id}`}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50 px-4 py-2.5 text-sm text-slate-700"
                  >
                    <div className="flex flex-wrap items-center gap-3">
                      {row.previewDataUrl ? (
                        <img
                          className="saved-upload-thumb h-10 w-10 rounded border border-slate-200 object-cover"
                          src={row.previewDataUrl}
                          alt={row.name}
                        />
                      ) : null}
                      <span className="font-medium text-slate-900">
                        {`${row.name} (${row.size} bytes)`}
                      </span>
                      <span className="badge">{row.mimeType}</span>
                      <code className="rounded bg-slate-200/70 px-1.5 py-0.5 font-mono text-xs text-slate-700">
                        {row.sha256.slice(0, 12)}
                      </code>
                    </div>
                    <button
                      type="button"
                      phx-click="delete-saved"
                      phx-value-id={String(row.id)}
                    >
                      Delete
                    </button>
                  </li>
                ))
              : ctx.uploadedSummaries.map((summary) => (
                  <li className="rounded-lg border border-slate-200 bg-slate-50 px-4 py-2.5 text-sm text-slate-700">
                    {summary}
                  </li>
                ))}
          </ul>
        </section>
      );
    },
  });
}

export const tsxUploadsLiveView = createTsxUploadsLiveView();
