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
