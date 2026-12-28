import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { createReadStream, existsSync, statSync } from "node:fs";
import http from "node:http";
import { dirname, extname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { assertRuntimeHygiene } from "../../../compatibility/recorder/src/compare.mjs";
import { binaryRecord, normalizeTrace } from "../../../compatibility/recorder/src/normalize.mjs";
import { buildWasmGallery } from "../build-wasm.mjs";
import { installPlaywrightApiMocks } from "./test-fixtures.mjs";

const scriptsDir = dirname(fileURLToPath(import.meta.url));
const appRoot = resolve(scriptsDir, "..");
const repoRoot = resolve(appRoot, "../..");
const BASE_PATH = "/examples";

// Minimal valid 1x1 red PNG (68 bytes)
const TINY_PNG_BUFFER = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64"
);

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".wasm": "application/wasm",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".ttf": "font/ttf",
  ".woff2": "font/woff2",
};

async function loadPlaywright() {
  const candidates = [
    resolve(repoRoot, "compatibility/recorder/node_modules/playwright/index.mjs"),
    resolve(repoRoot, "compatibility/recorder/node_modules/playwright/index.js"),
    resolve(repoRoot, "node_modules/playwright/index.mjs"),
    resolve(repoRoot, "node_modules/playwright/index.js"),
  ];
  for (const candidate of candidates) {
    if (existsSync(candidate)) {
      return import(pathToFileURL(candidate).href);
    }
  }
  return import("playwright");
}

/**
 * Pure static-file HTTP server serving pre-built `dist-wasm` mounted at `basePath`
 * (ZERO LiveView server code runs in Node).
 */
async function startStaticWasmServer(distWasmDir, basePath) {
  const server = http.createServer((req, res) => {
    const url = new URL(req.url ?? "/", "http://127.0.0.1");
    if (url.pathname === "/favicon.ico") {
      res.writeHead(204);
      res.end();
      return;
    }

    if (url.pathname !== basePath && !url.pathname.startsWith(`${basePath}/`)) {
      res.writeHead(404, { "content-type": "text/plain; charset=utf-8" });
      res.end("Not Found");
      return;
    }

    const relPath = decodeURIComponent(url.pathname.slice(basePath.length)).replace(/^\/+/, "");
    let target = resolve(distWasmDir, relPath);
    if (!target.startsWith(distWasmDir)) {
      res.writeHead(403, { "content-type": "text/plain; charset=utf-8" });
      res.end("Forbidden");
      return;
    }

    if (existsSync(target) && statSync(target).isDirectory()) {
      target = join(target, "index.html");
    } else if (!existsSync(target) && existsSync(join(target, "index.html"))) {
      target = join(target, "index.html");
    }

    if (!existsSync(target) || !statSync(target).isFile()) {
      res.writeHead(404, { "content-type": "text/plain; charset=utf-8" });
      res.end("Not Found");
      return;
    }

    const contentType = MIME_TYPES[extname(target)] ?? "application/octet-stream";
    res.writeHead(200, { "content-type": contentType, "cache-control": "public, max-age=0" });
    createReadStream(target).pipe(res);
  });

  await new Promise((resolveReady) => {
    server.listen(0, "127.0.0.1", () => resolveReady());
  });
  const address = server.address();
  assert.ok(address && typeof address === "object");
  return {
    url: `http://127.0.0.1:${address.port}`,
    close: () =>
      new Promise((resolveClose, rejectClose) => {
        server.close((err) => (err ? rejectClose(err) : resolveClose()));
      }),
  };
}

function decodeRecordedEvents(recorded) {
  return recorded.map((evt) => {
    if (evt.type === "open" || evt.type === "close") {
      return evt;
    }
    if (evt.encoding === "binary") {
      const buf = Buffer.from(evt.base64, "base64");
      return { direction: evt.direction, ...binaryRecord(buf) };
    }
    try {
      return { direction: evt.direction, encoding: "text", payload: JSON.parse(evt.payload) };
    } catch {
      return { direction: evt.direction, encoding: "text", payload: evt.payload };
    }
  });
}

function findFrameIndex(events, predicate, fromIndex = 0) {
  for (let i = fromIndex; i < events.length; i += 1) {
    if (predicate(events[i], i)) return i;
  }
  return -1;
}

function expectFrameInOrder(events, description, predicate, fromIndex = 0) {
  const idx = findFrameIndex(events, predicate, fromIndex);
  assert.notEqual(
    idx,
    -1,
    `Missing expected normalized WASM frame (${description}) starting at index ${fromIndex}.\nCaptured events:\n${JSON.stringify(
      events,
      null,
      2
    )}`
  );
  return { index: idx, frame: events[idx] };
}

function isTextEvent(frame, direction, eventName) {
  return (
    frame.direction === direction &&
    frame.encoding === "text" &&
    Array.isArray(frame.payload) &&
    frame.payload[3] === eventName
  );
}

function jsonContains(value, needle) {
  if (value === undefined) return false;
  return JSON.stringify(value).includes(needle);
}

const buildResult = await buildWasmGallery({
  basePath: BASE_PATH,
  outDir: resolve(appRoot, "dist-wasm"),
});

const staticServer = await startStaticWasmServer(buildResult.outDir, BASE_PATH);
const playwrightMod = await loadPlaywright();
const chromium = playwrightMod.chromium ?? playwrightMod.default?.chromium;
assert.ok(chromium, "Playwright chromium launcher must be available");

const browser = await chromium.launch({ headless: true });

const allConsoleErrors = [];
const allProtocolWarnings = [];
const allPageErrors = [];
const allFailedRequests = [];
const allRawEvents = [];

let routeConsoleErrors = [];
let routeProtocolWarnings = [];
let routePageErrors = [];
let routeFailedRequests = [];
let currentRoutePath = `${BASE_PATH}/`;

