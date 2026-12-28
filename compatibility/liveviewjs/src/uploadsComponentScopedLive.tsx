import { createLiveComponent, createLiveView, LiveFileInput, UploadConfig, uploadErrors } from "liveviewjs";

export type ComponentUploaderContext = {
  consumed: string;
};

export type ComponentUploaderEvents =
  | { type: "validate" }
  | { type: "cancel-entry"; ref: string }
  | { type: "save" };

export type ComponentUploaderParentInfo = {
  type: "component-uploaded";
  summary: string;
};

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

export const componentUploaderComponent = createLiveComponent<
  ComponentUploaderContext,
  ComponentUploaderEvents,
  ComponentUploaderParentInfo
>({
  async mount(socket) {
    socket.assign({ consumed: "none" });
    await socket.allowUpload("avatar", {
      accept: [".txt"],
      max_entries: 1,
      max_file_size: 100,
      chunk_size: 16,
      auto_upload: true,
    });
  },
  async handleEvent(event, socket) {
    if (event.type === "cancel-entry") {
      await socket.cancelUpload("avatar", event.ref);
    } else if (event.type === "save") {
      const results = await socket.consumeUploadedEntries("avatar", async (meta, entry) => {
        const bytes = await meta.readBytes();
        const text = await meta.readText();
        return { name: entry.name, size: bytes.byteLength, text };
      });
      const consumed = results.map((r) => `${r.name}:${r.size}:${r.text}`).join(";");
      const summary = results.length > 0 ? `received:${results[0].name}:${results[0].size}` : "none";
      socket.assign({ consumed });
      socket.sendParentInfo({ type: "component-uploaded", summary });
    }
  },
  render(ctx, meta) {
    const avatar = meta.uploads.avatar;
    return (
      <section id="component-uploader" class="uploader-card">
        <h2>Component Uploader</h2>
        <p id="comp-errors" data-oracle-state="componentErrors">
          {formatErrors(avatar)}
        </p>
        <p id="comp-preflighted" data-oracle-state="componentPreflighted">
          {formatPreflighted(avatar)}
        </p>
        <p id="comp-progress" data-oracle-state="componentProgress">
          {formatProgress(avatar)}
        </p>
        <p id="comp-consumed" data-oracle-state="componentConsumed">
          {ctx.consumed}
        </p>
        <div id="component-drop-zone" phx-drop-target={avatar.ref} data-oracle-inspect="dropZone">
          Drop avatar here
        </div>
        <form id="component-upload-form" phx-change="validate" phx-submit="save" phx-target={meta.myself}>
          <LiveFileInput upload={avatar} />
          <button id="save-component-upload" type="submit">
            Save Component Upload
          </button>
        </form>
        <ul id="component-entries" data-oracle-list="componentEntries">
          {avatar.entries.map((entry) => (
            <li id={`comp-entry-${entry.ref}`}>
              <span>{`${entry.name}:${entry.progress}%`}</span>
              <button
                id={`cancel-comp-${entry.ref}`}
                type="button"
                phx-click="cancel-entry"
                phx-value-ref={entry.ref}
                phx-target={meta.myself}
              >
                Cancel
              </button>
            </li>
          ))}
        </ul>
      </section>
    );
  },
});

export type UploadsComponentScopedContext = {
  connection: "connected" | "disconnected";
  parentSummary: string;
};

export const uploadsComponentScopedLiveView = createLiveView<
  UploadsComponentScopedContext,
  never,
  ComponentUploaderParentInfo
>({
  mount(socket) {
    socket.assign({
      connection: socket.connected ? "connected" : "disconnected",
      parentSummary: "none",
    });
  },
  handleInfo(info, socket) {
    if (info.type === "component-uploaded") {
      socket.assign({ parentSummary: info.summary });
    }
  },
  async render(ctx, meta) {
    return (
      <main id="oracle-root" data-capability-id="uploads.lifecycle">
        <h1>Component scoped uploads</h1>
        <p id="connection-state">{ctx.connection}</p>
        <p id="parent-upload-summary" data-oracle-state="parentSummary">
          {ctx.parentSummary}
        </p>
        <div id="uploader-slot">
          {await meta.live_component(componentUploaderComponent, { id: "uploader" })}
        </div>
      </main>
    );
  },
});
