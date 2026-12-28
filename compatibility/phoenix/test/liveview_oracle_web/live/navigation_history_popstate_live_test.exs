defmodule LiveViewOracleWeb.NavigationHistoryPopstateLiveTest do
  use LiveViewOracleWeb.ConnCase, async: true

  import Phoenix.LiveViewTest

  test "supports link patch, server push_patch, and push_navigate for browser history popstate", %{conn: conn} do
    {:ok, view, html} = live(conn, "/scenarios/navigation.history.popstate")

    assert html =~ "History popstate"
    assert page_title(view) =~ "History: start"
    assert has_element?(view, "#history-view", "source")
    assert has_element?(view, "#history-step", "start")

    view |> element("#patch-step-one") |> render_click()
    assert_patched(view, "/scenarios/navigation.history.popstate?step=one")
    assert page_title(view) =~ "History: one"
    assert has_element?(view, "#history-step", "one")

    view |> element("#server-patch-two") |> render_click()
    assert_patched(view, "/scenarios/navigation.history.popstate?step=two")
    assert page_title(view) =~ "History: two"
    assert has_element?(view, "#history-step", "two")

    {:ok, detail_view, detail_html} =
      view
      |> element("#navigate-detail")
      |> render_click()
      |> follow_redirect(conn, "/scenarios/navigation.history.detail?from=two")

    assert detail_html =~ "History detail"
    assert page_title(detail_view) =~ "History Detail: two"
    assert has_element?(detail_view, "#history-view", "detail")
    assert has_element?(detail_view, "#history-from", "two")
  end
end
