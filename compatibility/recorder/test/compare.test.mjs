import assert from "node:assert/strict";
import test from "node:test";
import {
  assertBrowserOutcomesMatch,
  assertFixtureMatches,
  assertProtocolLifecycleMatches,
  assertRuntimeHygiene,
} from "../src/compare.mjs";

test("a deliberate protocol regression identifies the failing frame field", () => {
  const expected = {
    webSocket: { events: [{ payload: ["JOIN_1", "REF_1", "lv:VIEW_1", "phx_reply", { status: "ok" }] }] },
  };
  const regressed = structuredClone(expected);
  regressed.webSocket.events[0].payload[4].status = "error";

  assert.throws(
    () => assertFixtureMatches(regressed, expected, "protocol.lifecycle.basic"),
    /protocol\.lifecycle\.basic at trace\.webSocket\.events\[0\]\.payload\[4\]\.status/,
  );
});

test("an identical normalized fixture passes", () => {
  const trace = { http: { response: { status: 200 } }, webSocket: { events: [] } };
  assert.doesNotThrow(() => assertFixtureMatches(structuredClone(trace), trace, "protocol.lifecycle.basic"));
});

test("JSON object member order is not treated as protocol ordering", () => {
  const actual = { response: { rendered: {}, liveview_version: "1.2.9" } };
  const expected = { response: { liveview_version: "1.2.9", rendered: {} } };
  assert.doesNotThrow(() => assertFixtureMatches(actual, expected, "protocol.lifecycle.basic"));
});

test("differential comparison ignores implementation DOM while requiring browser outcome parity", () => {
  const oracle = [{ name: "after-increment", dom: "<div>phoenix</div>", outcome: { count: "1" } }];
  const liveViewJs = [{ name: "after-increment", dom: "<main>liveviewjs</main>", outcome: { count: "1" } }];

  assert.doesNotThrow(() => assertBrowserOutcomesMatch(liveViewJs, oracle, "protocol.lifecycle.basic"));
  liveViewJs[0].outcome.count = "0";
  assert.throws(
    () => assertBrowserOutcomesMatch(liveViewJs, oracle, "protocol.lifecycle.basic"),
    /browser outcome drift: protocol\.lifecycle\.basic at outcomes\[0\]\.outcome\.count/,
  );
});

test("differential protocol comparison requires correlated lifecycle envelopes", () => {
  const oracle = [
    { type: "open" },
    { direction: "client-to-server", payload: ["JOIN_1", "REF_1", "lv:VIEW_1", "event", { event: "increment", type: "click", value: { value: "" } }] },
    { direction: "server-to-client", payload: ["JOIN_1", "REF_1", "lv:VIEW_1", "phx_reply", { status: "ok", response: { diff: { 0: "1" } } }] },
    { type: "close" },
  ];
  const liveViewJs = structuredClone(oracle);

  assert.doesNotThrow(() => assertProtocolLifecycleMatches(liveViewJs, oracle, "protocol.lifecycle.basic"));
  liveViewJs[2].payload[4].response.diff = { 0: "regressed" };
  assert.throws(
    () => assertProtocolLifecycleMatches(liveViewJs, oracle, "protocol.lifecycle.basic"),
    /protocol lifecycle drift: protocol\.lifecycle\.basic at protocolLifecycle\[2\]\.payload\.tree\.0/,
  );
});

test("differential protocol comparison compares server-initiated diff frames", () => {
  const oracle = [
    { type: "open" },
    { direction: "server-to-client", payload: ["JOIN_1", null, "lv:VIEW_1", "diff", { 3: "synced:2" }] },
    { type: "close" },
  ];
  const liveViewJs = structuredClone(oracle);

  assert.doesNotThrow(() => assertProtocolLifecycleMatches(liveViewJs, oracle, "lifecycle.callbacks.core"));
  liveViewJs[1].payload[4] = { 3: "synced:99" };
  assert.throws(
    () => assertProtocolLifecycleMatches(liveViewJs, oracle, "lifecycle.callbacks.core"),
    /protocol lifecycle drift: lifecycle\.callbacks\.core at protocolLifecycle\[1\]\.payload\.tree\.3/,
  );
});

