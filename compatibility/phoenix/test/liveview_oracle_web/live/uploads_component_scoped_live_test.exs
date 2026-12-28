defmodule LiveViewOracleWeb.UploadsComponentScopedLiveTest do
  use LiveViewOracleWeb.ConnCase, async: true

  import Phoenix.LiveViewTest

  test "validates, cancels, uploads multi-chunk file, and notifies parent from stateful LiveComponent", %{
    conn: conn
  } do
    {:ok, view, html} = live(conn, "/scenarios/uploads.component.scoped")
    assert html =~ "connected"
    assert has_element?(view, "#component-drop-zone[phx-drop-target]")
    assert has_element?(view, "#parent-upload-summary", "none")

    # 1. Invalid file shows not_accepted error, component-targeted cancel clears it
    bad_upload =
      file_input(view, "#component-upload-form", :avatar, [
        %{name: "bad.exe", content: "nope", type: "application/octet-stream"}
      ])

    render_upload(bad_upload, "bad.exe")
    assert has_element?(view, "#comp-errors", "not_accepted")

    view |> element("button[phx-click='cancel-entry']") |> render_click()
    assert has_element?(view, "#comp-errors", "")

    # 2. Valid multi-chunk text file uploads inside component and notifies parent
    payload = "Component upload payload ok!"

    good_upload =
      file_input(view, "#component-upload-form", :avatar, [
        %{name: "avatar.txt", content: payload, type: "text/plain"}
      ])

    render_upload(good_upload, "avatar.txt")
    view |> element("#component-upload-form") |> render_submit()
    assert has_element?(view, "#comp-consumed", "avatar.txt:28:#{payload}")
    assert has_element?(view, "#parent-upload-summary", "received:avatar.txt:28")
  end
end
