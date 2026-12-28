defmodule LiveViewOracleWeb.RenderingKeyedMovesLive do
  use LiveViewOracleWeb, :live_view

  @impl true
  def mount(_params, _session, socket) do
    items = [
      %{id: "a", dom_id: "item-a", label: "Alpha", badge: "v1"},
      %{id: "b", dom_id: "item-b", label: "Beta", badge: "v1"},
      %{id: "c", dom_id: "item-c", label: "Gamma", badge: "v1"}
    ]

    {:ok,
     assign(socket,
       connection: connection_state(socket),
       step: "mounted",
       items: items,
       item_count: length(items)
     )}
  end

  @impl true
  def handle_event("reverse-items", %{}, socket) do
    {:noreply,
     assign(socket,
       step: "reversed",
       items: Enum.reverse(socket.assigns.items)
     )}
  end

  def handle_event("move-top-update", %{}, socket) do
    items = socket.assigns.items

    updated =
      case List.pop_at(items, -1) do
        {nil, _} -> items
        {last, rest} -> [%{last | badge: "v2"} | rest]
      end

    {:noreply,
     assign(socket,
       step: "moved-top-updated",
       items: updated
     )}
  end

  def handle_event("prepend-item", %{}, socket) do
    new_item = %{id: "d", dom_id: "item-d", label: "Delta", badge: "v1"}
    updated = [new_item | socket.assigns.items]

    {:noreply,
     assign(socket,
       step: "prepended",
       items: updated,
       item_count: length(updated)
     )}
  end

  def handle_event("delete-second", %{}, socket) do
    updated = List.delete_at(socket.assigns.items, 1)

    {:noreply,
     assign(socket,
       step: "deleted-second",
       items: updated,
       item_count: length(updated)
     )}
  end

  def handle_event("clear-items", %{}, socket) do
    {:noreply,
     assign(socket,
       step: "cleared",
       items: [],
       item_count: 0
     )}
  end

  def handle_event("refill-items", %{}, socket) do
    updated = [
      %{id: "e", dom_id: "item-e", label: "Epsilon", badge: "v1"},
      %{id: "f", dom_id: "item-f", label: "Zeta", badge: "v1"}
    ]

    {:noreply,
     assign(socket,
       step: "refilled",
       items: updated,
       item_count: length(updated)
     )}
  end

  @impl true
  def render(assigns) do
    ~H"""
    <main id="oracle-root" data-capability-id="rendering.keyed.moves">
      <h1>Keyed comprehension moves</h1>
      <p id="connection-state">{@connection}</p>
      <p id="step" data-oracle-state="step">{@step}</p>
      <ul id="items" data-oracle-state="items">
        <li :for={item <- @items} :key={item.id} id={item.dom_id} class="item"><span class="label">{item.label}</span>:<span class="badge">{item.badge}</span></li>
      </ul>
      <output id="item-count" data-oracle-state="itemCount">{@item_count}</output>
      <button id="reverse-items" type="button" phx-click="reverse-items">Reverse</button>
      <button id="move-top-update" type="button" phx-click="move-top-update">Move top &amp; update</button>
      <button id="prepend-item" type="button" phx-click="prepend-item">Prepend</button>
      <button id="delete-second" type="button" phx-click="delete-second">Delete second</button>
      <button id="clear-items" type="button" phx-click="clear-items">Clear</button>
      <button id="refill-items" type="button" phx-click="refill-items">Refill</button>
    </main>
    """
  end

  defp connection_state(socket) do
    if connected?(socket), do: "connected", else: "disconnected"
  end
end