test("differential protocol comparison normalizes insignificant inter-tag static whitespace in p pools while catching meaningful diffs", () => {
  const phoenixEvents = [
    {
      direction: "server-to-client",
      payload: [
        "JOIN_1",
        "REF_1",
        "lv:VIEW_1",
        "phx_reply",
        {
          status: "ok",
          response: {
            liveview_version: "1.2.18",
            rendered: {
              0: "connected",
              1: "expanded",
              p: {
                0: [
                  "<main id=\"oracle-root\">\n  <h1>Title</h1>\n  <p id=\"connection-state\">",
                  "</p>\n  <section id=\"details\">\n    <p>Details: ",
                  "</p>\n  </section>\n</main>",
                ],
              },
              r: 1,
              s: 0,
            },
          },
        },
      ],
    },
  ];
  const tsxEvents = [
    {
      direction: "server-to-client",
      payload: [
        "JOIN_1",
        "REF_1",
        "lv:VIEW_1",
        "phx_reply",
        {
          status: "ok",
          response: {
            liveview_version: "1.2.18",
            rendered: {
              0: "connected",
              1: "expanded",
              p: {
                0: [
                  "<main id=\"oracle-root\"><h1>Title</h1><p id=\"connection-state\">",
                  "</p><section id=\"details\"><p>Details: ",
                  "</p></section></main>",
                ],
              },
              r: 1,
              s: 0,
            },
          },
        },
      ],
    },
  ];

  assert.doesNotThrow(() => assertProtocolLifecycleMatches(tsxEvents, phoenixEvents, "rendering.statics.comprehensions"));

  // Meaningful text spacing ("Details: " vs "Details:") must still fail
  const missingSpace = structuredClone(tsxEvents);
  missingSpace[0].payload[4].response.rendered.p[0][1] = "</p><section id=\"details\"><p>Details:";
  assert.throws(
    () => assertProtocolLifecycleMatches(missingSpace, phoenixEvents, "rendering.statics.comprehensions"),
    /protocol lifecycle drift/,
  );

  // Attribute or tag changes must still fail
  const changedAttr = structuredClone(tsxEvents);
  changedAttr[0].payload[4].response.rendered.p[0][0] =
    "<main id=\"other-root\"><h1>Title</h1><p id=\"connection-state\">";
  assert.throws(
    () => assertProtocolLifecycleMatches(changedAttr, phoenixEvents, "rendering.statics.comprehensions"),
    /protocol lifecycle drift/,
  );
});

function cleanDiagnostics() {
  return {
    consoleMessages: [],
    consoleErrors: [],
    protocolWarnings: [],
    pageErrors: [],
    requestFailures: [],
    socketErrors: [],
    unexpectedSocketCloses: 0,
    webSocketEvents: [
      { type: "open" },
      { direction: "server-to-client", payload: ["JOIN_1", "REF_1", "lv:VIEW_1", "phx_reply", { status: "ok", response: {} }] },
      { type: "close" },
    ],
  };
}

test("assertRuntimeHygiene passes on clean diagnostics", () => {
  assert.doesNotThrow(() =>
    assertRuntimeHygiene(cleanDiagnostics(), "protocol.lifecycle.basic", { targetLabel: "LiveViewJS" }),
  );
});

