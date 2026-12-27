defmodule LiveViewOracleWeb.RoutingParamsLayoutsLiveTest do
  use LiveViewOracleWeb.ConnCase, async: true

  import Phoenix.LiveViewTest

  test "renders dynamic path params inside layout shell and updates across client and server patches", %{
    conn: conn
  } do
    {:ok, view, html} =
      live(conn, "/scenarios/routing.params.layouts/guides/quickstart?mode=compact")

    assert html =~ "connected"
    assert has_element?(view, "#layout-banner", "guides")
    assert has_element?(view, "#route-section", "guides")
    assert has_element?(view, "#route-slug", "quickstart")
    assert has_element?(view, "#route-mode", "compact")

    view |> element("#patch-reference-layouts") |> render_click()
    assert_patched(view, "/scenarios/routing.params.layouts/reference/layouts?mode=expanded")
    assert has_element?(view, "#layout-banner", "reference")
    assert has_element?(view, "#route-section", "reference")
    assert has_element?(view, "#route-slug", "layouts")
    assert has_element?(view, "#route-mode", "expanded")

    view |> element("#server-patch-router") |> render_click()
    assert_patched(view, "/scenarios/routing.params.layouts/reference/router?mode=compact")
    assert has_element?(view, "#layout-banner", "reference")
    assert has_element?(view, "#route-section", "reference")
    assert has_element?(view, "#route-slug", "router")
    assert has_element?(view, "#route-mode", "compact")
  end
end
