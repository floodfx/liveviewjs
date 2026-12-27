defmodule LiveViewOracleWeb.CollectionsStreamsLive do
  use LiveViewOracleWeb, :live_view

  @impl true
  def mount(_params, _session, socket) do
    connection_state = if connected?(socket), do: "connected", else: "disconnected"

    socket =
      socket
      |> assign(connection_state: connection_state, step: "mounted")
      |> stream(:items, [
        %{id: 1, label: "Alpha"},
        %{id: 2, label: "Beta"}
      ])

    {:ok, socket}
  end

  @impl true
  def handle_event("prepend", _params, socket) do
    socket =
      socket
      |> assign(:step, "prepended")
      |> stream_insert(:items, %{id: 3, label: "Gamma"}, at: 0)

    {:noreply, socket}
  end

  def handle_event("append-limited", _params, socket) do
    socket =
      socket
      |> assign(:step, "appended-limited")
      |> stream_insert(:items, %{id: 4, label: "Delta"}, at: -1, limit: -3)

    {:noreply, socket}
  end

  def handle_event("update-item", _params, socket) do
    socket =
      socket
      |> assign(:step, "updated")
      |> stream_insert(:items, %{id: 2, label: "Beta (edited)"}, update_only: true)

    {:noreply, socket}
  end

  def handle_event("delete-item", _params, socket) do
    socket =
      socket
      |> assign(:step, "deleted")
      |> stream_delete_by_dom_id(:items, "items-1")

    {:noreply, socket}
  end

  def handle_event("reset-items", _params, socket) do
    socket =
      socket
      |> assign(:step, "reset")
      |> stream(
        :items,
        [
          %{id: 10, label: "Reset One"},
          %{id: 11, label: "Reset Two"}
        ],
        reset: true
      )

    {:noreply, socket}
  end

  @impl true
  def render(assigns) do
    ~H"""
    <main id="oracle-root" data-capability-id="collections.streams">
      <h1>LiveView streams</h1>
      <p id="connection-state">{@connection_state}</p>
      <p id="stream-step" data-oracle-state="step">{@step}</p>
      <ul id="items" phx-update="stream" data-oracle-list="items">
        <li :for={{dom_id, item} <- @streams.items} id={dom_id}>{item.label}</li>
      </ul>
      <button id="prepend-item" type="button" phx-click="prepend">Prepend</button>
      <button id="append-limited" type="button" phx-click="append-limited">Append limited</button>
      <button id="update-item" type="button" phx-click="update-item">Update item</button>
      <button id="delete-item" type="button" phx-click="delete-item">Delete item</button>
      <button id="reset-items" type="button" phx-click="reset-items">Reset items</button>
    </main>
    """
  end
end