test("assertRuntimeHygiene rejects console.error, pageerror, protocol warnings, request failures, premature closes, and protocol error frames", () => {
  const withConsoleError = cleanDiagnostics();
  withConsoleError.consoleErrors.push({ type: "error", text: "boom in console" });
  assert.throws(
    () => assertRuntimeHygiene(withConsoleError, "protocol.lifecycle.basic", { targetLabel: "LiveViewJS" }),
    /LiveViewJS \(protocol\.lifecycle\.basic\).*console\.error: boom in console/,
  );

  const withPageError = cleanDiagnostics();
  withPageError.pageErrors.push("ReferenceError: bad is not defined");
  assert.throws(
    () => assertRuntimeHygiene(withPageError, "protocol.lifecycle.basic"),
    /protocol\.lifecycle\.basic.*uncaught pageerror: ReferenceError: bad is not defined/,
  );

  const withVersionWarning = cleanDiagnostics();
  withVersionWarning.protocolWarnings.push({ type: "warn", text: "LiveView asset version mismatch: expected 1.2.18" });
  assert.throws(
    () => assertRuntimeHygiene(withVersionWarning, "protocol.lifecycle.basic"),
    /protocol warning: LiveView asset version mismatch/,
  );

  const withRequestFailure = cleanDiagnostics();
  withRequestFailure.requestFailures.push({ method: "GET", url: "http://localhost:4103/assets/app.js", errorText: "net::ERR_ABORTED" });
  assert.throws(
    () => assertRuntimeHygiene(withRequestFailure, "protocol.lifecycle.basic"),
    /request failed: GET http:\/\/localhost:4103\/assets\/app\.js/,
  );

  const withPrematureClose = cleanDiagnostics();
  withPrematureClose.unexpectedSocketCloses = 1;
  assert.throws(
    () => assertRuntimeHygiene(withPrematureClose, "protocol.lifecycle.basic"),
    /unexpected WebSocket close/,
  );

  const withErrorReply = cleanDiagnostics();
  withErrorReply.webSocketEvents.push({
    direction: "server-to-client",
    payload: ["JOIN_1", "REF_2", "lv:VIEW_1", "phx_reply", { status: "error", response: { reason: "unauthorized" } }],
  });
  assert.throws(
    () => assertRuntimeHygiene(withErrorReply, "protocol.lifecycle.basic"),
    /phx_reply with status "error"/,
  );
  assert.doesNotThrow(() =>
    assertRuntimeHygiene(withErrorReply, "protocol.lifecycle.basic", { allowProtocolErrors: true }),
  );

  const withPhxError = cleanDiagnostics();
  withPhxError.webSocketEvents.push({
    direction: "server-to-client",
    payload: ["JOIN_1", null, "lv:VIEW_1", "phx_error", {}],
  });
  assert.throws(
    () => assertRuntimeHygiene(withPhxError, "protocol.lifecycle.basic"),
    /server sent phx_error frame/,
  );
});

test("differential protocol comparison verifies live_patch, live_redirect, phx_leave, and ignores noop phx_close/empty e diffs", () => {
  const oracleEvents = [
    { direction: "client-to-server", payload: ["JOIN_1", "REF_2", "lv:VIEW_1", "live_patch", { url: "http://HOST:PORT/nav?tab=details" }] },
    { direction: "server-to-client", payload: ["JOIN_1", null, "lv:VIEW_1", "live_patch", { kind: "push", to: "/nav?tab=saved" }] },
    { direction: "server-to-client", payload: ["JOIN_1", null, "lv:VIEW_1", "diff", { e: [] }] },
    { direction: "server-to-client", payload: ["JOIN_1", "REF_3", "lv:VIEW_1", "phx_reply", { status: "ok", response: { live_redirect: { kind: "push", to: "/dest", flash: "FLASH_1" } } }] },
    { direction: "client-to-server", payload: ["JOIN_1", "REF_4", "lv:VIEW_1", "phx_leave", {}] },
    { direction: "server-to-client", payload: ["JOIN_1", "REF_1", "lv:VIEW_1", "phx_close", {}] },
    { direction: "server-to-client", payload: ["JOIN_1", "REF_4", "lv:VIEW_1", "phx_reply", { status: "ok", response: {} }] },
  ];
  const actualEvents = [
    { direction: "client-to-server", payload: ["JOIN_1", "REF_2", "lv:VIEW_1", "live_patch", { url: "http://HOST:PORT/nav?tab=details" }] },
    { direction: "server-to-client", payload: ["JOIN_1", null, "lv:VIEW_1", "live_patch", { kind: "push", to: "/nav?tab=saved" }] },
    { direction: "server-to-client", payload: ["JOIN_1", "REF_3", "lv:VIEW_1", "phx_reply", { status: "ok", response: { live_redirect: { kind: "push", to: "/dest", flash: "FLASH_1" } } }] },
    { direction: "client-to-server", payload: ["JOIN_1", "REF_4", "lv:VIEW_1", "phx_leave", {}] },
    { direction: "server-to-client", payload: ["JOIN_1", "REF_4", "lv:VIEW_1", "phx_reply", { status: "ok", response: {} }] },
  ];

  assert.doesNotThrow(() => assertProtocolLifecycleMatches(actualEvents, oracleEvents, "navigation.patch.redirect"));

  const wrongRedirect = structuredClone(actualEvents);
  wrongRedirect[2].payload[4].response.live_redirect.to = "/other";
  assert.throws(
    () => assertProtocolLifecycleMatches(wrongRedirect, oracleEvents, "navigation.patch.redirect"),
    /protocol lifecycle drift/,
  );
});

