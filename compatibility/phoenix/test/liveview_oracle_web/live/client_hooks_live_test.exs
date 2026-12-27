defmodule LiveViewOracleWeb.ClientHooksLiveTest do
  use LiveViewOracleWeb.ConnCase, async: true

  import Phoenix.LiveViewTest

  test "supports hook-ping reply, server push_event, and hook unmount toggle", %{conn: conn} do
    {:ok, view, html} = live(conn, "/scenarios/client.hooks.lifecycle")

    assert html =~ "connected"
    assert has_element?(view, "#hook-target[phx-hook='OracleHook']")
    assert has_element?(view, "#ping-count", "0")

    render_hook(view, "hook-ping", %{"count" => 1})
    assert has_element?(view, "#ping-count", "1")

    view |> element("#trigger-server-push") |> render_click()
    assert_push_event(view, "server-notify", %{note: "hello"})

    view |> element("#toggle-hook") |> render_click()
    refute has_element?(view, "#hook-target")
    assert has_element?(view, "#hook-mounted-flag", "false")
  end
end
