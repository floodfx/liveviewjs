import assert from "node:assert/strict";
import test from "node:test";
import { liveViewVersionFromEvents } from "../src/protocol.mjs";

test("LiveView version detection ignores Phoenix channel replies", () => {
  const events = [
    {
      direction: "server-to-client",
      payload: [null, "10", "phoenix", "phx_reply", { status: "ok", response: {} }],
    },
    {
      direction: "server-to-client",
      payload: [
        "4",
        "4",
        "lv:phx-view",
        "phx_reply",
        {
          status: "ok",
          response: { liveview_version: "1.2.12" },
        },
      ],
    },
  ];

  assert.equal(liveViewVersionFromEvents(events), "1.2.12");
});
