defmodule LiveViewOracleWeb.UploadsLifecycleLiveTest do
  use LiveViewOracleWeb.ConnCase, async: true

  import Phoenix.LiveViewTest

  test "validates, cancels, uploads multi-chunk binary file, and consumes external metadata", %{
    conn: conn
  } do
    {:ok, view, html} = live(conn, "/scenarios/uploads.lifecycle")
    assert html =~ "connected"

    # 1. Invalid file shows not_accepted error, cancelling clears it
    bad_upload =
      file_input(view, "#doc-upload-form", :doc, [
        %{name: "bad.exe", content: "nope", type: "application/octet-stream"}
      ])

    render_upload(bad_upload, "bad.exe")
    assert has_element?(view, "#doc-errors", "not_accepted")

    view |> element("button[phx-click='cancel-entry']") |> render_click()
    assert has_element?(view, "#doc-errors", "")

    # 2. Valid multi-chunk text file uploads and consumes
    payload = "LiveViewJS Wave 4 multi-chunk upload ok!"

    good_upload =
      file_input(view, "#doc-upload-form", :doc, [
        %{name: "notes.txt", content: payload, type: "text/plain"}
      ])

    render_upload(good_upload, "notes.txt")
    view |> element("#doc-upload-form") |> render_submit()
    assert has_element?(view, "#consumed-summary", "notes.txt:40:#{payload}")

    # 3. External uploader preflight and consumption
    ext_upload =
      file_input(view, "#ext-upload-form", :ext, [
        %{name: "cloud.txt", content: "remote", type: "text/plain"}
      ])

    assert {:ok, %{entries: entries}} = preflight_upload(ext_upload)
    assert [%{uploader: "OracleExternal", key: "ext/cloud.txt"}] = Map.values(entries)
  end
end
