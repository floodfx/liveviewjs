import { createLiveView, LiveFileInput, UploadConfig, uploadErrors } from "liveviewjs";

export type UploadsLifecycleContext = {
  connection: "connected" | "disconnected";
  consumed: string;
  externalConsumed: string;
};

export type UploadsLifecycleEvents =
  | { type: "validate" }
  | { type: "validate-ext" }
  | { type: "cancel-entry"; ref: string }
  | { type: "save" }
  | { type: "save-external" };

function formatErrors(upload: UploadConfig): string {
  const configErrs = uploadErrors(upload);
  const entryErrs = upload.entries.flatMap((entry) => uploadErrors(upload, entry));
  return [...configErrs, ...entryErrs].join(",");
}

function formatPreflighted(upload: UploadConfig): string {
  return upload.entries
    .filter((entry) => entry.preflighted)
    .map((entry) => entry.ref)
    .join(",");
}

function formatProgress(upload: UploadConfig): string {
  return upload.entries.map((entry) => `${entry.name}:${entry.progress}`).join(",");
}

export const uploadsLifecycleLiveView = createLiveView<UploadsLifecycleContext, UploadsLifecycleEvents>({
  async mount(socket) {
    socket.assign({
      connection: socket.connected ? "connected" : "disconnected",
      consumed: "none",
      externalConsumed: "none",
    });

    await socket.allowUpload("doc", {
      accept: [".txt"],
      max_entries: 2,
      max_file_size: 100,
      chunk_size: 16,
      auto_upload: true,
    });

    await socket.allowUpload("ext", {
      accept: [".txt"],
      max_entries: 1,
      max_file_size: 100,
      auto_upload: true,
      external: (entry) => ({
        uploader: "OracleExternal",
        key: `ext/${entry.name}`,
      }),
    });
  },

  async handleEvent(event, socket) {
    if (event.type === "cancel-entry") {
      await socket.cancelUpload("doc", event.ref);
    } else if (event.type === "save") {
      const results = await socket.consumeUploadedEntries("doc", async (meta, entry) => {
        const bytes = await meta.readBytes();
        const text = await meta.readText();
        return `${entry.name}:${bytes.byteLength}:${text}`;
      });
      socket.assign({ consumed: results.join(";") });
    } else if (event.type === "save-external") {
      const results = await socket.consumeUploadedEntries("ext", async (meta, entry) => {
        return `${entry.name}:${String(meta.externalMeta?.key ?? "")}`;
      });
      socket.assign({ externalConsumed: results.join(";") });
    }
  },

  render(ctx, meta) {
    const doc = meta.uploads.doc;
    const ext = meta.uploads.ext;
    return (
      <main id="oracle-root" data-capability-id="uploads.lifecycle">
        <h1>Uploads lifecycle</h1>
        <p id="connection-state">{ctx.connection}</p>
        <p id="doc-errors" data-oracle-state="docErrors">
          {formatErrors(doc)}
        </p>
        <p id="doc-preflighted" data-oracle-state="docPreflighted">
          {formatPreflighted(doc)}
        </p>
        <p id="doc-progress" data-oracle-state="docProgress">
          {formatProgress(doc)}
        </p>
        <p id="consumed-summary" data-oracle-state="consumed">
          {ctx.consumed}
        </p>
        <p id="ext-progress" data-oracle-state="extProgress">
          {formatProgress(ext)}
        </p>
        <p id="ext-consumed-summary" data-oracle-state="external-consumed">
          {ctx.externalConsumed}
        </p>
        <form id="doc-upload-form" phx-change="validate" phx-submit="save">
          <LiveFileInput upload={doc} />
          <button id="save-doc" type="submit">
            Save Doc
          </button>
        </form>
        <ul id="doc-entries" data-oracle-list="docEntries">
          {doc.entries.map((entry) => (
            <li id={`doc-entry-${entry.ref}`}>
              <span>{`${entry.name}:${entry.progress}%`}</span>
              <button
                id={`cancel-doc-${entry.ref}`}
                type="button"
                phx-click="cancel-entry"
                phx-value-ref={entry.ref}
              >
                Cancel
              </button>
            </li>
          ))}
        </ul>
        <form id="ext-upload-form" phx-change="validate-ext" phx-submit="save-external">
          <LiveFileInput upload={ext} />
          <button id="save-ext" type="submit">
            Save External
          </button>
        </form>
      </main>
    );
  },
});
