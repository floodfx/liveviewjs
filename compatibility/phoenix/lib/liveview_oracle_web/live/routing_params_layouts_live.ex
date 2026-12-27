defmodule LiveViewOracleWeb.RoutingParamsLayoutsLive do
  use LiveViewOracleWeb, :live_view

  @impl true
  def mount(params, _session, socket) do
    {:ok,
     assign(socket,
       connection: connection_state(socket),
       section: Map.get(params, "section", ""),
       slug: Map.get(params, "slug", ""),
       mode: Map.get(params, "mode", "compact"),
       link_label: "Reference Layouts"
     ), layout: {__MODULE__, :section_layout}}
  end

  @impl true
  def handle_params(params, _uri, socket) do
    section = Map.get(params, "section", socket.assigns.section)
    slug = Map.get(params, "slug", socket.assigns.slug)
    mode = Map.get(params, "mode", "compact")

    {:noreply,
     assign(socket,
       section: section,
       slug: slug,
       mode: mode,
       page_title: "Docs: #{section}/#{slug}"
     )}
  end

  @impl true
  def handle_event("server-patch-router", %{}, socket) do
    {:noreply,
     push_patch(socket,
       to: "/scenarios/routing.params.layouts/reference/router?mode=compact"
     )}
  end

  def section_layout(assigns) do
    ~H"""
    <main id="oracle-root" data-capability-id="routing.typed-params-and-layouts" data-layout="section-shell">
      <header id="layout-banner" data-oracle-state="layoutSection">{@section}</header>
      {@inner_content}
    </main>
    """
  end

  @impl true
  def render(assigns) do
    ~H"""
    <section id="routing-page">
      <h1>Routing and layouts</h1>
      <p id="connection-state">{@connection}</p>
      <p id="route-section" data-oracle-state="section">{@section}</p>
      <p id="route-slug" data-oracle-state="slug">{@slug}</p>
      <p id="route-mode" data-oracle-state="mode">{@mode}</p>
      <.link id="patch-reference-layouts" patch="/scenarios/routing.params.layouts/reference/layouts?mode=expanded"><span>{@link_label}</span></.link>
      <button id="server-patch-router" type="button" phx-click="server-patch-router">Go to Router</button>
    </section>
    """
  end

  defp connection_state(socket) do
    if connected?(socket), do: "connected", else: "disconnected"
  end
end
