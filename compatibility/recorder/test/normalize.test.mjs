import assert from "node:assert/strict";
import test from "node:test";
import { binaryRecord, normalizeTrace } from "../src/normalize.mjs";

test("normalization preserves structure and correlation while replacing nondeterminism", () => {
  const normalized = normalizeTrace({
    schemaVersion: 1,
    scenarioId: "protocol.lifecycle.basic",
    capabilityId: "protocol.client-interoperability",
    metadata: { seed: 182 },
    http: {
      request: { url: "http://127.0.0.1:4102/example", headers: { "user-agent": "platform-specific" } },
      response: { headers: { date: "Tue, 25 Aug 2026 00:00:00 GMT", "set-cookie": "sid=secret; Path=/; HttpOnly" } },
      cookies: [{ name: "sid", cookieValue: "secret" }],
    },
    webSocket: {
      url: "ws://127.0.0.1:4102/live/websocket?_csrf_token=csrf&_track_static=http%3A%2F%2Flocalhost%3A4102%2Fapp.js",
      events: [
        { direction: "client-to-server", encoding: "text", payload: ["7", "9", "lv:phx-random", "phx_join", { session: "signed", _csrf_token: "csrf" }] },
        { direction: "server-to-client", encoding: "text", payload: ["7", "9", "lv:phx-random", "phx_reply", { status: "ok" }] },
      ],
    },
    domCheckpoints: [{ name: "connected", dom: '<meta name="csrf-token" content="csrf"><div id="phx-random" data-phx-session="signed"></div>' }],
  });

  assert.equal(normalized.http.request.url, "http://HOST:PORT/example");
  assert.equal(normalized.http.request.headers["user-agent"], "BROWSER_USER_AGENT_1");
  assert.equal(normalized.http.response.headers.date, "TIMESTAMP_1");
  assert.equal(normalized.webSocket.events[0].payload[0], "JOIN_1");
  assert.equal(normalized.webSocket.events[1].payload[0], "JOIN_1");
  assert.equal(normalized.webSocket.events[0].payload[1], "REF_1");
  assert.equal(normalized.webSocket.events[1].payload[1], "REF_1");
  assert.equal(normalized.webSocket.events[0].payload[2], "lv:VIEW_1");
  assert.equal(normalized.webSocket.events[1].payload[2], "lv:VIEW_1");
  assert.match(normalized.domCheckpoints[0].dom, /CSRF_1/);
  assert.match(normalized.domCheckpoints[0].dom, /SESSION_1/);
  assert.match(normalized.domCheckpoints[0].dom, /VIEW_1/);
  assert.equal(
    normalized.webSocket.url,
    "ws://HOST:PORT/live/websocket?_csrf_token=CSRF_1&_track_static=http%3A%2F%2FHOST%3APORT%2Fapp.js",
  );
});

test("binary frames preserve their encoding, byte length, and content hash", () => {
  assert.deepEqual(binaryRecord(Buffer.from([0, 1, 2])), {
    encoding: "binary",
    length: 3,
    sha256: "ae4b3280e56e2faf83f414a6e3dabe9d5fbe18976544c05fed121accb85b53fc",
  });
});

test("URL-encoded _csrf_token inside event.value normalizes deterministically to match phx_join and meta csrf-token", () => {
  const rawToken = "tok+abc/123=";
  const encodedToken = encodeURIComponent(rawToken);
  const normalized = normalizeTrace({
    schemaVersion: 1,
    scenarioId: "forms.validation.recovery",
    capabilityId: "forms.validation-and-recovery",
    metadata: { seed: 182 },
    http: { request: { url: "http://127.0.0.1:4103/forms" }, response: { status: 200 }, cookies: [] },
    webSocket: {
      url: `ws://127.0.0.1:4103/live/websocket?_csrf_token=${encodedToken}`,
      events: [
        {
          direction: "client-to-server",
          encoding: "text",
          payload: ["4", "4", "lv:phx-abc", "phx_join", { params: { _csrf_token: rawToken }, session: "s1" }],
        },
        {
          direction: "client-to-server",
          encoding: "text",
          payload: [
            "4",
            "5",
            "lv:phx-abc",
            "event",
            {
              event: "validate",
              type: "form",
              value: `_csrf_token=${encodedToken}&contact%5Bname%5D=Alice`,
            },
          ],
        },
        {
          direction: "client-to-server",
          encoding: "text",
          payload: [
            "4",
            "6",
            "lv:phx-abc",
            "event",
            {
              event: "save",
              type: "form",
              value: `contact%5Bname%5D=Alice&_csrf_token=${encodedToken}`,
            },
          ],
        },
      ],
    },
    domCheckpoints: [{ name: "connected", dom: `<meta name="csrf-token" content="${rawToken}">` }],
  });

  assert.equal(normalized.webSocket.events[0].payload[4].params._csrf_token, "CSRF_1");
  assert.equal(normalized.webSocket.events[1].payload[4].value, "_csrf_token=CSRF_1&contact%5Bname%5D=Alice");
  assert.equal(normalized.webSocket.events[2].payload[4].value, "contact%5Bname%5D=Alice&_csrf_token=CSRF_1");
  assert.match(normalized.domCheckpoints[0].dom, /content="CSRF_1"/);
});

