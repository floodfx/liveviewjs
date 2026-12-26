defmodule LiveViewOracleWeb.CounterCardComponent do
  use LiveViewOracleWeb, :live_component

  @impl true
  def mount(socket) do
    {:ok, assign(socket, clicks: 0, note: "none")}
  end

  @impl true
  def update(assigns, socket) do
    socket = assign(socket, assigns)
    card_id = socket.assigns.card_id

    {:ok,
     assign(socket,
       card_dom_id: "card-#{card_id}",
       clicks_dom_id: "clicks-#{card_id}",
       clicks_state_key: "clicks-#{card_id}",
       note_dom_id: "note-#{card_id}",
       note_state_key: "note-#{card_id}",
       bump_dom_id: "bump-#{card_id}",
       notify_dom_id: "notify-#{card_id}"
     )}
  end

  @impl true
  def handle_event("bump", %{}, socket) do
    {:noreply, assign(socket, clicks: socket.assigns.clicks + 1)}
  end

  @impl true
  def handle_event("notify-parent", %{}, socket) do
    send(self(), {:card_notified, socket.assigns.card_id, socket.assigns.clicks})
    {:noreply, socket}
  end

  @impl true
  def render(assigns) do
    ~H"""
    <article id={@card_dom_id} class="counter-card">
      <h3>{@title}</h3>
      <output id={@clicks_dom_id} data-oracle-state={@clicks_state_key}>{@clicks}</output>
      <p id={@note_dom_id} data-oracle-state={@note_state_key}>{@note}</p>
      <button id={@bump_dom_id} type="button" phx-click="bump" phx-target={@myself}>Bump</button>
      <button id={@notify_dom_id} type="button" phx-click="notify-parent" phx-target={@myself}>Notify</button>
    </article>
    """
  end
end

defmodule LiveViewOracleWeb.ComponentsStatefulLive do
  use LiveViewOracleWeb, :live_view

  alias LiveViewOracleWeb.CounterCardComponent

  @impl true
  def mount(_params, _session, socket) do
    {:ok,
     assign(socket,
       connection: connection_state(socket),
       last_notified: "none",
       card_b_note: "idle",
       panel_summary: "Two stateful counter cards"
     )}
  end

  @impl true
  def handle_info({:card_notified, card_id, clicks}, socket) do
    {:noreply,
     assign(socket,
       last_notified: "#{card_id}:#{clicks}",
       card_b_note: "synced:#{card_id}:#{clicks}"
     )}
  end

  attr :title, :string, required: true
  attr :badge, :string, required: true
  slot :inner_block, required: true

  defp panel(assigns) do
    ~H"""
    <section class="panel">
      <header class="panel-header">
        <h2>{@title}</h2>
        <span class="panel-badge">{@badge}</span>
      </header>
      <div class="panel-body">
        {render_slot(@inner_block)}
      </div>
    </section>
    """
  end

  @impl true
  def render(assigns) do
    ~H"""
    <main id="oracle-root" data-capability-id="components.stateful-and-stateless">
      <h1>Stateful and stateless components</h1>
      <p id="connection-state">{@connection}</p>
      <p id="last-notified" data-oracle-state="lastNotified">{@last_notified}</p>
      <.panel title="Cards" badge="live">
        <p class="panel-summary">{@panel_summary}</p>
      </.panel>
      <div id="cards">
        <.live_component module={CounterCardComponent} id="alpha" card_id="alpha" title="Alpha" note="idle" />
        <.live_component module={CounterCardComponent} id="beta" card_id="beta" title="Beta" note={@card_b_note} />
      </div>
    </main>
    """
  end

  defp connection_state(socket) do
    if connected?(socket), do: "connected", else: "disconnected"
  end
end
