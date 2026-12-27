defmodule LiveViewOracleWeb.NavigationPatchRedirectLive do
  use LiveViewOracleWeb, :live_view

  @impl true
  def mount(_params, _session, socket) do
    {:ok,
     assign(socket,
       connection: connection_state(socket),
       tab: "overview",
       details_label: "Go to details"
     )}
  end

  @impl true
  def handle_params(params, _uri, socket) do
    tab = Map.get(params, "tab", "overview")
    {:noreply, assign(socket, tab: tab, page_title: "Navigation: #{tab}")}
  end

  @impl true
  def handle_event("server-patch-flash", %{}, socket) do
    {:noreply,
     socket
     |> put_flash(:info, "Saved")
     |> push_patch(to: "/scenarios/navigation.patch.redirect?tab=saved")}
  end

  @impl true
  def handle_event("navigate-dest", %{}, socket) do
    {:noreply,
     socket
     |> put_flash(:info, "Moved")
     |> push_navigate(to: "/scenarios/navigation.destination")}
  end

  @impl true
  def render(assigns) do
    ~H"""
    <main id="oracle-root" data-capability-id="navigation.patch-and-redirect">
      <h1>Live navigation</h1>
      <p id="connection-state">{@connection}</p>
      <p id="active-tab" data-oracle-state="tab">{@tab}</p>
      <p id="flash-info" data-oracle-state="flashInfo">{Phoenix.Flash.get(@flash, :info) || ""}</p>
      <.link id="link-patch" patch="/scenarios/navigation.patch.redirect?tab=details"><span>{@details_label}</span></.link>
      <button id="server-patch-flash" type="button" phx-click="server-patch-flash">Patch and Flash</button>
      <button id="clear-flash" type="button" phx-click="lv:clear-flash" phx-value-key="info">Clear Flash</button>
      <button id="navigate-dest" type="button" phx-click="navigate-dest">Navigate Destination</button>
    </main>
    """
  end

  defp connection_state(socket) do
    if connected?(socket), do: "connected", else: "disconnected"
  end
end

defmodule LiveViewOracleWeb.NavigationDestinationLive do
  use LiveViewOracleWeb, :live_view

  @impl true
  def mount(_params, _session, socket) do
    {:ok,
     assign(socket,
       connection: connection_state(socket),
       destination: "arrived",
       page_title: "Navigation: destination"
     )}
  end

  @impl true
  def render(assigns) do
    ~H"""
    <main id="oracle-root" data-capability-id="navigation.patch-and-redirect">
      <h1>Navigation destination</h1>
      <p id="connection-state">{@connection}</p>
      <p id="dest-status" data-oracle-state="destination">{@destination}</p>
      <p id="dest-flash" data-oracle-state="flashInfo">{Phoenix.Flash.get(@flash, :info) || ""}</p>
    </main>
    """
  end

  defp connection_state(socket) do
    if connected?(socket), do: "connected", else: "disconnected"
  end
end