test("normalizes phx-drop-target attributes consistently in HTML and wire diff strings", () => {
  const normalized = normalizeTrace({
    schemaVersion: 1,
    scenarioId: "uploads.component.scoped",
    capabilityId: "uploads.lifecycle",
    metadata: { seed: 182 },
    http: {
      request: { url: "http://127.0.0.1:4102/uploads" },
      response: {
        status: 200,
        html: '<div id="phx-root1" data-phx-upload-ref="phx-up1" phx-drop-target="phx-up1"></div>',
      },
      cookies: [],
    },
    webSocket: {
      url: "ws://127.0.0.1:4102/live/websocket?_csrf_token=csrf1",
      events: [
        {
          direction: "server-to-client",
          encoding: "text",
          payload: [
            "1",
            "1",
            "lv:phx-root1",
            "phx_reply",
            {
              status: "ok",
              response: {
                rendered: {
                  s: ['<div phx-drop-target="phx-up1"><input data-phx-upload-ref="phx-up1"/></div>'],
                },
              },
            },
          ],
        },
      ],
    },
    domCheckpoints: [
      {
        name: "after-connected-mount",
        dom: '<div id="phx-root1" phx-drop-target="phx-up1"></div>',
      },
    ],
  });

  assert.match(normalized.http.response.html, /id="VIEW_1" data-phx-upload-ref="VIEW_2" phx-drop-target="VIEW_2"/);
  assert.equal(
    normalized.webSocket.events[0].payload[4].response.rendered.s[0],
    '<div phx-drop-target="VIEW_2"><input data-phx-upload-ref="VIEW_2"/></div>',
  );
  assert.equal(
    normalized.domCheckpoints[0].dom,
    '<div id="VIEW_1" phx-drop-target="VIEW_2"></div>',
  );
});

test("canonicalizeLeaveTeardown strips phx_close and empty ok phx_reply frames matching phx_leave", () => {
  const normalized = normalizeTrace({
    schemaVersion: 1,
    scenarioId: "navigation.history.popstate",
    capabilityId: "navigation.patch-and-redirect",
    metadata: { seed: 182 },
    http: { request: { url: "http://127.0.0.1:4102/nav" }, response: { status: 200 }, cookies: [] },
    webSocket: {
      url: "ws://127.0.0.1:4102/live/websocket?_csrf_token=csrf1",
      events: [
        { direction: "client-to-server", encoding: "text", payload: ["1", "1", "lv:phx-v1", "phx_join", {}] },
        {
          direction: "server-to-client",
          encoding: "text",
          payload: ["1", "1", "lv:phx-v1", "phx_reply", { status: "ok", response: { rendered: {} } }],
        },
        { direction: "client-to-server", encoding: "text", payload: ["1", "2", "lv:phx-v1", "phx_leave", {}] },
        { direction: "client-to-server", encoding: "text", payload: ["2", "3", "lv:phx-v1", "phx_join", {}] },
        { direction: "server-to-client", encoding: "text", payload: ["1", "1", "lv:phx-v1", "phx_close", {}] },
        { direction: "server-to-client", encoding: "text", payload: ["1", "2", "lv:phx-v1", "phx_reply", { status: "ok", response: {} }] },
        {
          direction: "server-to-client",
          encoding: "text",
          payload: ["2", "3", "lv:phx-v1", "phx_reply", { status: "ok", response: { rendered: {} } }],
        },
      ],
    },
    domCheckpoints: [],
  });

  const events = normalized.webSocket.events.map((e) => [e.direction, e.payload[1], e.payload[3]]);
  assert.deepEqual(events, [
    ["client-to-server", "REF_1", "phx_join"],
    ["server-to-client", "REF_1", "phx_reply"],
    ["client-to-server", "REF_2", "phx_leave"],
    ["client-to-server", "REF_3", "phx_join"],
    ["server-to-client", "REF_3", "phx_reply"],
  ]);
});

