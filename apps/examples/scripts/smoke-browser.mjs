import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { assertRuntimeHygiene } from "../../../compatibility/recorder/src/compare.mjs";
import { binaryRecord, normalizeTrace } from "../../../compatibility/recorder/src/normalize.mjs";

const scriptsDir = dirname(fileURLToPath(import.meta.url));
const appRoot = resolve(scriptsDir, "..");
const repoRoot = resolve(appRoot, "../..");
const serverBundle = resolve(appRoot, "dist/server.mjs");

if (!existsSync(serverBundle)) {
  execFileSync("npm", ["run", "build"], { cwd: appRoot, stdio: "inherit" });
}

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

function decodeFrame(payload) {
  if (typeof payload === "string") {
    try {
      return { encoding: "text", payload: JSON.parse(payload) };
    } catch {
      return { encoding: "text", payload };
    }
  }
  return binaryRecord(payload);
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
    `Missing expected normalized WebSocket frame (${description}) starting at index ${fromIndex}.\nCaptured events:\n${JSON.stringify(events, null, 2)}`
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
  if (value === undefined) {
    return false;
  }
  return JSON.stringify(value).includes(needle);
}

const { startGalleryServer } = await import(pathToFileURL(serverBundle).href);
const playwrightMod = await loadPlaywright();
const chromium = playwrightMod.chromium ?? playwrightMod.default?.chromium;
assert.ok(chromium, "Playwright chromium launcher must be available");

const server = await startGalleryServer({ port: 0, hostname: "127.0.0.1" });
const browser = await chromium.launch({ headless: true });

const allConsoleErrors = [];
const allProtocolWarnings = [];
const allPageErrors = [];
const allFailedRequests = [];
const allWsErrors = [];
const allRawWsEvents = [];

let routeConsoleErrors = [];
let routeProtocolWarnings = [];
let routePageErrors = [];
let routeFailedRequests = [];
let routeWsErrors = [];
let routeWsUrl = "";
let routeRawWsEvents = [];
let currentRoutePath = "/";