test("assertProtocolLifecycleMatches verifies phx_join values verbatim while normalizing /assets/js/app.js", () => {
  const phoenixJoin = [
    {
      direction: "client-to-server",
      payload: [
        "JOIN_1",
        "REF_1",
        "lv:VIEW_1",
        "phx_join",
        {
          url: "http://HOST:PORT/scenarios/assets.static.tracking",
          session: "SESSION_1",
          static: "STATIC_1",
          sticky: false,
          params: {
            _csrf_token: "CSRF_1",
            _mounts: 1,
            _mount_attempts: 0,
            _track_static: [
              "http://HOST:PORT/assets/js/app.js",
              "http://HOST:PORT/assets/oracle-track-v1.css",
            ],
          },
        },
      ],
    },
  ];
  const liveViewJsJoin = structuredClone(phoenixJoin);
  liveViewJsJoin[0].payload[4].params._track_static[0] = "http://HOST:PORT/assets/app.js";

  assert.doesNotThrow(() =>
    assertProtocolLifecycleMatches(liveViewJsJoin, phoenixJoin, "assets.static.tracking"),
  );

  // Wrong URL must fail
  const wrongUrl = structuredClone(liveViewJsJoin);
  wrongUrl[0].payload[4].url = "http://HOST:PORT/scenarios/other";
  assert.throws(
    () => assertProtocolLifecycleMatches(wrongUrl, phoenixJoin, "assets.static.tracking"),
    /protocol lifecycle drift: assets\.static\.tracking at protocolLifecycle\[0\]\.payload\.url/,
  );

  // Wrong _mounts must fail
  const wrongMounts = structuredClone(liveViewJsJoin);
  wrongMounts[0].payload[4].params._mounts = 2;
  assert.throws(
    () => assertProtocolLifecycleMatches(wrongMounts, phoenixJoin, "assets.static.tracking"),
    /protocol lifecycle drift: assets\.static\.tracking at protocolLifecycle\[0\]\.payload\.params\._mounts/,
  );

  // Wrong flash must fail
  const withWrongFlash = structuredClone(liveViewJsJoin);
  withWrongFlash[0].payload[4].flash = "FLASH_2";
  assert.throws(
    () => assertProtocolLifecycleMatches(withWrongFlash, phoenixJoin, "assets.static.tracking"),
    /protocol lifecycle drift/,
  );

  // Wrong tracked static CSS URL must fail
  const wrongCss = structuredClone(liveViewJsJoin);
  wrongCss[0].payload[4].params._track_static[1] = "http://HOST:PORT/assets/oracle-track-v2.css";
  assert.throws(
    () => assertProtocolLifecycleMatches(wrongCss, phoenixJoin, "assets.static.tracking"),
    /protocol lifecycle drift: assets\.static\.tracking at protocolLifecycle\[0\]\.payload\.params\._track_static\[1\]/,
  );
});

test("assertProtocolLifecycleMatches rejects event value and cid drift even when keys match", () => {
  const oracle = [
    {
      direction: "client-to-server",
      payload: [
        "JOIN_1",
        "REF_2",
        "lv:VIEW_1",
        "event",
        { event: "validate", type: "form", value: "_csrf_token=CSRF_1&profile%5Bname%5D=Alice" },
      ],
    },
    {
      direction: "client-to-server",
      payload: [
        "JOIN_1",
        "REF_3",
        "lv:VIEW_1",
        "event",
        { event: "hook-ping", type: "hook", value: { count: 1 } },
      ],
    },
    {
      direction: "client-to-server",
      payload: [
        "JOIN_1",
        "REF_4",
        "lv:VIEW_1",
        "event",
        { event: "bump", type: "click", cid: 1, value: { value: "" } },
      ],
    },
  ];

  const wrongFormVal = structuredClone(oracle);
  wrongFormVal[0].payload[4].value = "_csrf_token=CSRF_1&profile%5Bname%5D=Bob";
  assert.throws(
    () => assertProtocolLifecycleMatches(wrongFormVal, oracle, "forms.validation.recovery"),
    /protocol lifecycle drift: forms\.validation\.recovery at protocolLifecycle\[0\]\.payload\.value/,
  );

  const wrongHookVal = structuredClone(oracle);
  wrongHookVal[1].payload[4].value.count = 2;
  assert.throws(
    () => assertProtocolLifecycleMatches(wrongHookVal, oracle, "client.hooks.lifecycle"),
    /protocol lifecycle drift: client\.hooks\.lifecycle at protocolLifecycle\[1\]\.payload\.value\.count/,
  );

  const wrongCid = structuredClone(oracle);
  wrongCid[2].payload[4].cid = 2;
  assert.throws(
    () => assertProtocolLifecycleMatches(wrongCid, oracle, "components.stateful.lifecycle"),
    /protocol lifecycle drift: components\.stateful\.lifecycle at protocolLifecycle\[2\]\.payload\.cid/,
  );
});

