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

  // 0. Gallery Index
  await gotoConnected("/");
  const cardCount = await page.locator(".gallery-card").count();
  assert.equal(cardCount, 13, "Gallery index should render all 13 TSX demo cards");

  // 1. /counter (WS frames + zero full-page reloads + layout separation)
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

  // 2. /checklist
  await gotoConnected("/checklist");
  await page.locator("#item-2").click();
  await page.locator("#tsx-checklist li.done", { hasText: "Enable jsxImportSource: liveviewjs" }).waitFor({ timeout: 5_000 });
  await page.getByRole("button", { name: "Toggle summary" }).click();
  await page.locator("#summary", { hasText: "Completed 2 of 2" }).waitFor({ timeout: 5_000 });

  // 3. /components
  await gotoConnected("/components");
  await page.locator("#card-alpha button", { hasText: "Bump" }).click();
  await page.locator("#clicks-alpha", { hasText: "1" }).waitFor({ timeout: 5_000 });
  await page.locator("#card-alpha button", { hasText: "Notify Parent" }).click();
  await page.locator("#note-beta", { hasText: "synced:alpha:1" }).waitFor({ timeout: 5_000 });

  // 4. /forms (validation error + valid submit)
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

  // 6. /streams (Prepend event + Delete)
  await gotoConnected("/streams");
  await page.getByRole("button", { name: "Prepend event" }).click();
  const prependedItem = page.locator("#events li", { hasText: "Event #3 (top)" });
  await prependedItem.waitFor({ timeout: 5_000 });
  await prependedItem.getByRole("button", { name: "Delete" }).click();
  await prependedItem.waitFor({ state: "detached", timeout: 5_000 });

  // 7. /async
  await gotoConnected("/async");
  await page.locator("#profile-panel", { hasText: "Ada Lovelace" }).waitFor({ timeout: 5_000 });
  await page.getByRole("button", { name: "Run audit" }).click();
  await page.locator("#audit-status", { hasText: "complete:passed" }).waitFor({ timeout: 5_000 });

  // 8. /js-commands (Open drawer + Save + Close)
  await gotoConnected("/js-commands");
  await page.locator("#open-drawer").click();
  await page.locator('#drawer[aria-expanded="true"]').waitFor({ state: "visible", timeout: 5_000 });
  await page.locator("#save-drawer").click();
  await page.locator("#saved-label", { hasText: "saved:instant" }).waitFor({ timeout: 5_000 });
  await page.locator("#close-drawer").click();
  await page.locator('#drawer[aria-expanded="false"]').waitFor({ state: "hidden", timeout: 5_000 });

  // 9. /hooks (Ping server from hook + Push server event)
  await gotoConnected("/hooks");
  await page.locator("#hook-ping-btn").click();
  await page.locator("#ping-count", { hasText: "Pings: 1" }).waitFor({ timeout: 5_000 });
  await page.locator("#hook-reply", { hasText: "Reply: pong:1" }).waitFor({ timeout: 5_000 });
  await page.getByRole("button", { name: "Push server event" }).click();
  await page
    .locator("#hook-notification", { hasText: "Server event delivered" })
    .waitFor({ timeout: 5_000 });

  // 10. /uploads (setInputFiles .txt -> auto-upload -> Save Uploads -> summary)
  await gotoConnected("/uploads");
  await page.locator('#tsx-upload-form input[type="file"]').setInputFiles({
    name: "hello.txt",
    mimeType: "text/plain",
    buffer: Buffer.from("Hello upload", "utf8"),
  });
  await page.locator('#selected-files progress[value="100"]').waitFor({ state: "attached", timeout: 5_000 });
  await page.getByRole("button", { name: "Save Uploads" }).click();
  await page.locator("#saved-uploads li", { hasText: "hello.txt (12 bytes)" }).waitFor({ timeout: 5_000 });

  // 11. /pubsub (Send Self + Broadcast)
  await gotoConnected("/pubsub");
  await page.locator("#sub-status", { hasText: "Subscribed" }).waitFor({ timeout: 5_000 });
  await page.locator("#ping-self").click();
  await page.locator("#messages li", { hasText: "[self] Local self notification" }).waitFor({ timeout: 5_000 });
  await page.locator("#broadcast-btn").click();
  await page.locator("#messages li", { hasText: "[room] Hello everyone" }).waitFor({ timeout: 5_000 });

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

  // 13. /router-layouts/:section/:slug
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

  console.log("Playwright smoke suite passed across gallery index + all 13/13 interactive TSX routes with zero errors.");
} finally {
  await browser.close();
  await server.close();
}