test("canonicalizes JSON object key order in phx-*/data-* JS command attributes, wire diffs, and control.click", () => {
  const orderA = normalizeTrace({
    schemaVersion: 1,
    scenarioId: "client.js.navigation",
    capabilityId: "client.js-commands",
    metadata: { seed: 182 },
    http: {
      request: { url: "http://127.0.0.1:4102/js" },
      response: {
        status: 200,
        html: '<div data-run-cmd="[[&quot;set_attr&quot;,{&quot;to&quot;:&quot;#a&quot;,&quot;attr&quot;:[&quot;data-x&quot;,&quot;1&quot;]}]]"></div><button phx-click="[[&quot;dispatch&quot;,{&quot;to&quot;:&quot;#d&quot;,&quot;event&quot;:&quot;ev&quot;,&quot;detail&quot;:{&quot;b&quot;:2,&quot;a&quot;:1},&quot;blocking&quot;:true}]]">Go</button>',
      },
      cookies: [],
    },
    webSocket: {
      url: "ws://127.0.0.1:4102/live/websocket?_csrf_token=csrf1",
      events: [
        {
          direction: "server-to-client",
          encoding: "text",
          payload: [
            "1",
            "1",
            "lv:phx-v1",
            "phx_reply",
            {
              status: "ok",
              response: {
                rendered: {
                  0: ' phx-click="[[&quot;dispatch&quot;,{&quot;to&quot;:&quot;#d&quot;,&quot;event&quot;:&quot;ev&quot;,&quot;detail&quot;:{&quot;b&quot;:2,&quot;a&quot;:1},&quot;blocking&quot;:true}]]"',
                },
              },
            },
          ],
        },
      ],
    },
    domCheckpoints: [
      {
        name: "before-connection",
        dom: '<button phx-click="[[&quot;dispatch&quot;,{&quot;to&quot;:&quot;#d&quot;,&quot;event&quot;:&quot;ev&quot;,&quot;detail&quot;:{&quot;b&quot;:2,&quot;a&quot;:1},&quot;blocking&quot;:true}]]">Go</button>',
        outcome: {
          controls: [
            {
              id: "go",
              click: '[["dispatch",{"to":"#d","event":"ev","detail":{"b":2,"a":1},"blocking":true}]]',
            },
          ],
        },
      },
    ],
  });

  const orderB = normalizeTrace({
    schemaVersion: 1,
    scenarioId: "client.js.navigation",
    capabilityId: "client.js-commands",
    metadata: { seed: 182 },
    http: {
      request: { url: "http://127.0.0.1:4102/js" },
      response: {
        status: 200,
        html: '<div data-run-cmd="[[&quot;set_attr&quot;,{&quot;attr&quot;:[&quot;data-x&quot;,&quot;1&quot;],&quot;to&quot;:&quot;#a&quot;}]]"></div><button phx-click="[[&quot;dispatch&quot;,{&quot;blocking&quot;:true,&quot;detail&quot;:{&quot;a&quot;:1,&quot;b&quot;:2},&quot;event&quot;:&quot;ev&quot;,&quot;to&quot;:&quot;#d&quot;}]]">Go</button>',
      },
      cookies: [],
    },
    webSocket: {
      url: "ws://127.0.0.1:4102/live/websocket?_csrf_token=csrf1",
      events: [
        {
          direction: "server-to-client",
          encoding: "text",
          payload: [
            "1",
            "1",
            "lv:phx-v1",
            "phx_reply",
            {
              status: "ok",
              response: {
                rendered: {
                  0: ' phx-click="[[&quot;dispatch&quot;,{&quot;blocking&quot;:true,&quot;detail&quot;:{&quot;a&quot;:1,&quot;b&quot;:2},&quot;event&quot;:&quot;ev&quot;,&quot;to&quot;:&quot;#d&quot;}]]"',
                },
              },
            },
          ],
        },
      ],
    },
    domCheckpoints: [
      {
        name: "before-connection",
        dom: '<button phx-click="[[&quot;dispatch&quot;,{&quot;blocking&quot;:true,&quot;detail&quot;:{&quot;a&quot;:1,&quot;b&quot;:2},&quot;event&quot;:&quot;ev&quot;,&quot;to&quot;:&quot;#d&quot;}]]">Go</button>',
        outcome: {
          controls: [
            {
              id: "go",
              click: '[["dispatch",{"blocking":true,"detail":{"a":1,"b":2},"event":"ev","to":"#d"}]]',
            },
          ],
        },
      },
    ],
  });

  assert.deepEqual(orderA, orderB);
  assert.equal(
    orderA.domCheckpoints[0].outcome.controls[0].click,
    '[["dispatch",{"blocking":true,"detail":{"a":1,"b":2},"event":"ev","to":"#d"}]]',
  );
});