test("assertProtocolLifecycleMatches rejects allow_upload, progress, heartbeat, and upload phx_reply drift", () => {
  const oracleUpload = [
    {
      direction: "client-to-server",
      payload: ["JOIN_1", "REF_1", "lv:VIEW_1", "phx_join", { url: "http://HOST:PORT/uploads", params: { _csrf_token: "CSRF_1" } }],
    },
    {
      direction: "server-to-client",
      payload: ["JOIN_1", "REF_1", "lv:VIEW_1", "phx_reply", { status: "ok", response: { liveview_version: "1.2.18", rendered: { 0: "ok", s: ["<p>", "</p>"] } } }],
    },
    {
      direction: "client-to-server",
      payload: [null, "REF_2", "phoenix", "heartbeat", {}],
    },
    {
      direction: "client-to-server",
      payload: [
        "JOIN_1",
        "REF_3",
        "lv:VIEW_1",
        "allow_upload",
        { ref: "VIEW_2", entries: [{ last_modified: 0, name: "a.txt", ref: "0", relative_path: "", size: 4, type: "text/plain" }] },
      ],
    },
    {
      direction: "server-to-client",
      payload: [
        "JOIN_1",
        "REF_3",
        "lv:VIEW_1",
        "phx_reply",
        { status: "ok", response: { config: { chunk_size: 64000 }, diff: {}, entries: { 0: "UPLOAD_TOKEN_1" }, errors: {}, ref: "VIEW_2" } },
      ],
    },
    {
      direction: "client-to-server",
      payload: ["JOIN_1", "REF_4", "lv:VIEW_1", "progress", { entry_ref: "0", event: null, progress: 100, ref: "VIEW_2" }],
    },
  ];

  assert.doesNotThrow(() =>
    assertProtocolLifecycleMatches(structuredClone(oracleUpload), oracleUpload, "uploads.lifecycle"),
  );

  // Heartbeat payload drift
  const badHb = structuredClone(oracleUpload);
  badHb[2].payload[4] = { unexpected: true };
  assert.throws(
    () => assertProtocolLifecycleMatches(badHb, oracleUpload, "uploads.lifecycle"),
    /protocol lifecycle drift: uploads\.lifecycle at protocolLifecycle\[2\]\.payload\.keys/,
  );

  // allow_upload relative_path drift
  const badAllow = structuredClone(oracleUpload);
  badAllow[3].payload[4].entries[0].relative_path = "sub/a.txt";
  assert.throws(
    () => assertProtocolLifecycleMatches(badAllow, oracleUpload, "uploads.lifecycle"),
    /protocol lifecycle drift: uploads\.lifecycle at protocolLifecycle\[3\]\.payload\.entries\[0\]\.relative_path/,
  );

  // phx_reply responseKeys drift (e.g. missing diff key)
  const badReplyKeys = structuredClone(oracleUpload);
  delete badReplyKeys[4].payload[4].response.diff;
  assert.throws(
    () => assertProtocolLifecycleMatches(badReplyKeys, oracleUpload, "uploads.lifecycle"),
    /protocol lifecycle drift: uploads\.lifecycle at protocolLifecycle\[4\]\.payload\.responseKeys/,
  );

  // phx_reply extraResponse drift
  const badExtra = structuredClone(oracleUpload);
  badExtra[4].payload[4].response.config.chunk_size = 32000;
  assert.throws(
    () => assertProtocolLifecycleMatches(badExtra, oracleUpload, "uploads.lifecycle"),
    /protocol lifecycle drift: uploads\.lifecycle at protocolLifecycle\[4\]\.payload\.extraResponse\.config\.chunk_size/,
  );

  // progress event field drift
  const badProgress = structuredClone(oracleUpload);
  badProgress[5].payload[4].event = "custom_progress";
  assert.throws(
    () => assertProtocolLifecycleMatches(badProgress, oracleUpload, "uploads.lifecycle"),
    /protocol lifecycle drift: uploads\.lifecycle at protocolLifecycle\[5\]\.payload\.event/,
  );
});
