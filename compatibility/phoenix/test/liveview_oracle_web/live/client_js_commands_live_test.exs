defmodule LiveViewOracleWeb.ClientJsCommandsLiveTest do
  use LiveViewOracleWeb.ConnCase, async: true

  import Phoenix.LiveViewTest

  test "renders JS command bindings and handles composed apply push", %{conn: conn} do
    {:ok, view, html} = live(conn, "/scenarios/client.js.commands")

    assert html =~ "connected"
    assert has_element?(view, "#open-panel")
    assert has_element?(view, "#scope-toggle-btn")
    assert has_element?(view, "#applied-mode", "none")

    view |> element("#apply-fast") |> render_click()
    assert has_element?(view, "#applied-mode", "applied:fast")
  end
end
