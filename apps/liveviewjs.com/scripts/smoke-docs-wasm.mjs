import assert from "node:assert/strict";
import { createReadStream, existsSync, statSync } from "node:fs";
import http from "node:http";
import { dirname, extname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const scriptsDir = dirname(fileURLToPath(import.meta.url));
const siteRoot = resolve(scriptsDir, "..");
const repoRoot = resolve(siteRoot, "../..");
const buildDir = resolve(siteRoot, "build");

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".wasm": "application/wasm",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".gif": "image/gif",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".ttf": "font/ttf",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".txt": "text/plain; charset=utf-8",
  ".md": "text/markdown; charset=utf-8",
  ".xml": "application/xml; charset=utf-8",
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

function resolveStaticFile(rootDir, pathname) {
  const relPath = decodeURIComponent(pathname).replace(/^\/+/, "");
  const baseTarget = resolve(rootDir, relPath);
  if (!baseTarget.startsWith(rootDir)) {
    return { status: 403, file: null };
  }

  const candidates = [
    baseTarget,
    join(baseTarget, "index.html"),
    `${baseTarget}.html`,
  ];

  for (const candidate of candidates) {
    if (existsSync(candidate) && statSync(candidate).isFile()) {
      return { status: 200, file: candidate };
    }
  }

  return { status: 404, file: null };
}

async function startStaticDocsServer(rootDir) {
  assert.ok(
    existsSync(resolve(rootDir, "index.html")),
    `Docusaurus production build not found at ${rootDir}. Run "npm --prefix apps/liveviewjs.com run build" first.`
  );

  const server = http.createServer((req, res) => {
    const url = new URL(req.url ?? "/", "http://127.0.0.1");
    const resolved = resolveStaticFile(rootDir, url.pathname);
    if (resolved.status === 403) {
      res.writeHead(403, { "content-type": "text/plain; charset=utf-8" });
      res.end("Forbidden");
      return;
    }
    if (resolved.status !== 200 || !resolved.file) {
      res.writeHead(404, { "content-type": "text/plain; charset=utf-8" });
      res.end("Not Found");
      return;
    }

    const contentType = MIME_TYPES[extname(resolved.file)] ?? "application/octet-stream";
    res.writeHead(200, { "content-type": contentType, "cache-control": "public, max-age=0" });
    createReadStream(resolved.file).pipe(res);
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

const server = await startStaticDocsServer(buildDir);
const playwrightMod = await loadPlaywright();
const chromium = playwrightMod.chromium ?? playwrightMod.default?.chromium;
assert.ok(chromium, "Playwright chromium launcher must be available");

const browser = await chromium.launch({ headless: true });

const consoleErrors = [];
const pageErrors = [];
const failedRequests = [];

try {
  const context = await browser.newContext();
  const page = await context.newPage();

  // Keep smoke test deterministic and offline-safe by fulfilling third-party gtag beacons locally
  await context.route(/^https:\/\/(www\.)?(googletagmanager|google-analytics)\.com\//, (route) =>
    route.fulfill({ status: 204, body: "" })
  );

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

  // 1. /docs/overview/introduction -> embedded /examples/counter iframe + TSX Source toggle
  await page.goto(`${server.url}/docs/overview/introduction`, { waitUntil: "domcontentloaded" });
  const counterIframeEl = page.locator('iframe[src*="/examples/counter"]');
  await counterIframeEl.waitFor({ state: "visible", timeout: 10_000 });
  await counterIframeEl.scrollIntoViewIfNeeded();

  const counterFrame = page.frameLocator('iframe[src*="/examples/counter"]');
  await counterFrame.locator("[data-phx-main].phx-connected").waitFor({ state: "attached", timeout: 15_000 });
  await counterFrame.getByRole("button", { name: "+1" }).click();
  await counterFrame.locator("#count", { hasText: "1" }).waitFor({ timeout: 5_000 });

  await counterFrame.locator("#tab-tsx-source").click();
  await counterFrame.locator("#tsx-source-panel").waitFor({ state: "visible", timeout: 5_000 });
  const counterSource = await counterFrame.locator("#tsx-source-panel code").textContent();
  assert.ok(counterSource && counterSource.includes("createLiveView"), "Counter TSX Source tab must render createLiveView source");

  await counterFrame.locator("#tab-live-demo").click();
  await counterFrame.locator("#count", { hasText: "1" }).waitFor({ state: "visible", timeout: 5_000 });

  // 2. /docs/file-upload/overview -> embedded /examples/uploads iframe + SQLite WASM persistence
  await page.goto(`${server.url}/docs/file-upload/overview`, { waitUntil: "domcontentloaded" });
  const uploadsIframeEl = page.locator('iframe[src*="/examples/uploads"]');
  await uploadsIframeEl.waitFor({ state: "visible", timeout: 10_000 });
  await uploadsIframeEl.scrollIntoViewIfNeeded();

  const uploadsFrame = page.frameLocator('iframe[src*="/examples/uploads"]');
  await uploadsFrame.locator("[data-phx-main].phx-connected").waitFor({ state: "attached", timeout: 15_000 });
  const storageBackend = (await uploadsFrame.locator("#uploads-storage-backend").textContent())?.trim() ?? "";
  assert.ok(
    storageBackend.includes("SQLite WASM"),
    `Expected #uploads-storage-backend to contain "SQLite WASM", got "${storageBackend}"`
  );

  await uploadsFrame.locator("#reset-uploads-btn").click();
  await uploadsFrame.locator("#saved-uploads li").waitFor({ state: "detached", timeout: 5_000 });

  const docTestPayload = Buffer.from("Hello from LiveViewJS interactive docs!", "utf8");
  await uploadsFrame.locator('#tsx-upload-form input[type="file"]').setInputFiles([
    { name: "doc-test.txt", mimeType: "text/plain", buffer: docTestPayload },
  ]);
  await uploadsFrame
    .locator('#selected-files progress[value="100"]')
    .waitFor({ state: "visible", timeout: 10_000 });
  await uploadsFrame.getByRole("button", { name: "Save Uploads" }).click();
  await uploadsFrame
    .locator("#saved-uploads li", { hasText: `doc-test.txt (${docTestPayload.byteLength} bytes)` })
    .waitFor({ state: "visible", timeout: 10_000 });

  // 3. Top navbar "Examples" link -> same-tab navigation to /examples/ with flagship showcases + pattern library cards
  const examplesNavLink = page.locator("nav.navbar a", { hasText: "Examples" }).first();
  await examplesNavLink.waitFor({ state: "visible", timeout: 5_000 });
  await examplesNavLink.click();
  await page.waitForURL("**/examples/**", { timeout: 10_000 });
  await page.locator("[data-phx-main].phx-connected").waitFor({ state: "attached", timeout: 15_000 });
  const showcaseCount = await page.locator(".gallery-showcase-card").count();
  assert.equal(showcaseCount, 7, `Expected 7 flagship showcase cards on /examples/, found ${showcaseCount}`);
  const cardCount = await page.locator(".gallery-card").count();
  assert.equal(cardCount, 20, `Expected 20 pattern library cards on /examples/, found ${cardCount}`);

  // 4. Zero runtime errors across the entire docs + embedded iframe + gallery flow
  assert.deepEqual(consoleErrors, [], "Unexpected console.error messages in built docs smoke test");
  assert.deepEqual(pageErrors, [], "Unexpected pageerror messages in built docs smoke test");
  assert.deepEqual(failedRequests, [], "Unexpected failed requests in built docs smoke test");

  console.log(
    `Built docs + embedded WASM iframe smoke test passed (/docs/overview/introduction counter + TSX Source, /docs/file-upload/overview ${storageBackend} upload persistence, navbar Examples -> ${showcaseCount} showcase + ${cardCount} pattern cards, zero errors).`
  );
} finally {
  await browser.close();
  await server.close();
}
