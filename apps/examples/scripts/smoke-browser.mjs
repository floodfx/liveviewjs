import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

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

const { startGalleryServer } = await import(pathToFileURL(serverBundle).href);
const playwrightMod = await loadPlaywright();
const chromium = playwrightMod.chromium ?? playwrightMod.default?.chromium;
assert.ok(chromium, "Playwright chromium launcher must be available");

const server = await startGalleryServer({ port: 0, hostname: "127.0.0.1" });
const browser = await chromium.launch({ headless: true });

const consoleErrors = [];
const pageErrors = [];
const failedRequests = [];
const wsErrors = [];

try {
  const context = await browser.newContext();
  const page = await context.newPage();

  page.on("console", (msg) => {
    if (msg.type() === "error") {
      consoleErrors.push(msg.text());
    }
  });
  page.on("pageerror", (err) => {
    pageErrors.push(String(err));
  });
  page.on("requestfailed", (req) => {
    failedRequests.push(`${req.method()} ${req.url()} (${req.failure()?.errorText ?? "failed"})`);
  });
  const wsSentFrames = [];
  const wsReceivedFrames = [];

  page.on("websocket", (ws) => {
    ws.on("socketerror", (err) => {
      wsErrors.push(String(err));
    });
    ws.on("framesent", ({ payload }) => {
      wsSentFrames.push(String(payload));
    });
    ws.on("framereceived", ({ payload }) => {
      wsReceivedFrames.push(String(payload));
    });
  });

  async function gotoConnected(path) {
    await page.goto(`${server.url}${path}`, { waitUntil: "domcontentloaded" });
    await page.locator("[data-phx-main].phx-connected").waitFor({ state: "attached", timeout: 10_000 });
  }

  // 1. Gallery Index
  await gotoConnected("/");
  const cardCount = await page.locator(".gallery-card").count();
  assert.equal(cardCount, 13, "Gallery index should render all 13 TSX demo cards");

  // 2. Counter (with WebSocket frame, layout separation, and wire inspector assertions)
  await gotoConnected("/counter");
  const sentBeforeCounter = wsSentFrames.length;
  const recvBeforeCounter = wsReceivedFrames.length;
  let counterNavigations = 0;
  const onFrameNav = (frame) => {
    if (frame === page.mainFrame()) counterNavigations += 1;
  };
  page.on("framenavigated", onFrameNav);

  await page.getByRole("button", { name: "+1" }).click();
  await page.locator("#count", { hasText: "1" }).waitFor({ timeout: 5_000 });
  await page.getByRole("button", { name: "+5" }).click();
  await page.locator("#count", { hasText: "6" }).waitFor({ timeout: 5_000 });
  page.off("framenavigated", onFrameNav);

  assert.equal(counterNavigations, 0, "Counter clicks must not trigger full-page reloads");

  const counterSent = wsSentFrames.slice(sentBeforeCounter);
  const counterRecv = wsReceivedFrames.slice(recvBeforeCounter);
  assert.ok(
    counterSent.some((frame) => frame.includes('"event"') && frame.includes('"step"')),
    "Expected real WebSocket 'event' frame for 'step' on /counter"
  );
  assert.ok(
    counterRecv.some((frame) => frame.includes('"phx_reply"') && frame.includes('"6"')),
    "Expected WebSocket 'phx_reply' diff frame updating count to 6"
  );
  assert.ok(
    counterRecv.some((frame) => frame.includes('"diff"') && frame.includes('"synced"')),
    "Expected WebSocket 'diff' frame pushing status 'synced'"
  );

  // Assert computed CSS layout keeps .badge and #count cleanly stacked (never inline-jammed)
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

  // Assert Live WebSocket Wire Inspector is visible and counting frames
  await page.locator("#ws-wire-inspector").waitFor({ state: "visible", timeout: 5_000 });
  const inspectorCountText = await page.locator("#ws-frame-count").textContent();
  assert.ok(
    Number(inspectorCountText) >= 4,
    `Expected #ws-frame-count >= 4, got ${inspectorCountText}`
  );

  // 3. Stateful LiveComponents
  await gotoConnected("/components");
  await page.locator("#card-alpha button", { hasText: "Bump" }).click();
  await page.locator("#clicks-alpha", { hasText: "1" }).waitFor({ timeout: 5_000 });
  await page.locator("#card-alpha button", { hasText: "Notify Parent" }).click();
  await page.locator("#note-beta", { hasText: "synced:alpha:1" }).waitFor({ timeout: 5_000 });

  // 4. Form Validation & Submit
  await gotoConnected("/forms");
  await page.locator('input[name="contact[name]"]').fill("Grace Hopper");
  await page.locator('input[name="contact[email]"]').fill("grace@example.com");
  await page.getByRole("button", { name: "Save Contact" }).click();
  await page
    .locator("#saved-contact", { hasText: "Saved: Grace Hopper (grace@example.com)" })
    .waitFor({ timeout: 5_000 });

  // 5. Streams
  await gotoConnected("/streams");
  await page.getByRole("button", { name: "Prepend event" }).click();
  await page.locator("#events li", { hasText: "Event #3 (top)" }).waitFor({ timeout: 5_000 });

  // 6. Async Operations & <AsyncResult>
  await gotoConnected("/async");
  await page.locator("#profile-panel", { hasText: "Ada Lovelace" }).waitFor({ timeout: 5_000 });
  await page.getByRole("button", { name: "Run audit" }).click();
  await page.locator("#audit-status", { hasText: "complete:passed" }).waitFor({ timeout: 5_000 });

  // 7. Client JS Commands
  await gotoConnected("/js-commands");
  await page.locator("#open-drawer").click();
  await page.locator('#drawer[aria-expanded="true"]').waitFor({ state: "visible", timeout: 5_000 });
  await page.locator("#save-drawer").click();
  await page.locator("#saved-label", { hasText: "saved:instant" }).waitFor({ timeout: 5_000 });

  // 8. Client Hooks
  await gotoConnected("/hooks");
  await page.getByRole("button", { name: "Push server event" }).click();
  await page
    .locator("#hook-notification", { hasText: "Server event delivered" })
    .waitFor({ timeout: 5_000 });

  // 9. Typed Routing & Cascading Layouts
  await gotoConnected("/router-layouts/guides/quickstart?mode=compact");
  await page.locator("#shell-section", { hasText: "guides" }).waitFor({ timeout: 5_000 });
  await page.locator("#route-summary", { hasText: "guides/quickstart (compact)" }).waitFor({ timeout: 5_000 });
  await page.locator("#link-layouts").click();
  await page.locator("#shell-section", { hasText: "reference" }).waitFor({ timeout: 5_000 });
  await page.locator("#route-summary", { hasText: "reference/layouts (expanded)" }).waitFor({ timeout: 5_000 });
  await page.locator("#jump-router-btn").click();
  await page.locator("#route-summary", { hasText: "reference/router (compact)" }).waitFor({ timeout: 5_000 });

  assert.deepEqual(consoleErrors, [], `Unexpected console.error messages: ${consoleErrors.join("; ")}`);
  assert.deepEqual(pageErrors, [], `Unexpected pageerror exceptions: ${pageErrors.join("; ")}`);
  assert.deepEqual(failedRequests, [], `Unexpected failed requests: ${failedRequests.join("; ")}`);
  assert.deepEqual(wsErrors, [], `Unexpected WebSocket errors: ${wsErrors.join("; ")}`);

  console.log("Playwright smoke suite passed across gallery index + 8 interactive TSX routes with zero errors.");
} finally {
  await browser.close();
  await server.close();
}