try {
  const context = await browser.newContext();
  const page = await context.newPage();

  page.on("console", (msg) => {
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
  page.on("pageerror", (err) => {
    const text = String(err);
    allPageErrors.push(text);
    routePageErrors.push(text);
  });
  page.on("requestfailed", (req) => {
    const detail = `${req.method()} ${req.url()} (${req.failure()?.errorText ?? "failed"})`;
    allFailedRequests.push(detail);
    routeFailedRequests.push(detail);
  });

  page.on("websocket", (ws) => {
    routeWsUrl = ws.url();
    const openEvt = { type: "open" };
    allRawWsEvents.push(openEvt);
    routeRawWsEvents.push(openEvt);

    ws.on("socketerror", (err) => {
      const text = String(err);
      allWsErrors.push(text);
      routeWsErrors.push(text);
    });
    ws.on("framesent", ({ payload }) => {
      const evt = { direction: "client-to-server", ...decodeFrame(payload) };
      allRawWsEvents.push(evt);
      routeRawWsEvents.push(evt);
    });
    ws.on("framereceived", ({ payload }) => {
      const evt = { direction: "server-to-client", ...decodeFrame(payload) };
      allRawWsEvents.push(evt);
      routeRawWsEvents.push(evt);
    });
    ws.on("close", () => {
      const closeEvt = { type: "close" };
      allRawWsEvents.push(closeEvt);
      routeRawWsEvents.push(closeEvt);
    });
  });

  async function gotoConnected(path) {
    currentRoutePath = path;
    routeConsoleErrors = [];
    routeProtocolWarnings = [];
    routePageErrors = [];
    routeFailedRequests = [];
    routeWsErrors = [];
    routeWsUrl = "";
    routeRawWsEvents = [];
    await page.goto(`${server.url}${path}`, { waitUntil: "domcontentloaded" });
    await page.locator("[data-phx-main].phx-connected").waitFor({ state: "attached", timeout: 10_000 });
  }

  function normalizeRouteEvents(routeId, wsUrl = routeWsUrl, rawEvents = routeRawWsEvents) {
    assert.ok(wsUrl, `Expected WebSocket URL to be captured on ${routeId}`);
    const normalized = normalizeTrace({
      schemaVersion: 1,
      scenarioId: routeId,
      capabilityId: routeId,
      metadata: {},
      http: {
        request: { url: `${server.url}${currentRoutePath}` },
        response: { status: 200 },
        cookies: [],
      },
      webSocket: {
        url: wsUrl,
        events: rawEvents,
      },
      domCheckpoints: [],
    });
    assertRuntimeHygiene(
      {
        consoleErrors: routeConsoleErrors,
        protocolWarnings: routeProtocolWarnings,
        pageErrors: routePageErrors,
        requestFailures: routeFailedRequests,
        socketErrors: routeWsErrors,
        unexpectedSocketCloses: 0,
        webSocketEvents: normalized.webSocket.events,
      },
      routeId,
      { targetLabel: "ExamplesGallery" }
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

  // 0. Gallery Index (/)
  await gotoConnected("/");
  const cardCount = await page.locator(".gallery-card").count();
  assert.equal(cardCount, 13, "Gallery index should render all 13 TSX demo cards");
  {
    const events = normalizeRouteEvents("gallery.index");
    const { reply } = assertInitialJoinAndReply(events, "gallery.index");
    const rendered = reply.frame.payload[4].response.rendered;
    assert.ok(rendered.s !== undefined, "Gallery index rendered tree must contain statics (s)");
    assert.ok(rendered.p !== undefined, "Gallery index rendered tree must contain shared pool (p)");
  }

  // 1. /counter
  await gotoConnected("/counter");
  let counterNavigations = 0;
  const onFrameNav = (frame) => {
    if (frame === page.mainFrame()) counterNavigations += 1;
  };
  page.on("framenavigated", onFrameNav);

  await page.getByRole("button", { name: "+1" }).click();
  await page.locator("#count", { hasText: "1" }).waitFor({ timeout: 5_000 });
  await page.locator("#tsx-counter .badge-synced", { hasText: "synced" }).waitFor({ timeout: 5_000 });
  await page.getByRole("button", { name: "+5" }).click();
  await page.locator("#count", { hasText: "6" }).waitFor({ timeout: 5_000 });
  page.off("framenavigated", onFrameNav);

  assert.equal(counterNavigations, 0, "Counter clicks must not trigger full-page reloads");

  const counterLayout = await page.evaluate(() => {
    const badge = document.querySelector("#tsx-counter .badge");
    const count = document.querySelector("#count");
    if (!badge || !count) return null;
    const badgeRect = badge.getBoundingClientRect();
    const countRect = count.getBoundingClientRect();
    return {
      countDisplay: getComputedStyle(count).display,
      badgeBottom: badgeRect.bottom,
      countTop: countRect.top,
    };
  });
  assert.ok(counterLayout, "Expected .badge and #count elements on /counter");
  assert.equal(counterLayout.countDisplay, "block", "#count must render with display: block");
  assert.ok(
    counterLayout.countTop >= counterLayout.badgeBottom,
    `Expected #count (${counterLayout.countTop}) to sit below .badge (${counterLayout.badgeBottom})`
  );

  {
    const events = normalizeRouteEvents("gallery.counter");
    const { reply } = assertInitialJoinAndReply(events, "gallery.counter");
    const step1 = expectFrameInOrder(
      events,
      "counter +1 event",
      (f) =>
        isTextEvent(f, "client-to-server", "event") &&
        f.payload[4]?.type === "click" &&
        f.payload[4]?.event === "step" &&
        f.payload[4]?.value?.delta === "1" &&
        f.payload[4]?.value?.value === "",
      reply.index + 1
    );
    const step1Reply = expectFrameInOrder(
      events,
      "counter +1 phx_reply diff",
      (f) =>
        isTextEvent(f, "server-to-client", "phx_reply") &&
        f.payload[1] === step1.frame.payload[1] &&
        f.payload[4]?.response?.diff !== undefined,
      step1.index + 1
    );
    const syncedDiff = expectFrameInOrder(
      events,
      "counter server info diff (synced)",
      (f) =>
        isTextEvent(f, "server-to-client", "diff") &&
        jsonContains(f.payload[4], '"synced"'),
      step1.index + 1
    );
    const step5 = expectFrameInOrder(
      events,
      "counter +5 event",
      (f) =>
        isTextEvent(f, "client-to-server", "event") &&
        f.payload[4]?.type === "click" &&
        f.payload[4]?.event === "step" &&
        f.payload[4]?.value?.delta === "5" &&
        f.payload[4]?.value?.value === "",
      Math.max(step1Reply.index, syncedDiff.index) + 1
    );
    expectFrameInOrder(
      events,
      "counter +5 phx_reply diff",
      (f) =>
        isTextEvent(f, "server-to-client", "phx_reply") &&
        f.payload[1] === step5.frame.payload[1] &&
        jsonContains(f.payload[4]?.response?.diff, '"6"'),
      step5.index + 1
    );
  }

  // 2. /checklist
  await gotoConnected("/checklist");
  await page.locator("#item-2").click();
  await page.locator("#tsx-checklist li.done", { hasText: "Enable jsxImportSource: liveviewjs" }).waitFor({ timeout: 5_000 });
  await page.getByRole("button", { name: "Toggle summary" }).click();
  await page.locator("#summary", { hasText: "Completed 2 of 2" }).waitFor({ timeout: 5_000 });
  {
    const events = normalizeRouteEvents("gallery.checklist");
    const { reply } = assertInitialJoinAndReply(events, "gallery.checklist");
    const toggle = expectFrameInOrder(
      events,
      "checklist toggle event",
      (f) =>
        isTextEvent(f, "client-to-server", "event") &&
        f.payload[4]?.type === "click" &&
        f.payload[4]?.event === "toggle" &&
        f.payload[4]?.value?.id === "2" &&
        f.payload[4]?.value?.value === "on",
      reply.index + 1
    );
    const toggleReply = expectFrameInOrder(
      events,
      "checklist toggle reply diff",
      (f) =>
        isTextEvent(f, "server-to-client", "phx_reply") &&
        f.payload[1] === toggle.frame.payload[1] &&
        f.payload[4]?.response?.diff !== undefined,
      toggle.index + 1
    );
    const summaryEvt = expectFrameInOrder(
      events,
      "checklist toggle-summary event",
      (f) =>
        isTextEvent(f, "client-to-server", "event") &&
        f.payload[4]?.type === "click" &&
        f.payload[4]?.event === "toggle-summary" &&
        f.payload[4]?.value?.value === "",
      toggleReply.index + 1
    );
    expectFrameInOrder(
      events,
      "checklist toggle-summary reply diff",
      (f) =>
        isTextEvent(f, "server-to-client", "phx_reply") &&
        f.payload[1] === summaryEvt.frame.payload[1] &&
        f.payload[4]?.response?.diff !== undefined,
      summaryEvt.index + 1
    );
  }

  // 3. /components
  await gotoConnected("/components");
  await page.locator("#card-alpha button", { hasText: "Bump" }).click();
  await page.locator("#clicks-alpha", { hasText: "1" }).waitFor({ timeout: 5_000 });
  await page.locator("#card-alpha button", { hasText: "Notify Parent" }).click();
  await page.locator("#note-beta", { hasText: "synced:alpha:1" }).waitFor({ timeout: 5_000 });
  {
    const events = normalizeRouteEvents("gallery.components");
    const { reply } = assertInitialJoinAndReply(events, "gallery.components");
    assert.ok(reply.frame.payload[4].response.rendered.c, "Components rendered tree must contain c map");
    const bump = expectFrameInOrder(
      events,
      "components bump event cid 1",
      (f) =>
        isTextEvent(f, "client-to-server", "event") &&
        f.payload[4]?.type === "click" &&
        f.payload[4]?.event === "bump" &&
        f.payload[4]?.cid === 1 &&
        f.payload[4]?.value?.value === "",
      reply.index + 1
    );
    const bumpReply = expectFrameInOrder(
      events,
      "components bump reply scoped to c['1']",
      (f) =>
        isTextEvent(f, "server-to-client", "phx_reply") &&
        f.payload[1] === bump.frame.payload[1] &&
        f.payload[4]?.response?.diff?.c?.["1"] !== undefined,
      bump.index + 1
    );
    const notify = expectFrameInOrder(
      events,
      "components notify event cid 1",
      (f) =>
        isTextEvent(f, "client-to-server", "event") &&
        f.payload[4]?.type === "click" &&
        f.payload[4]?.event === "notify" &&
        f.payload[4]?.cid === 1 &&
        f.payload[4]?.value?.value === "",
      bumpReply.index + 1
    );
    expectFrameInOrder(
      events,
      "components notify phx_reply",
      (f) =>
        isTextEvent(f, "server-to-client", "phx_reply") &&
        f.payload[1] === notify.frame.payload[1],
      notify.index + 1
    );
    expectFrameInOrder(
      events,
      "components parent diff updating c and sibling",
      (f) =>
        isTextEvent(f, "server-to-client", "diff") &&
        f.payload[4]?.c !== undefined &&
        jsonContains(f.payload[4], "synced:alpha:1"),
      notify.index + 1
    );
  }

  // 4. /forms (validation error + valid submit with normalized _csrf_token)
  await gotoConnected("/forms");
  await page.locator('input[name="contact[name]"]').fill("A");
  await page.locator('input[name="contact[email]"]').fill("invalid-email");
  await page.getByRole("button", { name: "Save Contact" }).click();
  await page.locator("#contact-form", { hasText: "must be at least 2 characters" }).waitFor({ timeout: 5_000 });
  await page.locator("#contact-form", { hasText: "must be a valid email" }).waitFor({ timeout: 5_000 });
  await page.locator('input[name="contact[name]"]').fill("Grace Hopper");
  await page.locator('input[name="contact[email]"]').fill("grace@example.com");
  await page.getByRole("button", { name: "Save Contact" }).click();
  await page
    .locator("#saved-contact", { hasText: "Saved: Grace Hopper (grace@example.com)" })
    .waitFor({ timeout: 5_000 });
  {
    const events = normalizeRouteEvents("gallery.forms");
    const { reply } = assertInitialJoinAndReply(events, "gallery.forms");
    const validate1 = expectFrameInOrder(
      events,
      "forms validate event with normalized CSRF_1",
      (f) =>
        isTextEvent(f, "client-to-server", "event") &&
        f.payload[4]?.type === "form" &&
        f.payload[4]?.event === "validate" &&
        typeof f.payload[4]?.value === "string" &&
        f.payload[4].value.includes("_csrf_token=CSRF_1"),
      reply.index + 1
    );
    const validate1Reply = expectFrameInOrder(
      events,
      "forms validate phx_reply diff",
      (f) =>
        isTextEvent(f, "server-to-client", "phx_reply") &&
        f.payload[1] === validate1.frame.payload[1] &&
        f.payload[4]?.response?.diff !== undefined,
      validate1.index + 1
    );
    const invalidSave = expectFrameInOrder(
      events,
      "forms invalid save event",
      (f) =>
        isTextEvent(f, "client-to-server", "event") &&
        f.payload[4]?.type === "form" &&
        f.payload[4]?.event === "save" &&
        typeof f.payload[4]?.value === "string" &&
        f.payload[4].value.includes("_csrf_token=CSRF_1") &&
        f.payload[4].value.includes("contact%5Bname%5D=A") &&
        f.payload[4].value.includes("contact%5Bemail%5D=invalid-email"),
      validate1Reply.index + 1
    );
    const invalidSaveReply = expectFrameInOrder(
      events,
      "forms invalid save phx_reply",
      (f) =>
        isTextEvent(f, "server-to-client", "phx_reply") &&
        f.payload[1] === invalidSave.frame.payload[1] &&
        f.payload[4]?.status === "ok" &&
        typeof f.payload[4]?.response === "object",
      invalidSave.index + 1
    );
    const validate2 = expectFrameInOrder(
      events,
      "forms valid validate event",
      (f) =>
        isTextEvent(f, "client-to-server", "event") &&
        f.payload[4]?.type === "form" &&
        f.payload[4]?.event === "validate" &&
        typeof f.payload[4]?.value === "string" &&
        f.payload[4].value.includes("contact%5Bname%5D=Grace+Hopper"),
      invalidSaveReply.index + 1
    );
    const validSave = expectFrameInOrder(
      events,
      "forms valid save event",
      (f) =>
        isTextEvent(f, "client-to-server", "event") &&
        f.payload[4]?.type === "form" &&
        f.payload[4]?.event === "save" &&
        typeof f.payload[4]?.value === "string" &&
        f.payload[4].value.includes("_csrf_token=CSRF_1") &&
        f.payload[4].value.includes("contact%5Bname%5D=Grace+Hopper") &&
        f.payload[4].value.includes("contact%5Bemail%5D=grace%40example.com"),
      validate2.index + 1
    );
    expectFrameInOrder(
      events,
      "forms valid save phx_reply diff",
      (f) =>
        isTextEvent(f, "server-to-client", "phx_reply") &&
        f.payload[1] === validSave.frame.payload[1] &&
        jsonContains(f.payload[4]?.response?.diff, "Grace Hopper"),
      validSave.index + 1
    );
  }

  // 5. /navigation (Save & Patch + Dismiss + Navigate with Flash -> /workspace/summary)
  await gotoConnected("/navigation");
  await page.locator("#save-btn").click();
  await page.locator("h1", { hasText: "Workspace (saved)" }).waitFor({ timeout: 5_000 });
  await page.locator(".flash-banner", { hasText: "Changes saved" }).waitFor({ timeout: 5_000 });
  await page.locator(".flash-banner button", { hasText: "Dismiss" }).click();
  await page.locator(".flash-banner").waitFor({ state: "detached", timeout: 5_000 });
  await page.locator("#nav-btn").click();
  await page.locator("#workspace-summary h1", { hasText: "Workspace Summary" }).waitFor({ timeout: 5_000 });
  await page.locator("#summary-flash", { hasText: "Navigated to summary" }).waitFor({ timeout: 5_000 });
  {
    const events = normalizeRouteEvents("gallery.navigation");
    const { reply } = assertInitialJoinAndReply(events, "gallery.navigation");
    const savePatch = expectFrameInOrder(
      events,
      "navigation save-and-patch event",
      (f) =>
        isTextEvent(f, "client-to-server", "event") &&
        f.payload[4]?.type === "click" &&
        f.payload[4]?.event === "save-and-patch",
      reply.index + 1
    );
    expectFrameInOrder(
      events,
      "navigation server live_patch",
      (f) =>
        isTextEvent(f, "server-to-client", "live_patch") &&
        f.payload[4]?.kind === "push" &&
        f.payload[4]?.to === "/workspace?tab=saved",
      savePatch.index + 1
    );
    const savePatchReply = expectFrameInOrder(
      events,
      "navigation save-and-patch reply diff with title t",
      (f) =>
        isTextEvent(f, "server-to-client", "phx_reply") &&
        f.payload[1] === savePatch.frame.payload[1] &&
        typeof f.payload[4]?.response?.diff?.t === "string",
      savePatch.index + 1
    );
    const clearFlash = expectFrameInOrder(
      events,
      "navigation lv:clear-flash event",
      (f) =>
        isTextEvent(f, "client-to-server", "event") &&
        f.payload[4]?.type === "click" &&
        f.payload[4]?.event === "lv:clear-flash" &&
        f.payload[4]?.value?.key === "info" &&
        f.payload[4]?.value?.value === "",
      savePatchReply.index + 1
    );
    const clearFlashReply = expectFrameInOrder(
      events,
      "navigation lv:clear-flash reply diff",
      (f) =>
        isTextEvent(f, "server-to-client", "phx_reply") &&
        f.payload[1] === clearFlash.frame.payload[1] &&
        f.payload[4]?.response?.diff !== undefined,
      clearFlash.index + 1
    );
    const goSummary = expectFrameInOrder(
      events,
      "navigation go-summary event",
      (f) =>
        isTextEvent(f, "client-to-server", "event") &&
        f.payload[4]?.type === "click" &&
        f.payload[4]?.event === "go-summary",
      clearFlashReply.index + 1
    );
    const goSummaryReply = expectFrameInOrder(
      events,
      "navigation live_redirect reply with FLASH_1",
      (f) =>
        isTextEvent(f, "server-to-client", "phx_reply") &&
        f.payload[1] === goSummary.frame.payload[1] &&
        f.payload[4]?.response?.live_redirect?.to === "/workspace/summary" &&
        f.payload[4]?.response?.live_redirect?.flash === "FLASH_1",
      goSummary.index + 1
    );
    const leave = expectFrameInOrder(
      events,
      "navigation phx_leave",
      (f) => isTextEvent(f, "client-to-server", "phx_leave"),
      goSummaryReply.index + 1
    );
    const destJoin = expectFrameInOrder(
      events,
      "navigation destination phx_join with FLASH_1 and redirect",
      (f) =>
        isTextEvent(f, "client-to-server", "phx_join") &&
        f.payload[4]?.flash === "FLASH_1" &&
        f.payload[4]?.redirect === "http://HOST:PORT/workspace/summary",
      leave.index + 1
    );
    expectFrameInOrder(
      events,
      "navigation destination phx_reply rendered",
      (f) =>
        isTextEvent(f, "server-to-client", "phx_reply") &&
        f.payload[1] === destJoin.frame.payload[1] &&
        f.payload[4]?.response?.rendered !== undefined,
      destJoin.index + 1
    );
  }

  // 6. /streams (Prepend event + Delete)
  await gotoConnected("/streams");
  await page.getByRole("button", { name: "Prepend event" }).click();
  const prependedItem = page.locator("#events li", { hasText: "Event #3 (top)" });
  await prependedItem.waitFor({ timeout: 5_000 });
  await prependedItem.getByRole("button", { name: "Delete" }).click();
  await prependedItem.waitFor({ state: "detached", timeout: 5_000 });
  {
    const events = normalizeRouteEvents("gallery.streams");
    const { reply } = assertInitialJoinAndReply(events, "gallery.streams");
    const prepend = expectFrameInOrder(
      events,
      "streams prepend event",
      (f) =>
        isTextEvent(f, "client-to-server", "event") &&
        f.payload[4]?.type === "click" &&
        f.payload[4]?.event === "prepend",
      reply.index + 1
    );
    const prependReply = expectFrameInOrder(
      events,
      "streams prepend reply diff inserting events-3",
      (f) =>
        isTextEvent(f, "server-to-client", "phx_reply") &&
        f.payload[1] === prepend.frame.payload[1] &&
        jsonContains(f.payload[4]?.response?.diff, '"stream"') &&
        jsonContains(f.payload[4]?.response?.diff, '"events-3"'),
      prepend.index + 1
    );
    const remove = expectFrameInOrder(
      events,
      "streams remove event for events-3",
      (f) =>
        isTextEvent(f, "client-to-server", "event") &&
        f.payload[4]?.type === "click" &&
        f.payload[4]?.event === "remove" &&
        f.payload[4]?.value?.dom_id === "events-3" &&
        f.payload[4]?.value?.value === "",
      prependReply.index + 1
    );
    expectFrameInOrder(
      events,
      "streams remove reply diff deleting events-3",
      (f) =>
        isTextEvent(f, "server-to-client", "phx_reply") &&
        f.payload[1] === remove.frame.payload[1] &&
        jsonContains(f.payload[4]?.response?.diff, '"stream"') &&
        jsonContains(f.payload[4]?.response?.diff, '"events-3"'),
      remove.index + 1
    );
  }

  // 7. /async
  await gotoConnected("/async");
  await page.locator("#profile-panel", { hasText: "Ada Lovelace" }).waitFor({ timeout: 5_000 });
  await page.getByRole("button", { name: "Run audit" }).click();
  await page.locator("#audit-status", { hasText: "complete:passed" }).waitFor({ timeout: 5_000 });
  {
    const events = normalizeRouteEvents("gallery.async");
    const { reply } = assertInitialJoinAndReply(events, "gallery.async");
    const assignAsyncDiff = expectFrameInOrder(
      events,
      "async assignAsync server diff",
      (f) =>
        isTextEvent(f, "server-to-client", "diff") &&
        jsonContains(f.payload[4], "Ada Lovelace"),
      reply.index + 1
    );
    const runAudit = expectFrameInOrder(
      events,
      "async run-audit event",
      (f) =>
        isTextEvent(f, "client-to-server", "event") &&
        f.payload[4]?.type === "click" &&
        f.payload[4]?.event === "run-audit",
      assignAsyncDiff.index + 1
    );
    const runAuditReply = expectFrameInOrder(
      events,
      "async run-audit phx_reply diff",
      (f) =>
        isTextEvent(f, "server-to-client", "phx_reply") &&
        f.payload[1] === runAudit.frame.payload[1] &&
        f.payload[4]?.response?.diff !== undefined,
      runAudit.index + 1
    );
    expectFrameInOrder(
      events,
      "async startAsync server diff",
      (f) =>
        isTextEvent(f, "server-to-client", "diff") &&
        jsonContains(f.payload[4], "complete:passed"),
      runAuditReply.index + 1
    );
  }

  // 8. /js-commands (Open drawer = 0 WS frames, Save = WS event+diff, Close = 0 WS frames)
  await gotoConnected("/js-commands");
  const wsCountBeforeOpen = routeRawWsEvents.length;
  await page.locator("#open-drawer").click();
  await page.locator('#drawer[aria-expanded="true"]').waitFor({ state: "visible", timeout: 5_000 });
  assert.equal(
    routeRawWsEvents.length,
    wsCountBeforeOpen,
    "#open-drawer is client-only JS command and must emit 0 WebSocket frames"
  );

  await page.locator("#save-drawer").click();
  await page.locator("#saved-label", { hasText: "saved:instant" }).waitFor({ timeout: 5_000 });

  const wsCountBeforeClose = routeRawWsEvents.length;
  await page.locator("#close-drawer").click();
  await page.locator('#drawer[aria-expanded="false"]').waitFor({ state: "hidden", timeout: 5_000 });
  assert.equal(
    routeRawWsEvents.length,
    wsCountBeforeClose,
    "#close-drawer is client-only JS command and must emit 0 WebSocket frames"
  );
  {
    const events = normalizeRouteEvents("gallery.js-commands");
    const { reply } = assertInitialJoinAndReply(events, "gallery.js-commands");
    const saveEvt = expectFrameInOrder(
      events,
      "js-commands save-drawer event",
      (f) =>
        isTextEvent(f, "client-to-server", "event") &&
        f.payload[4]?.type === "click" &&
        f.payload[4]?.event === "save-drawer" &&
        f.payload[4]?.value?.mode === "instant" &&
        f.payload[4]?.value?.value === "",
      reply.index + 1
    );
    expectFrameInOrder(
      events,
      "js-commands save-drawer reply diff",
      (f) =>
        isTextEvent(f, "server-to-client", "phx_reply") &&
        f.payload[1] === saveEvt.frame.payload[1] &&
        jsonContains(f.payload[4]?.response?.diff, "saved:instant"),
      saveEvt.index + 1
    );
  }

  // 9. /hooks (Ping server from hook + Push server event)
  await gotoConnected("/hooks");
  await page.locator("#hook-ping-btn").click();
  await page.locator("#ping-count", { hasText: "Pings: 1" }).waitFor({ timeout: 5_000 });
  await page.locator("#hook-reply", { hasText: "Reply: pong:1" }).waitFor({ timeout: 5_000 });
  await page.getByRole("button", { name: "Push server event" }).click();
  await page
    .locator("#hook-notification", { hasText: "Server event delivered" })
    .waitFor({ timeout: 5_000 });
  {
    const events = normalizeRouteEvents("gallery.hooks");
    const { reply } = assertInitialJoinAndReply(events, "gallery.hooks");
    const pingEvt = expectFrameInOrder(
      events,
      "hooks hook-ping event",
      (f) =>
        isTextEvent(f, "client-to-server", "event") &&
        f.payload[4]?.type === "hook" &&
        f.payload[4]?.event === "hook-ping" &&
        f.payload[4]?.value?.count === 1,
      reply.index + 1
    );
    const pingReply = expectFrameInOrder(
      events,
      "hooks hook-ping phx_reply with diff.r",
      (f) =>
        isTextEvent(f, "server-to-client", "phx_reply") &&
        f.payload[1] === pingEvt.frame.payload[1],
      pingEvt.index + 1
    );
    assert.deepEqual(
      pingReply.frame.payload[4]?.response?.diff?.r,
      { ack: "pong:1" },
      "Expected diff.r to equal { ack: 'pong:1' }"
    );
    const notifyEvt = expectFrameInOrder(
      events,
      "hooks notify-client event",
      (f) =>
        isTextEvent(f, "client-to-server", "event") &&
        f.payload[4]?.type === "click" &&
        f.payload[4]?.event === "notify-client",
      pingReply.index + 1
    );
    expectFrameInOrder(
      events,
      "hooks notify-client phx_reply with diff.e server-notify",
      (f) =>
        isTextEvent(f, "server-to-client", "phx_reply") &&
        f.payload[1] === notifyEvt.frame.payload[1] &&
        jsonContains(f.payload[4]?.response?.diff?.e, "server-notify"),
      notifyEvt.index + 1
    );
  }

  // 10. /uploads (validate -> allow_upload -> lvu:0 join -> binary V2 chunk -> progress 100 -> save)
  const uploadPayload = Buffer.from("Hello upload", "utf8");
  const expectedUploadSha256 = createHash("sha256").update(uploadPayload).digest("hex");
  await gotoConnected("/uploads");
  await page.locator('#tsx-upload-form input[type="file"]').setInputFiles({
    name: "hello.txt",
    mimeType: "text/plain",
    buffer: uploadPayload,
  });
  await page.locator('#selected-files progress[value="100"]').waitFor({ state: "attached", timeout: 5_000 });
  await page.getByRole("button", { name: "Save Uploads" }).click();
  await page.locator("#saved-uploads li", { hasText: "hello.txt (12 bytes)" }).waitFor({ timeout: 5_000 });
  {
    const events = normalizeRouteEvents("gallery.uploads");
    const { reply } = assertInitialJoinAndReply(events, "gallery.uploads");
    const validateEvt = expectFrameInOrder(
      events,
      "uploads validate form event",
      (f) =>
        isTextEvent(f, "client-to-server", "event") &&
        f.payload[4]?.type === "form" &&
        f.payload[4]?.event === "validate",
      reply.index + 1
    );
    const allowUpload = expectFrameInOrder(
      events,
      "uploads allow_upload frame",
      (f) => isTextEvent(f, "client-to-server", "allow_upload"),
      validateEvt.index + 1
    );
    assert.deepEqual(allowUpload.frame.payload[4], {
      entries: [
        {
          last_modified: 0,
          name: "hello.txt",
          ref: "0",
          relative_path: "",
          size: 12,
          type: "text/plain",
        },
      ],
      ref: "VIEW_2",
    });
    const allowReply = expectFrameInOrder(
      events,
      "uploads allow_upload phx_reply",
      (f) =>
        isTextEvent(f, "server-to-client", "phx_reply") &&
        f.payload[1] === allowUpload.frame.payload[1] &&
        f.payload[4]?.status === "ok" &&
        f.payload[4]?.response?.config !== undefined &&
        f.payload[4]?.response?.entries?.["0"] === "UPLOAD_TOKEN_1" &&
        f.payload[4]?.response?.ref === "VIEW_2",
      allowUpload.index + 1
    );
    assert.deepEqual(allowReply.frame.payload[4].response.errors, {});

    const lvuJoin = expectFrameInOrder(
      events,
      "uploads lvu:0 phx_join",
      (f) =>
        isTextEvent(f, "client-to-server", "phx_join") &&
        f.payload[2] === "lvu:0" &&
        f.payload[4]?.token === "UPLOAD_TOKEN_1",
      allowReply.index + 1
    );
    const lvuJoinReply = expectFrameInOrder(
      events,
      "uploads lvu:0 phx_reply",
      (f) =>
        isTextEvent(f, "server-to-client", "phx_reply") &&
        f.payload[2] === "lvu:0" &&
        f.payload[1] === lvuJoin.frame.payload[1] &&
        f.payload[4]?.status === "ok",
      lvuJoin.index + 1
    );
    const chunkFrame = expectFrameInOrder(
      events,
      "uploads binary V2 chunk frame",
      (f) =>
        f.direction === "client-to-server" &&
        f.encoding === "binary" &&
        f.topic === "lvu:0" &&
        f.event === "chunk" &&
        f.payloadLength === 12 &&
        f.payloadSha256 === expectedUploadSha256,
      lvuJoinReply.index + 1
    );
    const chunkReply = expectFrameInOrder(
      events,
      "uploads lvu:0 chunk phx_reply",
      (f) =>
        isTextEvent(f, "server-to-client", "phx_reply") &&
        f.payload[2] === "lvu:0" &&
        f.payload[1] === chunkFrame.frame.msgRef &&
        f.payload[4]?.status === "ok",
      chunkFrame.index + 1
    );
    const progressEvt = expectFrameInOrder(
      events,
      "uploads progress 100 frame",
      (f) => isTextEvent(f, "client-to-server", "progress"),
      chunkReply.index + 1
    );
    assert.deepEqual(progressEvt.frame.payload[4], {
      entry_ref: "0",
      event: null,
      progress: 100,
      ref: "VIEW_2",
    });
    const progressReply = expectFrameInOrder(
      events,
      "uploads progress phx_reply diff",
      (f) =>
        isTextEvent(f, "server-to-client", "phx_reply") &&
        f.payload[1] === progressEvt.frame.payload[1] &&
        f.payload[4]?.response?.diff !== undefined,
      progressEvt.index + 1
    );
    const saveEvt = expectFrameInOrder(
      events,
      "uploads save form event",
      (f) =>
        isTextEvent(f, "client-to-server", "event") &&
        f.payload[4]?.type === "form" &&
        f.payload[4]?.event === "save",
      progressReply.index + 1
    );
    expectFrameInOrder(
      events,
      "uploads save phx_reply diff",
      (f) =>
        isTextEvent(f, "server-to-client", "phx_reply") &&
        f.payload[1] === saveEvt.frame.payload[1] &&
        jsonContains(f.payload[4]?.response?.diff, "hello.txt (12 bytes)"),
      saveEvt.index + 1
    );
  }

  // 11. /pubsub (Send Self + Broadcast)
  await gotoConnected("/pubsub");
  await page.locator("#sub-status", { hasText: "Subscribed" }).waitFor({ timeout: 5_000 });
  await page.locator("#ping-self").click();
  await page.locator("#messages li", { hasText: "[self] Local self notification" }).waitFor({ timeout: 5_000 });
  await page.locator("#broadcast-btn").click();
  await page.locator("#messages li", { hasText: "[room] Hello everyone" }).waitFor({ timeout: 5_000 });
  {
    const events = normalizeRouteEvents("gallery.pubsub");
    const { reply } = assertInitialJoinAndReply(events, "gallery.pubsub");
    const pingSelf = expectFrameInOrder(
      events,
      "pubsub ping-self event",
      (f) =>
        isTextEvent(f, "client-to-server", "event") &&
        f.payload[4]?.type === "click" &&
        f.payload[4]?.event === "ping-self",
      reply.index + 1
    );
    expectFrameInOrder(
      events,
      "pubsub ping-self phx_reply",
      (f) =>
        isTextEvent(f, "server-to-client", "phx_reply") &&
        f.payload[1] === pingSelf.frame.payload[1],
      pingSelf.index + 1
    );
    const selfDiff = expectFrameInOrder(
      events,
      "pubsub self server diff",
      (f) =>
        isTextEvent(f, "server-to-client", "diff") &&
        jsonContains(f.payload[4], "[self] Local self notification"),
      pingSelf.index + 1
    );
    const broadcast = expectFrameInOrder(
      events,
      "pubsub broadcast event",
      (f) =>
        isTextEvent(f, "client-to-server", "event") &&
        f.payload[4]?.type === "click" &&
        f.payload[4]?.event === "broadcast",
      selfDiff.index + 1
    );
    expectFrameInOrder(
      events,
      "pubsub broadcast phx_reply",
      (f) =>
        isTextEvent(f, "server-to-client", "phx_reply") &&
        f.payload[1] === broadcast.frame.payload[1],
      broadcast.index + 1
    );
    expectFrameInOrder(
      events,
      "pubsub broadcast server diff",
      (f) =>
        isTextEvent(f, "server-to-client", "diff") &&
        jsonContains(f.payload[4], "[room] Hello everyone"),
      broadcast.index + 1
    );
  }

  // 12. /static-tracking (stale asset + reconnect -> reload banner -> latest asset + reconnect -> ok)
  await gotoConnected("/static-tracking");
  await page.locator("#assets-ok", { hasText: "Assets are up to date." }).waitFor({ timeout: 5_000 });
  await page.locator("#stage-stale-btn").click();
  await page.locator('#demo-tracked-css[href="/assets/demo-theme-v1.css"]').waitFor({ state: "attached", timeout: 5_000 });
  await page.locator("#reconnect-btn").click();
  await page.locator("#reload-banner", { hasText: "A new version of the app was deployed" }).waitFor({ timeout: 5_000 });
  await page.locator("#mounts", { hasText: "Reconnect count: 1" }).waitFor({ timeout: 5_000 });
  await page.locator("#stage-latest-btn").click();
  await page.locator('#demo-tracked-css[href="/assets/demo-theme-v2.css"]').waitFor({ state: "attached", timeout: 5_000 });
  await page.locator("#reconnect-btn").click();
  await page.locator("#assets-ok", { hasText: "Assets are up to date." }).waitFor({ timeout: 5_000 });
  await page.locator("#mounts", { hasText: "Reconnect count: 2" }).waitFor({ timeout: 5_000 });
  {
    const events = normalizeRouteEvents("gallery.static-tracking");
    const { join: join0, reply: reply0 } = assertInitialJoinAndReply(events, "gallery.static-tracking");
    assert.ok(
      join0.frame.payload[4]?.params?._track_static?.includes("http://HOST:PORT/assets/demo-theme-v2.css"),
      "Initial /static-tracking phx_join must track demo-theme-v2.css"
    );
    const stageStalePatch = expectFrameInOrder(
      events,
      "static-tracking live_patch to stale",
      (f) =>
        isTextEvent(f, "server-to-client", "live_patch") &&
        f.payload[4]?.to === "/static-tracking?asset=stale",
      reply0.index + 1
    );
    const trigger1Reply = expectFrameInOrder(
      events,
      "static-tracking trigger-reconnect diff.e #1",
      (f) =>
        isTextEvent(f, "server-to-client", "phx_reply") &&
        jsonContains(f.payload[4]?.response?.diff?.e, "trigger-reconnect"),
      stageStalePatch.index + 1
    );
    const close1 = expectFrameInOrder(events, "static-tracking close #1", (f) => f.type === "close", trigger1Reply.index + 1);
    const open1 = expectFrameInOrder(events, "static-tracking open #1", (f) => f.type === "open", close1.index + 1);
    const join1 = expectFrameInOrder(
      events,
      "static-tracking reconnect #1 phx_join (_mounts: 1, demo-theme-v1.css)",
      (f) =>
        isTextEvent(f, "client-to-server", "phx_join") &&
        f.payload[4]?.params?._mounts === 1 &&
        f.payload[4]?.params?._track_static?.includes("http://HOST:PORT/assets/demo-theme-v1.css"),
      open1.index + 1
    );
    const reply1 = expectFrameInOrder(
      events,
      "static-tracking reconnect #1 phx_reply rendered",
      (f) =>
        isTextEvent(f, "server-to-client", "phx_reply") &&
        f.payload[1] === join1.frame.payload[1] &&
        f.payload[4]?.response?.rendered !== undefined,
      join1.index + 1
    );
    const stageLatestPatch = expectFrameInOrder(
      events,
      "static-tracking live_patch to latest",
      (f) =>
        isTextEvent(f, "server-to-client", "live_patch") &&
        f.payload[4]?.to === "/static-tracking?asset=latest",
      reply1.index + 1
    );
    const trigger2Reply = expectFrameInOrder(
      events,
      "static-tracking trigger-reconnect diff.e #2",
      (f) =>
        isTextEvent(f, "server-to-client", "phx_reply") &&
        jsonContains(f.payload[4]?.response?.diff?.e, "trigger-reconnect"),
      stageLatestPatch.index + 1
    );
    const close2 = expectFrameInOrder(events, "static-tracking close #2", (f) => f.type === "close", trigger2Reply.index + 1);
    const open2 = expectFrameInOrder(events, "static-tracking open #2", (f) => f.type === "open", close2.index + 1);
    const join2 = expectFrameInOrder(
      events,
      "static-tracking reconnect #2 phx_join (_mounts: 2, demo-theme-v2.css)",
      (f) =>
        isTextEvent(f, "client-to-server", "phx_join") &&
        f.payload[4]?.params?._mounts === 2 &&
        f.payload[4]?.params?._track_static?.includes("http://HOST:PORT/assets/demo-theme-v2.css"),
      open2.index + 1
    );
    expectFrameInOrder(
      events,
      "static-tracking reconnect #2 phx_reply rendered",
      (f) =>
        isTextEvent(f, "server-to-client", "phx_reply") &&
        f.payload[1] === join2.frame.payload[1] &&
        f.payload[4]?.response?.rendered !== undefined,
      join2.index + 1
    );
  }

  // 13. /router-layouts/:section/:slug
  await gotoConnected("/router-layouts/guides/quickstart?mode=compact");
  await page.locator("#shell-section", { hasText: "guides" }).waitFor({ timeout: 5_000 });
  await page.locator("#route-summary", { hasText: "guides/quickstart (compact)" }).waitFor({ timeout: 5_000 });
  await page.locator("#link-layouts").click();
  await page.locator("#shell-section", { hasText: "reference" }).waitFor({ timeout: 5_000 });
  await page.locator("#route-summary", { hasText: "reference/layouts (expanded)" }).waitFor({ timeout: 5_000 });
  await page.locator("#jump-router-btn").click();
  await page.locator("#route-summary", { hasText: "reference/router (compact)" }).waitFor({ timeout: 5_000 });
  {
    const events = normalizeRouteEvents("gallery.router-layouts");
    const { reply } = assertInitialJoinAndReply(events, "gallery.router-layouts");
    const clientPatch = expectFrameInOrder(
      events,
      "router-layouts client live_patch",
      (f) =>
        isTextEvent(f, "client-to-server", "live_patch") &&
        f.payload[4]?.url === "http://HOST:PORT/router-layouts/reference/layouts?mode=expanded",
      reply.index + 1
    );
    const clientPatchReply = expectFrameInOrder(
      events,
      "router-layouts client live_patch reply diff",
      (f) =>
        isTextEvent(f, "server-to-client", "phx_reply") &&
        f.payload[1] === clientPatch.frame.payload[1] &&
        f.payload[4]?.response?.diff !== undefined,
      clientPatch.index + 1
    );
    const jumpEvt = expectFrameInOrder(
      events,
      "router-layouts jump-router event",
      (f) =>
        isTextEvent(f, "client-to-server", "event") &&
        f.payload[4]?.type === "click" &&
        f.payload[4]?.event === "jump-router",
      clientPatchReply.index + 1
    );
    expectFrameInOrder(
      events,
      "router-layouts server live_patch",
      (f) =>
        isTextEvent(f, "server-to-client", "live_patch") &&
        f.payload[4]?.kind === "push" &&
        f.payload[4]?.to === "/router-layouts/reference/router?mode=compact",
      jumpEvt.index + 1
    );
    expectFrameInOrder(
      events,
      "router-layouts jump-router reply diff",
      (f) =>
        isTextEvent(f, "server-to-client", "phx_reply") &&
        f.payload[1] === jumpEvt.frame.payload[1] &&
        f.payload[4]?.response?.diff !== undefined,
      jumpEvt.index + 1
    );
  }

  // Final global runtime hygiene check across the entire smoke run
  assert.deepEqual(allConsoleErrors, [], "Unexpected console.error messages");
  assert.deepEqual(allPageErrors, [], "Unexpected pageerror messages");
  assert.deepEqual(allFailedRequests, [], "Unexpected failed requests");
  assert.deepEqual(allWsErrors, [], "Unexpected WebSocket errors");
  assertRuntimeHygiene(
    {
      consoleErrors: allConsoleErrors,
      protocolWarnings: allProtocolWarnings,
      pageErrors: allPageErrors,
      requestFailures: allFailedRequests,
      socketErrors: allWsErrors,
      unexpectedSocketCloses: 0,
      webSocketEvents: allRawWsEvents,
    },
    "gallery.all",
    { targetLabel: "ExamplesGallery" }
  );

  console.log(
    `Playwright smoke suite passed across gallery index + all 13/13 interactive TSX routes with full normalized WebSocket wire assertions (${allRawWsEvents.length} WS events verified, zero errors).`
  );
} finally {
  await browser.close();
  await server.close();
}