try {
  const context = await browser.newContext();
  const mockApiState = { failShop: false, failHn: false };
  await installPlaywrightApiMocks(context, mockApiState);
  const page = await context.newPage();

  const attachErrorListeners = (targetPage) => {
    targetPage.on("console", (msg) => {
      const text = msg.text();
      if (msg.type() === "error") {
        allConsoleErrors.push(text);
        routeConsoleErrors.push(text);
      } else if (
        msg.type() === "warning" &&
        /version mismatch|phx_error|unable to join|protocol/i.test(text)
      ) {
        allProtocolWarnings.push(text);
        routeProtocolWarnings.push(text);
      }
    });
    targetPage.on("pageerror", (err) => {
      const text = String(err);
      allPageErrors.push(text);
      routePageErrors.push(text);
    });
    targetPage.on("requestfailed", (req) => {
      const detail = `${req.method()} ${req.url()} (${req.failure()?.errorText ?? "failed"})`;
      allFailedRequests.push(detail);
      routeFailedRequests.push(detail);
    });
  };
  attachErrorListeners(page);

  async function gotoConnected(path) {
    currentRoutePath = path;
    routeConsoleErrors = [];
    routeProtocolWarnings = [];
    routePageErrors = [];
    routeFailedRequests = [];
    await page.goto(`${staticServer.url}${path}`, { waitUntil: "domcontentloaded" });
    await page
      .locator("[data-phx-main].phx-connected")
      .waitFor({ state: "attached", timeout: 10_000 });
  }

  async function getRecordedFrameCount() {
    return page.evaluate(() => (window.__liveviewjsWasmFrames ?? []).length);
  }

  async function normalizeRouteEvents(routeId) {
    const { rawFrames, wsUrl } = await page.evaluate(() => ({
      rawFrames: window.__liveviewjsWasmFrames ?? [],
      wsUrl: window.__liveviewjsWasmWsUrl ?? "",
    }));
    assert.ok(wsUrl, `Expected WASM transport URL to be captured on ${routeId}`);
    const decoded = decodeRecordedEvents(rawFrames);
    allRawEvents.push(...decoded);
    const normalized = normalizeTrace({
      schemaVersion: 1,
      scenarioId: routeId,
      capabilityId: routeId,
      metadata: {},
      http: {
        request: { url: `${staticServer.url}${currentRoutePath}` },
        response: { status: 200 },
        cookies: [],
      },
      webSocket: {
        url: wsUrl,
        events: decoded,
      },
      domCheckpoints: [],
    });
    assertRuntimeHygiene(
      {
        consoleErrors: routeConsoleErrors,
        protocolWarnings: routeProtocolWarnings,
        pageErrors: routePageErrors,
        requestFailures: routeFailedRequests,
        socketErrors: [],
        unexpectedSocketCloses: 0,
        webSocketEvents: normalized.webSocket.events,
      },
      routeId,
      { targetLabel: "WasmExamplesGallery" }
    );
    return normalized.webSocket.events;
  }

  function assertInitialJoinAndReply(events, routeId) {
    const join = expectFrameInOrder(
      events,
      `${routeId} phx_join`,
      (f) =>
        isTextEvent(f, "client-to-server", "phx_join") &&
        f.payload[2] === "lv:VIEW_1" &&
        f.payload[4]?.params?._mounts === 0
    );
    const reply = expectFrameInOrder(
      events,
      `${routeId} initial phx_reply`,
      (f) =>
        isTextEvent(f, "server-to-client", "phx_reply") &&
        f.payload[0] === join.frame.payload[0] &&
        f.payload[1] === join.frame.payload[1] &&
        f.payload[4]?.status === "ok" &&
        f.payload[4]?.response?.liveview_version === "1.2.18" &&
        f.payload[4]?.response?.rendered !== undefined,
      join.index + 1
    );
    return { join, reply };
  }

  // 0. Gallery Index (/examples/)
  await gotoConnected(`${BASE_PATH}/`);
  assert.equal(
    await page.locator(".gallery-showcase-card").count(),
    7,
    "WASM gallery index should render all 7 flagship showcase cards"
  );
  assert.equal(
    await page.locator(".gallery-card").count(),
    20,
    "WASM gallery index should render all 20 pattern library cards"
  );
  {
    const events = await normalizeRouteEvents("wasm.gallery.index");
    const { reply } = assertInitialJoinAndReply(events, "wasm.gallery.index");
    assert.ok(reply.frame.payload[4].response.rendered.s !== undefined);
    assert.ok(reply.frame.payload[4].response.rendered.p !== undefined);
  }

  // 1. /examples/counter/?embed=1 (embed chromeless mode + Live Demo | TSX Source tab state preservation)
  await gotoConnected(`${BASE_PATH}/counter/?embed=1`);
  const embedCheck = await page.evaluate(() => {
    const header = document.querySelector(".gallery-header");
    const standalone = document.querySelector("#gallery-standalone-link");
    return {
      hasIsEmbed: document.documentElement.classList.contains("is-embed"),
      headerDisplay: header ? getComputedStyle(header).display : "missing",
      standaloneDisplay: standalone ? getComputedStyle(standalone).display : "missing",
      standaloneHref: standalone ? standalone.getAttribute("href") : null,
    };
  });
  assert.equal(embedCheck.hasIsEmbed, true, "?embed=1 must set html.is-embed");
  assert.equal(embedCheck.headerDisplay, "none", "?embed=1 must hide .gallery-header");
  assert.notEqual(embedCheck.standaloneDisplay, "none", "?embed=1 must show Open standalone link");
  assert.equal(embedCheck.standaloneHref, `${BASE_PATH}/counter`, "Standalone link omits embed=1");

  await page.getByRole("button", { name: "+1" }).click();
  await page.locator("#count", { hasText: "1" }).waitFor({ timeout: 5_000 });
  await page.getByRole("button", { name: "+5" }).click();
  await page.locator("#count", { hasText: "6" }).waitFor({ timeout: 5_000 });

  // Toggle to TSX Source and back to Live Demo -> count MUST stay 6 without disconnect
  const framesBeforeTabToggle = await getRecordedFrameCount();
  await page.locator("#tab-tsx-source").click();
  await page.locator("#tsx-source-panel").waitFor({ state: "visible", timeout: 5_000 });
  await page
    .locator("#tsx-source-panel pre.shiki .line")
    .first()
    .waitFor({ state: "visible", timeout: 5_000 });
  await page.locator("#copy-tsx-btn").waitFor({ state: "visible", timeout: 5_000 });
  const sourceText = await page.locator("#tsx-source-panel code").textContent();
  assert.ok(
    sourceText && sourceText.includes("createLiveView"),
    "TSX Source tab must display createLiveView source"
  );
  await page.locator("#tab-live-demo").click();
  await page.locator("#count", { hasText: "6" }).waitFor({ state: "visible", timeout: 5_000 });
  assert.equal(
    await getRecordedFrameCount(),
    framesBeforeTabToggle,
    "Toggling TSX Source tab must not reconnect or emit WebSocket frames"
  );
  {
    const events = await normalizeRouteEvents("wasm.gallery.counter");
    const { reply } = assertInitialJoinAndReply(events, "wasm.gallery.counter");
    const step1 = expectFrameInOrder(
      events,
      "counter +1 event",
      (f) =>
        isTextEvent(f, "client-to-server", "event") &&
        f.payload[4]?.event === "step" &&
        f.payload[4]?.value?.delta === "1",
      reply.index + 1
    );
    expectFrameInOrder(
      events,
      "counter +1 phx_reply diff",
      (f) =>
        isTextEvent(f, "server-to-client", "phx_reply") &&
        f.payload[1] === step1.frame.payload[1] &&
        f.payload[4]?.response?.diff !== undefined,
      step1.index + 1
    );
    const step5 = expectFrameInOrder(
      events,
      "counter +5 event",
      (f) =>
        isTextEvent(f, "client-to-server", "event") &&
        f.payload[4]?.event === "step" &&
        f.payload[4]?.value?.delta === "5",
      step1.index + 1
    );
    expectFrameInOrder(
      events,
      "counter +5 phx_reply diff 6",
      (f) =>
        isTextEvent(f, "server-to-client", "phx_reply") &&
        f.payload[1] === step5.frame.payload[1] &&
        jsonContains(f.payload[4]?.response?.diff, '"6"'),
      step5.index + 1
    );
  }

  // 2. /examples/checklist/
  await gotoConnected(`${BASE_PATH}/checklist/`);
  await page.locator("#item-2").click();
  await page
    .locator("#tsx-checklist li.done", { hasText: "Enable jsxImportSource: liveviewjs" })
    .waitFor({ timeout: 5_000 });
  await page.getByRole("button", { name: "Toggle summary" }).click();
  await page.locator("#summary", { hasText: "Completed 2 of 2" }).waitFor({ timeout: 5_000 });
  {
    const events = await normalizeRouteEvents("wasm.gallery.checklist");
    assertInitialJoinAndReply(events, "wasm.gallery.checklist");
  }

  // 3. /examples/components/
  await gotoConnected(`${BASE_PATH}/components/`);
  await page.locator("#card-alpha button", { hasText: "Bump" }).click();
  await page.locator("#clicks-alpha", { hasText: "1" }).waitFor({ timeout: 5_000 });
  await page.locator("#card-alpha button", { hasText: "Notify Parent" }).click();
  await page.locator("#note-beta", { hasText: "synced:alpha:1" }).waitFor({ timeout: 5_000 });
  {
    const events = await normalizeRouteEvents("wasm.gallery.components");
    const { reply } = assertInitialJoinAndReply(events, "wasm.gallery.components");
    assert.ok(
      reply.frame.payload[4].response.rendered.c,
      "Components rendered tree must contain c map"
    );
  }

  // 4. /examples/forms/
  await gotoConnected(`${BASE_PATH}/forms/`);
  await page.locator('input[name="contact[name]"]').fill("A");
  await page.locator('input[name="contact[email]"]').fill("invalid-email");
  await page.getByRole("button", { name: "Save Contact" }).click();
  await page
    .locator("#contact-form", { hasText: "must be at least 2 characters" })
    .waitFor({ timeout: 5_000 });
  await page
    .locator("#contact-form", { hasText: "must be a valid email" })
    .waitFor({ timeout: 5_000 });
  await page.locator('input[name="contact[name]"]').fill("Grace Hopper");
  await page.locator('input[name="contact[email]"]').fill("grace@example.com");
  await page.getByRole("button", { name: "Save Contact" }).click();
  await page
    .locator("#saved-contact", { hasText: "Saved: Grace Hopper (grace@example.com)" })
    .waitFor({ timeout: 5_000 });
  {
    const events = await normalizeRouteEvents("wasm.gallery.forms");
    const { reply } = assertInitialJoinAndReply(events, "wasm.gallery.forms");
    const invalidSave = expectFrameInOrder(
      events,
      "forms invalid save event",
      (f) =>
        isTextEvent(f, "client-to-server", "event") &&
        f.payload[4]?.type === "form" &&
        f.payload[4]?.event === "save" &&
        typeof f.payload[4]?.value === "string" &&
        f.payload[4].value.includes("contact%5Bemail%5D=invalid-email"),
      reply.index + 1
    );
    expectFrameInOrder(
      events,
      "forms valid save event",
      (f) =>
        isTextEvent(f, "client-to-server", "event") &&
        f.payload[4]?.type === "form" &&
        f.payload[4]?.event === "save" &&
        typeof f.payload[4]?.value === "string" &&
        f.payload[4].value.includes("contact%5Bname%5D=Grace+Hopper"),
      invalidSave.index + 1
    );
  }

  // 5. /examples/navigation/
  await gotoConnected(`${BASE_PATH}/navigation/`);
  await page.locator("#save-btn").click();
  await page.locator("h1", { hasText: "Workspace (saved)" }).waitFor({ timeout: 5_000 });
  await page.locator(".flash-banner", { hasText: "Changes saved" }).waitFor({ timeout: 5_000 });
  await page.locator(".flash-banner button", { hasText: "Dismiss" }).click();
  await page.locator(".flash-banner").waitFor({ state: "detached", timeout: 5_000 });
  await page.locator("#nav-btn").click();
  await page
    .locator("#workspace-summary h1", { hasText: "Workspace Summary" })
    .waitFor({ timeout: 5_000 });
  await page
    .locator("#summary-flash", { hasText: "Navigated to summary" })
    .waitFor({ timeout: 5_000 });
  {
    const events = await normalizeRouteEvents("wasm.gallery.navigation");
    const { reply } = assertInitialJoinAndReply(events, "wasm.gallery.navigation");
    expectFrameInOrder(
      events,
      "navigation server live_patch with basePath",
      (f) =>
        isTextEvent(f, "server-to-client", "live_patch") &&
        f.payload[4]?.to === `${BASE_PATH}/workspace?tab=saved`,
      reply.index + 1
    );
    expectFrameInOrder(
      events,
      "navigation live_redirect with basePath and FLASH_1",
      (f) =>
        isTextEvent(f, "server-to-client", "phx_reply") &&
        f.payload[4]?.response?.live_redirect?.to === `${BASE_PATH}/workspace/summary` &&
        f.payload[4]?.response?.live_redirect?.flash === "FLASH_1",
      reply.index + 1
    );
  }

  // 6. /examples/streams/
  await gotoConnected(`${BASE_PATH}/streams/`);
  await page.getByRole("button", { name: "Prepend event" }).click();
  const prependedItem = page.locator("#events li", { hasText: "Event #3 (top)" });
  await prependedItem.waitFor({ timeout: 5_000 });
  await prependedItem.getByRole("button", { name: "Delete" }).click();
  await prependedItem.waitFor({ state: "detached", timeout: 5_000 });
  {
    const events = await normalizeRouteEvents("wasm.gallery.streams");
    assertInitialJoinAndReply(events, "wasm.gallery.streams");
  }

  // 7. /examples/async/
  await gotoConnected(`${BASE_PATH}/async/`);
  await page.locator("#profile-panel", { hasText: "Ada Lovelace" }).waitFor({ timeout: 5_000 });
  await page.getByRole("button", { name: "Run audit" }).click();
  await page.locator("#audit-status", { hasText: "complete:passed" }).waitFor({ timeout: 5_000 });
  {
    const events = await normalizeRouteEvents("wasm.gallery.async");
    assertInitialJoinAndReply(events, "wasm.gallery.async");
  }

  // 8. /examples/js-commands/
  await gotoConnected(`${BASE_PATH}/js-commands/`);
  const framesBeforeOpen = await getRecordedFrameCount();
  await page.locator("#open-drawer").click();
  await page.locator('#drawer[aria-expanded="true"]').waitFor({ state: "visible", timeout: 5_000 });
  assert.equal(
    await getRecordedFrameCount(),
    framesBeforeOpen,
    "#open-drawer must emit 0 WS frames"
  );

  await page.locator("#save-drawer").click();
  await page.locator("#saved-label", { hasText: "saved:instant" }).waitFor({ timeout: 5_000 });

  const framesBeforeClose = await getRecordedFrameCount();
  await page.locator("#close-drawer").click();
  await page.locator('#drawer[aria-expanded="false"]').waitFor({ state: "hidden", timeout: 5_000 });
  assert.equal(
    await getRecordedFrameCount(),
    framesBeforeClose,
    "#close-drawer must emit 0 WS frames"
  );
  {
    const events = await normalizeRouteEvents("wasm.gallery.js-commands");
    assertInitialJoinAndReply(events, "wasm.gallery.js-commands");
  }

  // 9. /examples/hooks/
  await gotoConnected(`${BASE_PATH}/hooks/`);
  await page.locator("#hook-ping-btn").click();
  await page.locator("#ping-count", { hasText: "Pings: 1" }).waitFor({ timeout: 5_000 });
  await page.locator("#hook-reply", { hasText: "Reply: pong:1" }).waitFor({ timeout: 5_000 });
  await page.getByRole("button", { name: "Push server event" }).click();
  await page
    .locator("#hook-notification", { hasText: "Server event delivered" })
    .waitFor({ timeout: 5_000 });
  {
    const events = await normalizeRouteEvents("wasm.gallery.hooks");
    const { reply } = assertInitialJoinAndReply(events, "wasm.gallery.hooks");
    expectFrameInOrder(
      events,
      "hooks hook-ping reply diff.r",
      (f) =>
        isTextEvent(f, "server-to-client", "phx_reply") &&
        f.payload[4]?.response?.diff?.r?.ack === "pong:1",
      reply.index + 1
    );
  }

  // 10. /examples/uploads/ (SQLite WASM persistence + binary V2 chunk + PNG preview + Delete + Reset DB)
  const txtPayload = Buffer.from("Hello upload", "utf8");
  const expectedTxtSha256 = createHash("sha256").update(txtPayload).digest("hex");
  const expectedPngSha256 = createHash("sha256").update(TINY_PNG_BUFFER).digest("hex");

  await gotoConnected(`${BASE_PATH}/uploads/`);
  const storageBackend =
    (await page.locator("#uploads-storage-backend").textContent())?.trim() ?? "";
  assert.ok(
    storageBackend.startsWith("SQLite WASM"),
    `Expected #uploads-storage-backend to start with "SQLite WASM", got "${storageBackend}"`
  );

  // Start clean in case OPFS persisted rows from an earlier run
  await page.locator("#reset-uploads-btn").click();
  await page.waitForFunction(
    () => document.querySelectorAll("#saved-uploads li").length === 0,
    undefined,
    {
      timeout: 5_000,
    }
  );

  await page.locator('#tsx-upload-form input[type="file"]').setInputFiles([
    { name: "hello.txt", mimeType: "text/plain", buffer: txtPayload },
    { name: "pixel.png", mimeType: "image/png", buffer: TINY_PNG_BUFFER },
  ]);
  await page.waitForFunction(
    () => document.querySelectorAll('#selected-files progress[value="100"]').length === 2,
    undefined,
    { timeout: 10_000 }
  );
  await page.getByRole("button", { name: "Save Uploads" }).click();
  await page
    .locator("#saved-uploads li", { hasText: "hello.txt (12 bytes)" })
    .waitFor({ timeout: 5_000 });
  await page
    .locator("#saved-uploads li", { hasText: `pixel.png (${TINY_PNG_BUFFER.byteLength} bytes)` })
    .waitFor({ timeout: 5_000 });
  await page
    .locator('#saved-uploads img.saved-upload-thumb[src^="data:image/png;base64,"]')
    .waitFor({ state: "visible", timeout: 5_000 });
  assert.equal(
    await page.locator("#saved-uploads li").count(),
    2,
    "Expected 2 rows saved in SQLite WASM"
  );

  // Delete one row -> 1 remains
  await page.locator("#saved-uploads li").first().getByRole("button", { name: "Delete" }).click();
  await page.waitForFunction(
    () => document.querySelectorAll("#saved-uploads li").length === 1,
    undefined,
    {
      timeout: 5_000,
    }
  );

  // Reset DB -> 0 remain
  await page.locator("#reset-uploads-btn").click();
  await page.waitForFunction(
    () => document.querySelectorAll("#saved-uploads li").length === 0,
    undefined,
    {
      timeout: 5_000,
    }
  );

  {
    const events = await normalizeRouteEvents("wasm.gallery.uploads");
    const { reply } = assertInitialJoinAndReply(events, "wasm.gallery.uploads");
    expectFrameInOrder(
      events,
      "uploads binary V2 chunk for hello.txt",
      (f) =>
        f.direction === "client-to-server" &&
        f.encoding === "binary" &&
        f.event === "chunk" &&
        f.payloadLength === 12 &&
        f.payloadSha256 === expectedTxtSha256,
      reply.index + 1
    );
    expectFrameInOrder(
      events,
      "uploads binary V2 chunk for pixel.png",
      (f) =>
        f.direction === "client-to-server" &&
        f.encoding === "binary" &&
        f.event === "chunk" &&
        f.payloadLength === TINY_PNG_BUFFER.byteLength &&
        f.payloadSha256 === expectedPngSha256,
      reply.index + 1
    );
  }

  // 11. /examples/pubsub/ (Multi-tab BroadcastChannelPubSub across two separate pages!)
  await gotoConnected(`${BASE_PATH}/pubsub/`);
  await page.locator("#sub-status", { hasText: "Subscribed" }).waitFor({ timeout: 5_000 });

  const page2 = await context.newPage();
  attachErrorListeners(page2);
  try {
    await page2.goto(`${staticServer.url}${BASE_PATH}/pubsub/`, { waitUntil: "domcontentloaded" });
    await page2
      .locator("[data-phx-main].phx-connected")
      .waitFor({ state: "attached", timeout: 10_000 });
    await page2.locator("#sub-status", { hasText: "Subscribed" }).waitFor({ timeout: 5_000 });

    await page.locator("#ping-self").click();
    await page
      .locator("#messages li", { hasText: "[self] Local self notification" })
      .waitFor({ timeout: 5_000 });

    await page.locator("#broadcast-btn").click();
    await page
      .locator("#messages li", { hasText: "[room] Hello everyone" })
      .waitFor({ timeout: 5_000 });
    await page2
      .locator("#messages li", { hasText: "[room] Hello everyone" })
      .waitFor({ timeout: 5_000 });
  } finally {
    await page2.close();
  }
  {
    const events = await normalizeRouteEvents("wasm.gallery.pubsub");
    assertInitialJoinAndReply(events, "wasm.gallery.pubsub");
  }

  // 12. /examples/static-tracking/
  await gotoConnected(`${BASE_PATH}/static-tracking/`);
  await page
    .locator("#assets-ok", { hasText: "Assets are up to date." })
    .waitFor({ timeout: 5_000 });
  await page.locator("#stage-stale-btn").click();
  await page
    .locator(`#demo-tracked-css[href="${BASE_PATH}/assets/demo-theme-v1.css"]`)
    .waitFor({ state: "attached", timeout: 5_000 });
  await page.locator("#reconnect-btn").click();
  await page
    .locator("#reload-banner", { hasText: "A new version of the app was deployed" })
    .waitFor({ timeout: 5_000 });
  await page.locator("#mounts", { hasText: "Reconnect count: 1" }).waitFor({ timeout: 5_000 });
  await page.locator("#stage-latest-btn").click();
  await page
    .locator(`#demo-tracked-css[href="${BASE_PATH}/assets/demo-theme-v2.css"]`)
    .waitFor({ state: "attached", timeout: 5_000 });
  await page.locator("#reconnect-btn").click();
  await page
    .locator("#assets-ok", { hasText: "Assets are up to date." })
    .waitFor({ timeout: 5_000 });
  await page.locator("#mounts", { hasText: "Reconnect count: 2" }).waitFor({ timeout: 5_000 });
  {
    const events = await normalizeRouteEvents("wasm.gallery.static-tracking");
    assertInitialJoinAndReply(events, "wasm.gallery.static-tracking");
  }

  // 13. /examples/router-layouts/guides/quickstart/?mode=compact
  await gotoConnected(`${BASE_PATH}/router-layouts/guides/quickstart/?mode=compact`);
  await page.locator("#shell-section", { hasText: "guides" }).waitFor({ timeout: 5_000 });
  await page
    .locator("#route-summary", { hasText: "guides/quickstart (compact)" })
    .waitFor({ timeout: 5_000 });
  await page.locator("#link-layouts").click();
  await page.locator("#shell-section", { hasText: "reference" }).waitFor({ timeout: 5_000 });
  await page
    .locator("#route-summary", { hasText: "reference/layouts (expanded)" })
    .waitFor({ timeout: 5_000 });
  await page.locator("#jump-router-btn").click();
  await page
    .locator("#route-summary", { hasText: "reference/router (compact)" })
    .waitFor({ timeout: 5_000 });
  {
    const events = await normalizeRouteEvents("wasm.gallery.router-layouts");
    const { reply } = assertInitialJoinAndReply(events, "wasm.gallery.router-layouts");
    expectFrameInOrder(
      events,
      "router-layouts server live_patch with basePath",
      (f) =>
        isTextEvent(f, "server-to-client", "live_patch") &&
        f.payload[4]?.to === `${BASE_PATH}/router-layouts/reference/router?mode=compact`,
      reply.index + 1
    );
  }

  // 14. /examples/checklist/ CRUD upgrade
  await gotoConnected(`${BASE_PATH}/checklist/`);
  await page.locator("#checklist-new-input").fill("Verify WASM CRUD");
  await page.locator("#checklist-add-btn").click();
  await page
    .locator("#tsx-checklist li", { hasText: "Verify WASM CRUD" })
    .waitFor({ timeout: 5_000 });
  {
    const events = await normalizeRouteEvents("wasm.gallery.checklist-crud");
    assertInitialJoinAndReply(events, "wasm.gallery.checklist-crud");
  }

  // 15. /examples/volume/
  await gotoConnected(`${BASE_PATH}/volume/`);
  await page.locator("#volume-readout", { hasText: "45%" }).waitFor({ timeout: 5_000 });
  await page.locator("#vol-up-10").click();
  await page.locator("#volume-readout", { hasText: "55%" }).waitFor({ timeout: 5_000 });
  await page.locator("#vol-mute-btn").click();
  await page.locator("#volume-status-badge", { hasText: "Muted" }).waitFor({ timeout: 5_000 });
  {
    const events = await normalizeRouteEvents("wasm.gallery.volume");
    assertInitialJoinAndReply(events, "wasm.gallery.volume");
  }

  // 16. /examples/countdown/
  await gotoConnected(`${BASE_PATH}/countdown/`);
  const wasmInitTimer = (await page.locator("#countdown-display").textContent())?.trim() ?? "";
  await page.locator("#countdown-start-btn").click();
  await page.locator("#countdown-status", { hasText: "Running" }).waitFor({ timeout: 5_000 });
  await page.waitForFunction(
    (prev) => (document.querySelector("#countdown-display")?.textContent?.trim() ?? "") !== prev,
    wasmInitTimer,
    { timeout: 5_000 }
  );
  await page.locator("#countdown-pause-btn").click();
  {
    const events = await normalizeRouteEvents("wasm.gallery.countdown");
    assertInitialJoinAndReply(events, "wasm.gallery.countdown");
  }

  // 17. /examples/qr-code/ + Shiki TSX source panel
  await gotoConnected(`${BASE_PATH}/qr-code/`);
  await page.locator("#qr-code-svg rect").first().waitFor({ state: "attached", timeout: 5_000 });
  await page.locator("#qr-text-input").fill("https://liveviewjs.com/examples/qr-code");
  await page.locator("#tab-tsx-source").click();
  await page.locator("#tsx-source-panel pre.shiki").waitFor({ state: "visible", timeout: 5_000 });
  await page.locator("#tab-live-demo").click();
  {
    const events = await normalizeRouteEvents("wasm.gallery.qr-code");
    assertInitialJoinAndReply(events, "wasm.gallery.qr-code");
  }

  // 18. /examples/autocomplete/
  await gotoConnected(`${BASE_PATH}/autocomplete/`);
  await page.locator("#autocomplete-input").fill("San Francisco");
  await page.locator("#autocomplete-clear-btn").waitFor({ state: "visible", timeout: 5_000 });
  await page.locator("#autocomplete-results button", { hasText: "SFO" }).first().click();
  await page.locator("#autocomplete-selected-card", { hasText: "SFO" }).waitFor({ timeout: 5_000 });
  {
    const events = await normalizeRouteEvents("wasm.gallery.autocomplete");
    assertInitialJoinAndReply(events, "wasm.gallery.autocomplete");
  }

  // 19. /examples/table/ (basePath-aware pushPatch sorting & filtering)
  await gotoConnected(`${BASE_PATH}/table/`);
  await page.locator("#sortable-table-body tr").first().waitFor({ timeout: 5_000 });
  await page.locator('button[phx-click="sort"]').first().click();
  await page.waitForFunction(
    (base) =>
      window.location.pathname.startsWith(`${base}/table`) &&
      window.location.search.includes("sort="),
    BASE_PATH,
    { timeout: 5_000 }
  );
  {
    const events = await normalizeRouteEvents("wasm.gallery.table");
    assertInitialJoinAndReply(events, "wasm.gallery.table");
  }

  // 20. /examples/dynamic-form/
  await gotoConnected(`${BASE_PATH}/dynamic-form/`);
  const wasmInitLines = await page.locator("#invoice-line-items > div").count();
  await page.locator("#invoice-add-item-btn").click();
  await page.waitForFunction(
    (prev) => document.querySelectorAll("#invoice-line-items > div").length === prev + 1,
    wasmInitLines,
    { timeout: 5_000 }
  );
  await page
    .locator('#invoice-line-items input[name$="[description]"]')
    .last()
    .fill("WASM Support");
  await page.locator("#invoice-submit-btn").click();
  await page.locator("#invoice-saved-banner").waitFor({ timeout: 5_000 });
  {
    const events = await normalizeRouteEvents("wasm.gallery.dynamic-form");
    assertInitialJoinAndReply(events, "wasm.gallery.dynamic-form");
  }

  // 21. /examples/map/
  await gotoConnected(`${BASE_PATH}/map/`);
  await page.locator("#coordinate-map-surface").waitFor({ timeout: 5_000 });
  await page.locator("#map-zoom-in").click();
  await page.locator("#map-pin-list button").first().click();
  await page.locator("#map-selected-label").waitFor({ timeout: 5_000 });
  {
    const events = await normalizeRouteEvents("wasm.gallery.map");
    assertInitialJoinAndReply(events, "wasm.gallery.map");
  }

  // 22. /examples/showcase/agent-chat/ (Instant Demo + Tool Approve + Shiki TSX source panel)
  await gotoConnected(`${BASE_PATH}/showcase/agent-chat/`);
  await page.locator("#agent-chat-studio").waitFor({ timeout: 5_000 });
  await page.locator("#agent-prompt-input").fill("Run a live cluster health diagnostic");
  await page.locator("#agent-send-btn").click();
  await page.locator("#approve-tool-btn").waitFor({ timeout: 8_000 });
  await page.locator("#approve-tool-btn").click();
  await page.waitForFunction(
    () => {
      const stopBtn = document.querySelector("#agent-stop-btn");
      const msgCount = document.querySelectorAll("#agent-messages article").length;
      return !stopBtn && msgCount >= 2;
    },
    undefined,
    { timeout: 10_000 }
  );
  await page.locator("#tab-tsx-source").click();
  await page.locator("#tsx-source-panel pre.shiki").waitFor({ state: "visible", timeout: 5_000 });
  await page.locator("#tab-live-demo").click();
  {
    const events = await normalizeRouteEvents("wasm.gallery.showcase.agent-chat");
    assertInitialJoinAndReply(events, "wasm.gallery.showcase.agent-chat");
  }

  // 23. /examples/showcase/presence-room/ (+ Add Client View iframe + cross-worker BroadcastChannelPubSub!)
  await gotoConnected(`${BASE_PATH}/showcase/presence-room/`);
  await page.locator("#presence-online-count").waitFor({ timeout: 5_000 });
  await page.locator("#add-client-view-btn").click();
  await page.locator('#presence-peer-panes iframe[src*="embed=1"][src*="peer=1"]').waitFor({
    state: "attached",
    timeout: 5_000,
  });
  await page.waitForFunction(
    () =>
      Number.parseInt(document.querySelector("#presence-online-count")?.textContent ?? "0", 10) >=
      2,
    undefined,
    { timeout: 10_000 }
  );
  await page.locator("#close-all-peers-btn").click();
  {
    const events = await normalizeRouteEvents("wasm.gallery.showcase.presence-room");
    assertInitialJoinAndReply(events, "wasm.gallery.showcase.presence-room");
  }

  // 24. /examples/showcase/hacker-news/ (Worker fetch/SSE via context.route + tabs + comments)
  await gotoConnected(`${BASE_PATH}/showcase/hacker-news/`);
  await page
    .locator("#hn-stories-list", { hasText: "Show HN: LiveViewJS" })
    .waitFor({ timeout: 8_000 });
  await page.locator('#hn-feed-tabs button[phx-value-feed="best"]').click();
  await page.waitForFunction(
    (base) =>
      window.location.pathname.startsWith(`${base}/showcase/hacker-news`) &&
      window.location.search.includes("feed=best"),
    BASE_PATH,
    { timeout: 5_000 }
  );
  await page.locator('#hn-stories-list button[aria-label^="Open comments for"]').first().click();
  await page.locator("#hn-comment-drawer").waitFor({ state: "visible", timeout: 5_000 });
  await page.locator("#hn-comments-tree").waitFor({ state: "visible", timeout: 8_000 });
  await page.locator("#hn-drawer-close").click();
  {
    const events = await normalizeRouteEvents("wasm.gallery.showcase.hacker-news");
    assertInitialJoinAndReply(events, "wasm.gallery.showcase.hacker-news");
  }

  // 25. /examples/showcase/live-dashboard/ (Worker SSE via context.route + streams + bot filter)
  await gotoConnected(`${BASE_PATH}/showcase/live-dashboard/`);
  await page.locator("#wiki-edits-stream li").first().waitFor({ timeout: 8_000 });
  await page.locator("#wiki-toggle-bots").click();
  await page.locator("#wiki-toggle-pause").click();
  {
    const events = await normalizeRouteEvents("wasm.gallery.showcase.live-dashboard");
    assertInitialJoinAndReply(events, "wasm.gallery.showcase.live-dashboard");
  }

  // 26. /examples/showcase/shop/ (Error state + Retry + quick-view + cart)
  mockApiState.failShop = true;
  await gotoConnected(`${BASE_PATH}/showcase/shop/`);
  await page
    .locator("#shop-api-error-banner", { hasText: "Live API unavailable" })
    .waitFor({ timeout: 8_000 });
  mockApiState.failShop = false;
  await page.locator('#shop-api-error-banner button[phx-click="retry-catalog"]').click();
  await page
    .locator("#shop-product-grid", { hasText: "Teal Merino Pullover Hoodie" })
    .waitFor({ timeout: 8_000 });
  await page.locator('#shop-product-grid button[phx-click="open-product"]').first().click();
  await page.locator("#shop-quickview-modal").waitFor({ state: "visible", timeout: 5_000 });
  await page.locator("#shop-quickview-add-btn").click();
  await page.locator("#shop-cart-drawer").waitFor({ state: "visible", timeout: 5_000 });
  await page
    .locator("#shop-cart-items", { hasText: "Teal Merino Pullover Hoodie" })
    .waitFor({ timeout: 5_000 });
  {
    const events = await normalizeRouteEvents("wasm.gallery.showcase.shop");
    assertInitialJoinAndReply(events, "wasm.gallery.showcase.shop");
  }

  // 27. /examples/showcase/sqlite-studio/ (Real @sqlite.org/sqlite-wasm engine in worker!)
  await gotoConnected(`${BASE_PATH}/showcase/sqlite-studio/`);
  const sqliteBackend = (await page.locator("#sqlite-backend-label").textContent())?.trim() ?? "";
  assert.ok(
    sqliteBackend.startsWith("SQLite WASM"),
    `Expected #sqlite-backend-label to start with "SQLite WASM", got "${sqliteBackend}"`
  );
  await page.locator("#sql-results-table", { hasText: "edge-gateway" }).waitFor({ timeout: 5_000 });
  await page
    .locator("#sql-editor-textarea")
    .fill("SELECT region, COUNT(*) AS cnt FROM services GROUP BY region ORDER BY cnt DESC");
  await page.locator("#run-sql-btn").click();
  await page.locator("#sql-results-table thead", { hasText: "cnt" }).waitFor({ timeout: 5_000 });
  assert.equal(
    await page.locator("#sql-results-table tbody tr").count(),
    4,
    "GROUP BY region query must return 4 region rows"
  );
  await page.locator("#sql-notice-banner", { hasText: "Executed (4 rows" }).waitFor({ timeout: 5_000 });
  await page.locator("#preset-recent-incidents").click();
  await page.locator("#sql-notice-banner", { hasText: "Executed (6 rows" }).waitFor({ timeout: 5_000 });
  await page.locator("#sql-editor-textarea").fill("SELECT nope FROM missing_table");
  await page.locator("#run-sql-btn").click();
  await page.locator("#sql-error-banner", { hasText: "no such table" }).waitFor({ timeout: 5_000 });
  {
    const events = await normalizeRouteEvents("wasm.gallery.showcase.sqlite-studio");
    assertInitialJoinAndReply(events, "wasm.gallery.showcase.sqlite-studio");
  }

  // 28. /examples/showcase/todos/ (Real @sqlite.org/sqlite-wasm OPFS/in-memory persistence!)
  await gotoConnected(`${BASE_PATH}/showcase/todos/`);
  const todosBackend = (await page.locator("#todos-backend-label").textContent())?.trim() ?? "";
  assert.ok(
    todosBackend.startsWith("SQLite WASM"),
    `Expected #todos-backend-label to start with "SQLite WASM", got "${todosBackend}"`
  );
  await page.locator("#reset-todos-btn").click();
  await page
    .locator("#todo-list", { hasText: "Ship Phoenix LiveView 1.2.18" })
    .waitFor({ timeout: 5_000 });
  await page.locator("#new-todo-input").fill("Ship WASM TodoMVC");
  await page.locator("#add-todo-btn").click();
  await page.locator("#todo-list", { hasText: "Ship WASM TodoMVC" }).waitFor({ timeout: 5_000 });
  await page.locator('button[phx-click="set-filter"][phx-value-filter="active"]').click();
  await page.waitForFunction(
    (base) =>
      window.location.pathname.startsWith(`${base}/showcase/todos`) &&
      window.location.search.includes("filter=active"),
    BASE_PATH,
    { timeout: 5_000 }
  );
  await page.locator("#reset-todos-btn").click();
  {
    const events = await normalizeRouteEvents("wasm.gallery.showcase.todos");
    assertInitialJoinAndReply(events, "wasm.gallery.showcase.todos");
  }

  // Global hygiene assertions
  assert.deepEqual(allConsoleErrors, [], "Unexpected console.error messages");
  assert.deepEqual(allPageErrors, [], "Unexpected pageerror messages");
  assert.deepEqual(allFailedRequests, [], "Unexpected failed requests");
  assertRuntimeHygiene(
    {
      consoleErrors: allConsoleErrors,
      protocolWarnings: allProtocolWarnings,
      pageErrors: allPageErrors,
      requestFailures: allFailedRequests,
      socketErrors: [],
      unexpectedSocketCloses: 0,
      webSocketEvents: allRawEvents,
    },
    "wasm.gallery.all",
    { targetLabel: "WasmExamplesGallery" }
  );

  console.log(
    `Pure static WASM Playwright smoke suite passed across /examples/ index + all 7/7 flagship showcase apps + all 20/20 interactive TSX pattern routes (${storageBackend}, ${sqliteBackend}, ${todosBackend}, multi-tab & iframe BroadcastChannelPubSub, ?embed=1, TSX Source toggle, ${allRawEvents.length} normalized frames verified, zero errors).`
  );
} finally {
  await browser.close();
  await staticServer.close();
}