test("canonicalizes contiguous unsolicited server-to-client diff runs sharing topic and joinRef", () => {
  const componentCleanupDiff = {
    direction: "server-to-client",
    encoding: "text",
    payload: ["1", null, "lv:phx-root1", "diff", { c: { 1: { 0: "", 1: "", 2: "" } } }],
  };
  const parentReceivedDiff = {
    direction: "server-to-client",
    encoding: "text",
    payload: ["1", null, "lv:phx-root1", "diff", { 1: "received:avatar.txt:28" }],
  };
  const otherTopicDiff = {
    direction: "server-to-client",
    encoding: "text",
    payload: ["1", null, "lv:phx-child2", "diff", { 0: "aaa-child" }],
  };
  const otherJoinDiff = {
    direction: "server-to-client",
    encoding: "text",
    payload: ["2", null, "lv:phx-root1", "diff", { 0: "aaa-rejoin" }],
  };
  const replyFrame = {
    direction: "server-to-client",
    encoding: "text",
    payload: ["1", "13", "lv:phx-root1", "phx_reply", { status: "ok", response: { diff: { 0: "saved" } } }],
  };

  const makeTrace = (events) =>
    normalizeTrace({
      schemaVersion: 1,
      scenarioId: "uploads.component.scoped",
      capabilityId: "uploads.lifecycle",
      metadata: { seed: 182 },
      http: { request: { url: "http://127.0.0.1:4102/uploads" }, response: { status: 200 }, cookies: [] },
      webSocket: {
        url: "ws://127.0.0.1:4102/live/websocket?_csrf_token=csrf1",
        events,
      },
      domCheckpoints: [],
    });

  // Swapped order of events[28] <-> events[29] in uploads.component.scoped normalizes identically
  const cleanupFirst = makeTrace([replyFrame, componentCleanupDiff, parentReceivedDiff]);
  const parentFirst = makeTrace([replyFrame, parentReceivedDiff, componentCleanupDiff]);
  assert.deepEqual(cleanupFirst, parentFirst);
  assert.deepEqual(cleanupFirst.webSocket.events[1].payload[4], { 1: "received:avatar.txt:28" });
  assert.deepEqual(cleanupFirst.webSocket.events[2].payload[4], { c: { 1: { 0: "", 1: "", 2: "" } } });

  // Diffs separated by another frame, different topic, or different joinRef keep their relative order
  const separated = makeTrace([
    componentCleanupDiff,
    replyFrame,
    parentReceivedDiff,
    otherTopicDiff,
    otherJoinDiff,
  ]);
  assert.deepEqual(separated.webSocket.events[0].payload[4], { c: { 1: { 0: "", 1: "", 2: "" } } });
  assert.equal(separated.webSocket.events[1].payload[3], "phx_reply");
  assert.deepEqual(separated.webSocket.events[2].payload[4], { 1: "received:avatar.txt:28" });
  assert.deepEqual(separated.webSocket.events[3].payload[4], { 0: "aaa-child" });
  assert.deepEqual(separated.webSocket.events[4].payload[4], { 0: "aaa-rejoin" });

  // A changed diff is never hidden
  const alteredParentDiff = {
    ...parentReceivedDiff,
    payload: ["1", null, "lv:phx-root1", "diff", { 1: "received:avatar.txt:99" }],
  };
  assert.notDeepEqual(
    cleanupFirst,
    makeTrace([replyFrame, componentCleanupDiff, alteredParentDiff]),
  );
});
