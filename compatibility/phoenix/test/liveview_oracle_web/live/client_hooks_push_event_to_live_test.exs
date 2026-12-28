defmodule LiveViewOracleWeb.ClientHooksPushEventToLiveTest do
  use LiveViewOracleWeb.ConnCase, async: true

  import Phoenix.LiveViewTest

  test "routes component-ping hook events with reply to stateful component and updates props from parent", %{
    conn: conn
  } do
    {:ok, view, html} = live(conn, "/scenarios/client.hooks.push_event_to")
    assert html =~ "connected"
    assert has_element?(view, "#component-hook-el[phx-hook='ComponentTargetHook']")
    assert has_element?(view, "#component-count", "0")
    assert has_element?(view, "#parent-count", "0")

    view |> with_target("#hook-component-card") |> render_hook("component-ping", %{"step" => 1})
    assert has_element?(view, "#component-count", "1")
    assert has_element?(view, "#parent-count", "0")

    view |> with_target("#hook-component-card") |> render_hook("component-ping", %{"step" => 2})
    assert has_element?(view, "#component-count", "3")

    view |> element("#parent-update-comp") |> render_click()
    assert has_element?(view, "#parent-count", "1")
    assert has_element?(view, "#component-label", "updated:1")
  end
end
