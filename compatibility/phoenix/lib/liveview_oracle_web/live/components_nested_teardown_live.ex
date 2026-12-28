defmodule LiveViewOracleWeb.InnerLeafComponent do
  use LiveViewOracleWeb, :live_component

  @impl true
  def mount(socket) do
    {:ok, assign(socket, leaf_clicks: 0)}
  end

  @impl true
  def update(assigns, socket) do
    {:ok, assign(socket, assigns)}
  end

  @impl true
  def handle_event("bump-leaf", _params, socket) do
    {:noreply, assign(socket, leaf_clicks: socket.assigns.leaf_clicks + 1)}
  end

  @impl true
  def render(assigns) do
    ~H"""
    <article id="inner-leaf" class="inner-leaf">
      <output id="leaf-clicks" data-oracle-state="leafClicks">{@leaf_clicks}</output>
      <p id="leaf-parent-clicks" data-oracle-state="leafParentClicks">{@outer_clicks}</p>
      <button id="bump-leaf" type="button" phx-click="bump-leaf" phx-target={@myself}>Bump Leaf</button>
    </article>
    """
  end
end

defmodule LiveViewOracleWeb.OuterGroupComponent do
  use LiveViewOracleWeb, :live_component

  alias LiveViewOracleWeb.InnerLeafComponent

  @impl true
  def mount(socket) do
    {:ok, assign(socket, outer_clicks: 0, outer_pings: 0, show_inner: true)}
  end

  @impl true
  def update(assigns, socket) do
    {:ok, assign(socket, assigns)}
  end

  @impl true
  def handle_event("bump-outer", _params, socket) do
    {:noreply, assign(socket, outer_clicks: socket.assigns.outer_clicks + 1)}
  end

  @impl true
  def handle_event("ping-outer", _params, socket) do
    {:noreply, assign(socket, outer_pings: socket.assigns.outer_pings + 1)}
  end

  @impl true
  def handle_event("toggle-inner", _params, socket) do
    {:noreply, assign(socket, show_inner: !socket.assigns.show_inner)}
  end

  @impl true
  def render(assigns) do
    ~H"""
    <section id="outer-group" class="outer-group">
      <output id="outer-clicks" data-oracle-state="outerClicks">{@outer_clicks}</output>
      <output id="outer-pings" data-oracle-state="outerPings">{@outer_pings}</output>
      <p id="inner-mounted" data-oracle-state="innerMounted">{to_string(@show_inner)}</p>
      <button id="bump-outer" type="button" phx-click="bump-outer" phx-target={@myself}>Bump Outer</button>
      <button id="ping-outer" type="button" phx-click="ping-outer" phx-target={@myself}>Ping Outer</button>
      <button id="toggle-inner" type="button" phx-click="toggle-inner" phx-target={@myself}>Toggle Inner</button>
      <div :if={@show_inner} id="inner-host">
        <.live_component module={InnerLeafComponent} id="leaf-1" outer_clicks={@outer_clicks} />
      </div>
    </section>
    """
  end
end

defmodule LiveViewOracleWeb.ComponentsNestedTeardownLive do
  use LiveViewOracleWeb, :live_view

  alias LiveViewOracleWeb.OuterGroupComponent

  @impl true
  def mount(_params, _session, socket) do
    {:ok,
     assign(socket,
       connection: if(connected?(socket), do: "connected", else: "disconnected"),
       show_outer: true,
       parent_pings: 0
     )}
  end

  @impl true
  def handle_event("toggle-outer", _params, socket) do
    {:noreply, assign(socket, show_outer: !socket.assigns.show_outer)}
  end

  @impl true
  def handle_event("parent-ping", _params, socket) do
    {:noreply, assign(socket, parent_pings: socket.assigns.parent_pings + 1)}
  end

  @impl true
  def render(assigns) do
    ~H"""
    <main id="oracle-root" data-capability-id="components.stateful-and-stateless">
      <h1>Nested stateful components teardown</h1>
      <p id="connection-state">{@connection}</p>
      <p id="outer-mounted" data-oracle-state="outerMounted">{to_string(@show_outer)}</p>
      <p id="parent-pings" data-oracle-state="parentPings">{@parent_pings}</p>
      <button id="toggle-outer" type="button" phx-click="toggle-outer">Toggle Outer</button>
      <button id="parent-ping" type="button" phx-click="parent-ping">Ping Parent</button>
      <div :if={@show_outer} id="outer-host">
        <.live_component module={OuterGroupComponent} id="outer-a" />
      </div>
    </main>
    """
  end
end
