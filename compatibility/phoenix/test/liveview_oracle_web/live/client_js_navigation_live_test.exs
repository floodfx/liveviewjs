defmodule LiveViewOracleWeb.ClientJsNavigationLiveTest do
  use LiveViewOracleWeb.ConnCase, async: true

  import Phoenix.LiveViewTest

  test "renders JS.exec, JS.ignore_attributes, blocking JS.dispatch, JS.patch, and JS.navigate bindings", %{conn: conn} do
    {:ok, view, html} = live(conn, "/scenarios/client.js.navigation")

    assert html =~ "connected"
    assert page_title(view) =~ "JS Nav: initial"
    assert has_element?(view, "#js-nav-tab", "initial")
    assert has_element?(view, "#sync-status", "idle")
    assert has_element?(view, "#exec-target[data-run-cmd]")
    assert has_element?(view, "#run-exec")
    assert has_element?(view, "#run-blocking-dispatch")
    assert has_element?(view, "#js-patch-tab")
    assert has_element?(view, "#js-navigate-dest")

    view |> element("#run-blocking-dispatch") |> render_click()
    assert has_element?(view, "#sync-status", "synced:after-dispatch")

    view |> element("#js-patch-tab") |> render_click()
    assert_patched(view, "/scenarios/client.js.navigation?tab=patched")
    assert page_title(view) =~ "JS Nav: patched"
    assert has_element?(view, "#js-nav-tab", "patched")

    {:ok, dest_view, dest_html} =
      view
      |> element("#js-navigate-dest")
      |> render_click()
      |> follow_redirect(conn, "/scenarios/client.js.navigation.dest?via=js")

    assert dest_html =~ "JS navigation destination"
    assert page_title(dest_view) =~ "JS Nav Dest: js"
    assert has_element?(dest_view, "#js-dest-status", "arrived")
    assert has_element?(dest_view, "#js-dest-via", "js")
  end
end
