defmodule LiveViewOracleWeb.UploadsLifecycleLive do
  use LiveViewOracleWeb, :live_view

  @impl true
  def mount(_params, _session, socket) do
    {:ok,
     socket
     |> assign(
       connection: connection_state(socket),
       consumed: "none",
       external_consumed: "none"
     )
     |> allow_upload(:doc,
       accept: ~w(.txt),
       max_entries: 2,
       max_file_size: 100,
       chunk_size: 16,
       auto_upload: true
     )
     |> allow_upload(:ext,
       accept: ~w(.txt),
       max_entries: 1,
       max_file_size: 100,
       auto_upload: true,
       external: &presign_external/2
     )}
  end

  defp presign_external(entry, socket) do
    meta = %{uploader: "OracleExternal", key: "ext/#{entry.client_name}"}
    {:ok, meta, socket}
  end

  @impl true
  def handle_event("validate", _params, socket) do
    {:noreply, socket}
  end

  @impl true
  def handle_event("validate-ext", _params, socket) do
    {:noreply, socket}
  end

  @impl true
  def handle_event("cancel-entry", %{"ref" => ref}, socket) do
    {:noreply, cancel_upload(socket, :doc, ref)}
  end

  @impl true
  def handle_event("save", _params, socket) do
    results =
      consume_uploaded_entries(socket, :doc, fn %{path: path}, entry ->
        content = File.read!(path)
        {:ok, "#{entry.client_name}:#{byte_size(content)}:#{content}"}
      end)

    {:noreply, assign(socket, consumed: Enum.join(results, ";"))}
  end

  @impl true
  def handle_event("save-external", _params, socket) do
    results =
      consume_uploaded_entries(socket, :ext, fn meta, entry ->
        {:ok, "#{entry.client_name}:#{meta.key}"}
      end)

    {:noreply, assign(socket, external_consumed: Enum.join(results, ";"))}
  end

  @impl true
  def render(assigns) do
    ~H"""
    <main id="oracle-root" data-capability-id="uploads.lifecycle">
      <h1>Uploads lifecycle</h1>
      <p id="connection-state">{@connection}</p>
      <p id="doc-errors" data-oracle-state="docErrors">{format_errors(@uploads.doc)}</p>
      <p id="doc-preflighted" data-oracle-state="docPreflighted">{format_preflighted(@uploads.doc)}</p>
      <p id="doc-progress" data-oracle-state="docProgress">{format_progress(@uploads.doc)}</p>
      <p id="consumed-summary" data-oracle-state="consumed">{@consumed}</p>
      <p id="ext-progress" data-oracle-state="extProgress">{format_progress(@uploads.ext)}</p>
      <p id="ext-consumed-summary" data-oracle-state="external-consumed">{@external_consumed}</p>
      <form id="doc-upload-form" phx-change="validate" phx-submit="save">
        <.live_file_input upload={@uploads.doc} />
        <button id="save-doc" type="submit">Save Doc</button>
      </form>
      <ul id="doc-entries" data-oracle-list="docEntries">
        <%= for entry <- @uploads.doc.entries do %>
          <li id={"doc-entry-#{entry.ref}"}><span>{"#{entry.client_name}:#{entry.progress}%"}</span><button id={"cancel-doc-#{entry.ref}"} type="button" phx-click="cancel-entry" phx-value-ref={entry.ref}>Cancel</button></li>
        <% end %>
      </ul>
      <form id="ext-upload-form" phx-change="validate-ext" phx-submit="save-external">
        <.live_file_input upload={@uploads.ext} />
        <button id="save-ext" type="submit">Save External</button>
      </form>
    </main>
    """
  end

  defp format_errors(upload) do
    config_errs = Enum.map(upload_errors(upload), &Atom.to_string/1)

    entry_errs =
      for entry <- upload.entries, err <- upload_errors(upload, entry) do
        Atom.to_string(err)
      end

    Enum.join(config_errs ++ entry_errs, ",")
  end

  defp format_preflighted(upload) do
    upload.entries
    |> Enum.filter(& &1.preflighted?)
    |> Enum.map(& &1.ref)
    |> Enum.join(",")
  end

  defp format_progress(upload) do
    upload.entries
    |> Enum.map(fn entry -> "#{entry.client_name}:#{entry.progress}" end)
    |> Enum.join(",")
  end

  defp connection_state(socket) do
    if connected?(socket), do: "connected", else: "disconnected"
  end
end
