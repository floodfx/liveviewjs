defmodule LiveViewOracleWeb.RenderingStaticsLive do
  use LiveViewOracleWeb, :live_view

  @impl true
  def mount(_params, _session, socket) do
    {:ok,
     assign(socket,
       connection: connection_state(socket),
       items: ["alpha", "beta"],
       show_details: false,
       details_summary: "expanded"
     )}
  end

  @impl true
  def handle_event("add-item", %{}, socket) do
    {:noreply, assign(socket, items: socket.assigns.items ++ ["gamma"])}
  end

  @impl true
  def handle_event("clear-items", %{}, socket) do
    {:noreply, assign(socket, items: [])}
  end

  @impl true
  def handle_event("toggle-details", %{}, socket) do
    {:noreply, assign(socket, show_details: !socket.assigns.show_details)}
  end

  defp status_badge(assigns) do
    ~H"""
    <span class="badge">{@label}</span>
    """
  end

  @impl true
  def render(assigns) do
    ~H"""
    <main id="oracle-root" data-capability-id="rendering.statics.comprehensions">
      <h1>Statics and comprehensions</h1>
      <p id="connection-state">{@connection}</p>
      <div id="badges">
        <.status_badge label="primary" />
        <.status_badge label="secondary" />
      </div>
      <ul id="items" data-oracle-state="items">
        <li :for={item <- @items} class="item">{item}</li>
      </ul>
      <output id="item-count" data-oracle-state="itemCount">{length(@items)}</output>
      <button id="add-item" type="button" phx-click="add-item">Add item</button>
      <button id="clear-items" type="button" phx-click="clear-items">Clear items</button>
      <button id="toggle-details" type="button" phx-click="toggle-details">Toggle details</button>
      <section :if={@show_details} id="details" data-oracle-state="details">
        <p>Details: {@details_summary}</p>
      </section>
    </main>
    """
  end

  defp connection_state(socket) do
    if connected?(socket), do: "connected", else: "disconnected"
  end
end
