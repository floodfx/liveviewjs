defmodule LiveViewOracleWeb.AssetsStaticTrackingLiveTest do
  use LiveViewOracleWeb.ConnCase, async: true

  import Phoenix.LiveViewTest

  test "detects stale vs latest tracked static assets across mount and patches", %{conn: conn} do
    {:ok, view, html} = live(conn, "/scenarios/assets.static.tracking")
    assert html =~ "connected"
    assert has_element?(view, "#static-changed", "false")
    assert has_element?(view, "#mount-count", "0")
    refute has_element?(view, "#reload-static")

    view |> element("#inject-stale-asset") |> render_click()
    assert has_element?(view, "#asset-mode", "stale")
    assert has_element?(view, "link#tracked-extra-css[href='/assets/oracle-track-v1.css']")

    # Simulate reconnect with stale tracked static asset
    conn_stale =
      put_connect_params(conn, %{
        "_mounts" => 1,
        "_track_static" => [
          "http://localhost:4002/assets/js/app.js",
          "http://localhost:4002/assets/oracle-track-v1.css"
        ]
      })

    {:ok, stale_view, _html} = live(conn_stale, "/scenarios/assets.static.tracking?asset=stale")
    assert has_element?(stale_view, "#static-changed", "true")
    assert has_element?(stale_view, "#reload-static", "New assets available")

    # Simulate reconnect with latest tracked static asset
    conn_latest =
      put_connect_params(conn, %{
        "_mounts" => 2,
        "_track_static" => [
          "http://localhost:4002/assets/js/app.js",
          "http://localhost:4002/assets/oracle-track-v2.css"
        ]
      })

    {:ok, latest_view, _html} = live(conn_latest, "/scenarios/assets.static.tracking?asset=latest")
    assert has_element?(latest_view, "#static-changed", "false")
    refute has_element?(latest_view, "#reload-static")
  end
end
