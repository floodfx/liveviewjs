defmodule LiveViewOracleWeb.LifecycleCallbacksLiveTest do
  use LiveViewOracleWeb.ConnCase, async: true

  import Phoenix.LiveViewTest

  test "handles mount/handle_params query params, handle_event, and handle_info diff push", %{conn: conn} do
    disconnected = get(conn, "/scenarios/lifecycle.callbacks.core?tab=metrics")
    assert html_response(disconnected, 200) =~ "disconnected"
    assert html_response(disconnected, 200) =~ "metrics"

    {:ok, view, connected_html} = live(conn, "/scenarios/lifecycle.callbacks.core?tab=metrics")
    assert connected_html =~ "connected"
    assert has_element?(view, "#active-tab", "metrics")
    assert has_element?(view, "#score", "0")
    assert has_element?(view, "#info-status", "idle")

    view |> element("#step-plus-two") |> render_click()
    assert has_element?(view, "#score", "2")
    assert has_element?(view, "#info-status", "synced:2")
  end
end
