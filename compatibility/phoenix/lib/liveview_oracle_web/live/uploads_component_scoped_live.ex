defmodule LiveViewOracleWeb.ComponentUploaderComponent do
  use LiveViewOracleWeb, :live_component

  @impl true
  def mount(socket) do
    {:ok,
     socket
     |> assign(consumed: "none")
     |> allow_upload(:avatar,
       accept: ~w(.txt),
       max_entries: 1,
       max_file_size: 100,
       chunk_size: 16,
       auto_upload: true
     )}
  end

  @impl true
  def handle_event("validate", _params, socket) do
    {:noreply, socket}
  end

  @impl true
  def handle_event("cancel-entry", %{"ref" => ref}, socket) do
    {:noreply, cancel_upload(socket, :avatar, ref)}
  end

  @impl true
  def handle_event("save", _params, socket) do
    results =
      consume_uploaded_entries(socket, :avatar, fn %{path: path}, entry ->
        content = File.read!(path)
        {:ok, {entry.client_name, byte_size(content), content}}
      end)

    consumed =
      Enum.map_join(results, ";", fn {name, size, content} -> "#{name}:#{size}:#{content}" end)

    parent_summary =
      case results do
        [{name, size, _content} | _] -> "received:#{name}:#{size}"
        [] -> "none"
      end

    send(self(), {:component_uploaded, parent_summary})
    {:noreply, assign(socket, consumed: consumed)}
  end

  @impl true
  def render(assigns) do
    ~H"""
    <section id="component-uploader" class="uploader-card">
      <h2>Component Uploader</h2>
      <p id="comp-errors" data-oracle-state="componentErrors">{format_errors(@uploads.avatar)}</p>
      <p id="comp-preflighted" data-oracle-state="componentPreflighted">{format_preflighted(@uploads.avatar)}</p>
      <p id="comp-progress" data-oracle-state="componentProgress">{format_progress(@uploads.avatar)}</p>
      <p id="comp-consumed" data-oracle-state="componentConsumed">{@consumed}</p>
      <div id="component-drop-zone" phx-drop-target={@uploads.avatar.ref} data-oracle-inspect="dropZone">Drop avatar here</div>
      <form id="component-upload-form" phx-change="validate" phx-submit="save" phx-target={@myself}>
        <.live_file_input upload={@uploads.avatar} />
        <button id="save-component-upload" type="submit">Save Component Upload</button>
      </form>
      <ul id="component-entries" data-oracle-list="componentEntries">
        <%= for entry <- @uploads.avatar.entries do %>
          <li id={"comp-entry-#{entry.ref}"}><span>{"#{entry.client_name}:#{entry.progress}%"}</span><button id={"cancel-comp-#{entry.ref}"} type="button" phx-click="cancel-entry" phx-value-ref={entry.ref} phx-target={@myself}>Cancel</button></li>
        <% end %>
      </ul>
    </section>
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
end

defmodule LiveViewOracleWeb.UploadsComponentScopedLive do
  use LiveViewOracleWeb, :live_view

  alias LiveViewOracleWeb.ComponentUploaderComponent

  @impl true
  def mount(_params, _session, socket) do
    {:ok,
     assign(socket,
       connection: if(connected?(socket), do: "connected", else: "disconnected"),
       parent_summary: "none"
     )}
  end

  @impl true
  def handle_info({:component_uploaded, summary}, socket) do
    {:noreply, assign(socket, parent_summary: summary)}
  end

  @impl true
  def render(assigns) do
    ~H"""
    <main id="oracle-root" data-capability-id="uploads.lifecycle">
      <h1>Component scoped uploads</h1>
      <p id="connection-state">{@connection}</p>
      <p id="parent-upload-summary" data-oracle-state="parentSummary">{@parent_summary}</p>
      <div id="uploader-slot">
        <.live_component module={ComponentUploaderComponent} id="uploader" />
      </div>
    </main>
    """
  end
end
