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
      <section className="tsx-uploads">
        <h1>TSX File Uploads</h1>
        <form id="tsx-upload-form" phx-change="validate" phx-submit="save">
          <div phx-drop-target={upload.ref}>
            <LiveFileInput upload={upload} />
          </div>
          {configErrors.map((err) => (
            <p className="invalid-feedback">{uploadErrorToString(err)}</p>
          ))}
          <ul id="selected-files">
            {upload.entries.map((entry) => (
              <li id={`entry-${entry.ref}`}>
                {entry.type.startsWith("image/") ? <LiveImgPreview entry={entry} width={48} /> : null}
                <span>{entry.name}</span>
                <progress value={entry.progress} max={100} />
                {uploadErrors(upload, entry).map((err) => (
                  <span className="entry-error">{uploadErrorToString(err)}</span>
                ))}
                <button type="button" phx-click="cancel" phx-value-ref={entry.ref}>
                  Cancel
                </button>
              </li>
            ))}
          </ul>
          <button type="submit">Save Uploads</button>
        </form>
        <ul id="saved-uploads">
          {ctx.uploadedSummaries.map((summary) => (
            <li>{summary}</li>
          ))}
        </ul>
      </section>
    );
  },
});
