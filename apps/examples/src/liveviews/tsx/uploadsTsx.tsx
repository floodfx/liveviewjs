import {
  createLiveView,
  LiveFileInput,
  LiveImgPreview,
  uploadErrors,
  uploadErrorToString,
} from "liveviewjs";

export type UploadsTsxContext = {
  uploadedSummaries: string[];
};

export type UploadsTsxEvents =
  | { type: "validate" }
  | { type: "cancel"; ref: string }
  | { type: "save" };

export const tsxUploadsLiveView = createLiveView<UploadsTsxContext, UploadsTsxEvents>({
  async mount(socket) {
    socket.assign({ uploadedSummaries: [] });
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
      const results = await socket.consumeUploadedEntries("documents", async (meta, entry) => {
        const bytes = await meta.readBytes();
        return `${entry.name} (${bytes.byteLength} bytes)`;
      });
      socket.assign({
        uploadedSummaries: [...socket.context.uploadedSummaries, ...results],
      });
    }
  },
  render(ctx, meta) {
    const upload = meta.uploads.documents;
    const configErrors = uploadErrors(upload);
    return (
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <h1>TSX File Uploads</h1>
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
          {ctx.uploadedSummaries.map((summary) => (
            <li className="rounded-lg border border-slate-200 bg-slate-50 px-4 py-2.5 text-sm text-slate-700">
              {summary}
            </li>
          ))}
        </ul>
      </section>
    );
  },
});
