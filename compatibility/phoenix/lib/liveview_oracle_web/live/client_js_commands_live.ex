defmodule LiveViewOracleWeb.ClientJsCommandsLive do
  use LiveViewOracleWeb, :live_view

  alias Phoenix.LiveView.JS

  @impl true
  def mount(_params, _session, socket) do
    connection_state = if connected?(socket), do: "connected", else: "disconnected"
    {:ok, assign(socket, connection_state: connection_state, applied_mode: "none")}
  end

  @impl true
  def handle_event("apply", %{"mode" => mode}, socket) do
    {:noreply, assign(socket, :applied_mode, "applied:#{mode}")}
  end

  defp open_panel_js do
    JS.show(to: "#panel")
    |> JS.set_attribute({"aria-expanded", "true"}, to: "#panel")
    |> JS.focus(to: "#panel-input")
  end

  defp toggle_scoped_js do
    JS.toggle_class("highlighted", to: {:closest, ".scope-card"})
    |> JS.toggle_attribute({"data-state", "open", "closed"}, to: {:closest, ".scope-card"})
    |> JS.toggle_class("is-accent", to: {:inner, ".scope-badge"})
  end

  defp apply_fast_js do
    JS.push("apply", value: %{mode: "fast"})
    |> JS.add_class("is-active", to: "#panel")
  end

  @impl true
  def render(assigns) do
    ~H"""
    <main id="oracle-root" data-capability-id="client.js-commands">
      <h1>JS commands</h1>
      <p id="connection-state">{@connection_state}</p>
      <p id="applied-mode" data-oracle-state="appliedMode">{@applied_mode}</p>
      <button id="open-panel" type="button" phx-click={open_panel_js()}>Open panel</button>
      <section
        id="panel"
        class="panel"
        style="display: none;"
        aria-expanded="false"
        data-oracle-inspect="panel"
      >
        <input id="panel-input" type="text" value="" />
      </section>
      <div id="scope-card" class="scope-card" data-state="closed" data-oracle-inspect="card">
        <button id="scope-toggle-btn" type="button" phx-click={toggle_scoped_js()}>
          <span class="scope-badge" data-oracle-inspect="badge">Toggle scope</span>
        </button>
      </div>
      <button id="apply-fast" type="button" phx-click={apply_fast_js()}>Apply fast</button>
    </main>
    """
  end
end
