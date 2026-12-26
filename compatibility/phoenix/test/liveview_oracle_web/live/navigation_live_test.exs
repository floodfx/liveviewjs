defmodule LiveViewOracleWeb.NavigationLiveTest do
  use LiveViewOracleWeb.ConnCase, async: true

  import Phoenix.LiveViewTest

  test "supports link patch, server push_patch with flash/clear-flash, and push_navigate with flash transfer", %{
    conn: conn
  } do
    {:ok, view, html} = live(conn, "/scenarios/navigation.patch.redirect")

    assert html =~ "Live navigation"
    assert page_title(view) =~ "Navigation: overview"
    assert has_element?(view, "#active-tab", "overview")

    view |> element("#link-patch") |> render_click()
    assert_patched(view, "/scenarios/navigation.patch.redirect?tab=details")
    assert page_title(view) =~ "Navigation: details"
    assert has_element?(view, "#active-tab", "details")

    view |> element("#server-patch-flash") |> render_click()
    assert_patched(view, "/scenarios/navigation.patch.redirect?tab=saved")
    assert has_element?(view, "#flash-info", "Saved")

    view |> element("#clear-flash") |> render_click()
    assert has_element?(view, "#flash-info", "")

    {:ok, dest_view, dest_html} =
      view
      |> element("#navigate-dest")
      |> render_click()
      |> follow_redirect(conn, "/scenarios/navigation.destination")

    assert dest_html =~ "Navigation destination"
    assert page_title(dest_view) =~ "Navigation: destination"
    assert has_element?(dest_view, "#dest-status", "arrived")
    assert has_element?(dest_view, "#dest-flash", "Moved")
  end
end
