defmodule LiveViewOracleWeb.AssetsStaticTrackingLive do
  use LiveViewOracleWeb, :live_view

  @impl true
  def mount(_params, _session, socket) do
    connect_params = get_connect_params(socket) || %{}
    mounts = Map.get(connect_params, "_mounts", 0)
    changed = static_changed?(socket)

    {:ok,
     assign(socket,
       connection: connection_state(socket),
       static_changed: changed,
       reload_banner: if(changed, do: "New assets available", else: ""),
       mounts: mounts,
       asset_mode: "none",
       asset_href: nil
     )}
  end

  @impl true
  def handle_params(params, _uri, socket) do
    asset_mode = Map.get(params, "asset", "none")

    asset_href =
      case asset_mode do
        "stale" -> "/assets/oracle-track-v1.css"
        "latest" -> "/assets/oracle-track-v2.css"
        _ -> nil
      end

    {:noreply, assign(socket, asset_mode: asset_mode, asset_href: asset_href)}
  end

  @impl true
  def handle_event("inject-stale-asset", _params, socket) do
    {:noreply, push_patch(socket, to: "/scenarios/assets.static.tracking?asset=stale")}
  end

  @impl true
  def handle_event("use-latest-asset", _params, socket) do
    {:noreply, push_patch(socket, to: "/scenarios/assets.static.tracking?asset=latest")}
  end

  @impl true
  def render(assigns) do
    ~H"""
    <main id="oracle-root" data-capability-id="assets.static-change-tracking">
      <h1>Tracked static assets</h1>
      <p id="connection-state">{@connection}</p>
      <p id="static-changed" data-oracle-state="staticChanged">{to_string(@static_changed)}</p>
      <p id="mount-count" data-oracle-state="mounts">{@mounts}</p>
      <p id="asset-mode" data-oracle-state="assetMode">{@asset_mode}</p>
      <%= if @asset_href do %><link id="tracked-extra-css" phx-track-static rel="stylesheet" href={@asset_href} /><% end %>
      <%= if @static_changed do %><div id="reload-static" data-oracle-state="reloadBanner">{@reload_banner}</div><% end %>
      <button id="inject-stale-asset" type="button" phx-click="inject-stale-asset">Inject Stale Asset</button>
      <button id="use-latest-asset" type="button" phx-click="use-latest-asset">Use Latest Asset</button>
    </main>
    """
  end

  defp connection_state(socket) do
    if connected?(socket), do: "connected", else: "disconnected"
  end
end
