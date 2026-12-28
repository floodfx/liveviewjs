defmodule LiveViewOracleWeb.HookTargetComponent do
  use LiveViewOracleWeb, :live_component

  @impl true
  def mount(socket) do
    {:ok, assign(socket, count: 0)}
  end

  @impl true
  def update(assigns, socket) do
    {:ok, assign(socket, assigns)}
  end

  @impl true
  def handle_event("component-ping", %{"step" => step}, socket) do
    next_count = socket.assigns.count + step
    {:reply, %{ack: "comp-pong:#{step}:#{next_count}"}, assign(socket, count: next_count)}
  end

  @impl true
  def render(assigns) do
    ~H"""
    <section id="hook-component-card" class="hook-component-card">
      <div id="component-hook-el" phx-hook="ComponentTargetHook" data-target-selector="#hook-component-card">
        <span id="component-label" data-oracle-state="componentLabel">{@label}</span>
        <output id="component-count" data-oracle-state="componentCount">{@count}</output>
      </div>
    </section>
    """
  end
end

defmodule LiveViewOracleWeb.ClientHooksPushEventToLive do
  use LiveViewOracleWeb, :live_view

  alias LiveViewOracleWeb.HookTargetComponent

  @impl true
  def mount(_params, _session, socket) do
    {:ok,
     assign(socket,
       connection: if(connected?(socket), do: "connected", else: "disconnected"),
       parent_count: 0,
       comp_label: "initial"
     )}
  end

  @impl true
  def handle_event("parent-update", _params, socket) do
    next_count = socket.assigns.parent_count + 1
    {:noreply, assign(socket, parent_count: next_count, comp_label: "updated:#{next_count}")}
  end

  @impl true
  def render(assigns) do
    ~H"""
    <main id="oracle-root" data-capability-id="client.hooks">
      <h1>Client hooks pushEventTo and beforeUpdate</h1>
      <p id="connection-state">{@connection}</p>
      <p id="parent-count" data-oracle-state="parentCount">{@parent_count}</p>
      <p id="hook-timing-log" phx-update="ignore" data-oracle-state="hookTimingLog"></p>
      <p id="hook-component-reply" phx-update="ignore" data-oracle-state="hookComponentReply"></p>
      <div id="component-host">
        <.live_component module={HookTargetComponent} id="target-comp" label={@comp_label} />
      </div>
      <button id="component-hook-push-btn" type="button">PushEventTo Component</button>
      <button id="parent-update-comp" type="button" phx-click="parent-update">Parent Update Component</button>
    </main>
    """
  end
end
