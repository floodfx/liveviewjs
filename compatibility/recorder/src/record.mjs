import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium, firefox, webkit } from "playwright";
import {
  assertBrowserOutcomesMatch,
  assertFixtureMatches,
  assertProtocolLifecycleMatches,
  assertRuntimeHygiene,
} from "./compare.mjs";
import { binaryRecord, normalizeTrace } from "./normalize.mjs";

const recorderRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const repositoryRoot = resolve(recorderRoot, "../..");
const phoenixRoot = resolve(repositoryRoot, "compatibility/phoenix");
const liveViewJsRoot = resolve(repositoryRoot, "compatibility/liveviewjs");
const rawRoot = resolve(repositoryRoot, "compatibility/artifacts/raw");
const fixtureRoot = resolve(repositoryRoot, "compatibility/fixtures");
const compatibility = readJson(resolve(repositoryRoot, "compatibility/liveview.json"));
const scenarioManifest = readJson(resolve(repositoryRoot, "compatibility/scenarios.json"));
const recorderPackage = readJson(resolve(recorderRoot, "package.json"));
const port = Number.parseInt(process.env.COMPATIBILITY_PORT ?? "4102", 10);

const VALID_RUNTIMES = new Set(["node", "bun", "workerd"]);
const BROWSER_ENGINES = { chromium, firefox, webkit };
const VALID_BROWSERS = new Set(Object.keys(BROWSER_ENGINES));
const PROTOCOL_WARNING_PATTERN = /LiveView asset version mismatch|unable to join|unmatched topic|phx_error/i;

function parseCliArgs(argv) {
  let mode = "--check";
  let runtimesRaw = process.env.COMPATIBILITY_RUNTIMES ?? "node";
  let browsersRaw = process.env.COMPATIBILITY_BROWSERS ?? "chromium";

  for (const arg of argv) {
    if (arg === "--check" || arg === "--write") {
      mode = arg;
    } else if (arg.startsWith("--runtimes=")) {
      runtimesRaw = arg.slice("--runtimes=".length);
    } else if (arg.startsWith("--browsers=")) {
      browsersRaw = arg.slice("--browsers=".length);
    } else {
      throw new Error(
        `unknown argument: ${arg} (usage: node src/record.mjs [--check|--write] [--runtimes=node,bun,workerd] [--browsers=chromium,firefox,webkit])`,
      );
    }
  }

  const runtimes = [...new Set(runtimesRaw.split(",").map((entry) => entry.trim()).filter(Boolean))];
  assert.ok(runtimes.length > 0, "at least one runtime must be specified via --runtimes or COMPATIBILITY_RUNTIMES");
  for (const runtime of runtimes) {
    assert.ok(
      VALID_RUNTIMES.has(runtime),
      `unsupported runtime "${runtime}" (expected one of: ${[...VALID_RUNTIMES].join(", ")})`,
    );
  }

  const browsers = [...new Set(browsersRaw.split(",").map((entry) => entry.trim()).filter(Boolean))];
  assert.ok(browsers.length > 0, "at least one browser must be specified via --browsers or COMPATIBILITY_BROWSERS");
  for (const browserName of browsers) {
    assert.ok(
      VALID_BROWSERS.has(browserName),
      `unsupported browser "${browserName}" (expected one of: ${[...VALID_BROWSERS].join(", ")})`,
    );
  }

  if (mode === "--write") {
    assert.ok(
      runtimes.every((runtime) => runtime === "node"),
      "--write only supports the reference node runtime for canonical committed fixtures",
    );
    assert.ok(
      browsers.every((browserName) => browserName === "chromium"),
      "--write only supports the reference chromium browser for canonical committed fixtures",
    );
  }

  return { mode, runtimes, browsers };
}

const { mode, runtimes, browsers } = parseCliArgs(process.argv.slice(2));
assert.match(String(port), /^\d+$/, "COMPATIBILITY_PORT must be numeric");

function readJson(path) {
  return JSON.parse(readFileSync(path, "utf8"));
}

function prettyJson(value) {
  return `${JSON.stringify(value, null, 2)}\n`;
}

function guardFixtures() {
  const relativePath = "compatibility/fixtures";
  const result = spawnSync("git", ["status", "--porcelain", "--", relativePath], {
    cwd: repositoryRoot,
    encoding: "utf8",
  });
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stdout, "", `refusing to regenerate while fixtures have uncommitted changes`);
}

async function waitForServer(baseUrl, process, label) {
  const deadline = Date.now() + 30_000;
  while (Date.now() < deadline) {
    if (process.exitCode !== null) throw new Error(`${label} exited before becoming ready (${process.exitCode})`);
    try {
      const response = await fetch(baseUrl, { redirect: "manual" });
      if (response.status < 500) return;
    } catch {
      // The listener is not ready yet.
    }
    await new Promise((resolvePromise) => setTimeout(resolvePromise, 100));
  }
  throw new Error(`${label} did not become ready at ${baseUrl}`);
}

function selectedHeaders(headers, names) {
  const selected = {};
  for (const name of names) {
    if (headers[name] !== undefined) selected[name] = headers[name];
  }
  return selected;
}

function decodeFrame(payload) {
  if (typeof payload !== "string") return binaryRecord(payload);
  try {
    return { encoding: "text", payload: JSON.parse(payload) };
  } catch {
    return { encoding: "text", payload };
  }
}

async function redirectRecords(request) {
  const redirects = [];
  for (let previous = request.redirectedFrom(); previous; previous = previous.redirectedFrom()) {
    const response = await previous.response();
    const headers = response ? await response.allHeaders() : {};
    redirects.unshift({
      request: { method: previous.method(), url: previous.url() },
      response: {
        status: response?.status(),
        headers: selectedHeaders(headers, ["location", "set-cookie"]),
      },
    });
  }
  return redirects;
}

async function browserOutcome(page) {
  return page.evaluate(() => {
    const root = document.querySelector("#oracle-root");
    assertPresent(root, "#oracle-root");

    function assertPresent(value, selector) {
      if (!value) throw new Error(`missing scenario element: ${selector}`);
    }

    function activeElementSelector() {
      const active = document.activeElement;
      if (!active) return null;
      if (active.id) return `#${active.id}`;
      return active.tagName.toLowerCase();
    }

    const stateEntries = Array.from(root.querySelectorAll("[data-oracle-state]")).map((el) => [
      el.getAttribute("data-oracle-state"),
      el.textContent?.trim() ?? "",
    ]);
    const listEntries = Array.from(root.querySelectorAll("[data-oracle-list]")).map((el) => [
      el.getAttribute("data-oracle-list"),
      Array.from(el.children).map((child) => ({
        id: child.id,
        text: child.textContent?.trim() ?? "",
      })),
    ]);
    const inspectEntries = Array.from(root.querySelectorAll("[data-oracle-inspect]")).map((el) => [
      el.getAttribute("data-oracle-inspect"),
      {
        hidden: el.hasAttribute("hidden") || window.getComputedStyle(el).display === "none",
        className: el.className,
        ariaExpanded: el.getAttribute("aria-expanded"),
        dataState: el.getAttribute("data-state"),
      },
    ]);

    const outcome = {
      location: `${window.location.pathname}${window.location.search}${window.location.hash}`,
      title: document.title,
      activeElement: activeElementSelector(),
      root: {
        id: root.id,
        tagName: root.tagName.toLowerCase(),
        capabilityId: root.getAttribute("data-capability-id"),
      },
      connectionState: document.querySelector("#connection-state")?.textContent?.trim() ?? null,
      count: document.querySelector("#count")?.textContent?.trim() ?? null,
      controls: Array.from(root.querySelectorAll("button")).map((control) => ({
        id: control.id,
        tagName: control.tagName.toLowerCase(),
        type: control.getAttribute("type"),
        text: control.textContent?.trim() ?? "",
        click: control.getAttribute("phx-click"),
      })),
      forms: Array.from(root.querySelectorAll("form")).map((form) => ({
        id: form.id,
        fields: Array.from(new FormData(form).entries()).map(([k, v]) =>
          v instanceof File ? [k, { name: v.name, size: v.size, type: v.type }] : [k, v],
        ),
      })),
      hooks: Array.from(root.querySelectorAll("[phx-hook]")).map((hook) => ({
        id: hook.id,
        name: hook.getAttribute("phx-hook"),
      })),
    };
    if (stateEntries.length > 0) {
      outcome.state = Object.fromEntries(stateEntries);
    }
    if (listEntries.length > 0) {
      outcome.lists = Object.fromEntries(listEntries);
    }
    if (inspectEntries.length > 0) {
      outcome.inspect = Object.fromEntries(inspectEntries);
    }
    return outcome;
  });
}

async function recordScenario(browser, baseUrl, scenario, metadata, expectedLiveViewVersion, targetId) {
  const disconnectedPage = await browser.newPage({ javaScriptEnabled: false });
  const disconnectedResponse = await disconnectedPage.goto(`${baseUrl}${scenario.path}`, { waitUntil: "domcontentloaded" });
  assert.ok(
    disconnectedResponse && disconnectedResponse.status() < 400,
    `disconnected HTTP response failed for ${targetId}:${scenario.id} (status=${disconnectedResponse?.status() ?? "none"})`,
  );
  const disconnectedDom = await disconnectedPage.locator("html").evaluate((element) => element.outerHTML);
  const disconnectedOutcome = await browserOutcome(disconnectedPage);
  await disconnectedPage.close();

  const page = await browser.newPage();
  const webSocket = { url: "", events: [] };
  const consoleMessages = [];
  const consoleErrors = [];
  const protocolWarnings = [];
  const pageErrors = [];
  const requestFailures = [];
  const socketErrors = [];
  let unexpectedSocketCloses = 0;
  let intentionalDisconnect = false;
  let allowExpectedSocketClose = false;
  let socketOpenCount = 0;
  let resolveSocketClosed;
  let socketClosed = new Promise((resolvePromise) => {
    resolveSocketClosed = resolvePromise;
  });
  let documentResponse;

  page.on("console", (msg) => {
    const entry = { type: msg.type(), text: msg.text() };
    consoleMessages.push(entry);
    if (msg.type() === "error") {
      consoleErrors.push(entry);
    }
    if (PROTOCOL_WARNING_PATTERN.test(msg.text())) {
      protocolWarnings.push(entry);
    }
  });
  page.on("pageerror", (err) => {
    pageErrors.push(String(err));
  });
  page.on("requestfailed", (req) => {
    requestFailures.push({
      url: req.url(),
      method: req.method(),
      errorText: req.failure()?.errorText ?? "failed",
    });
  });

  page.on("websocket", (socket) => {
    socketOpenCount += 1;
    if (!webSocket.url) {
      webSocket.url = socket.url();
    }
    socketClosed = new Promise((resolvePromise) => {
      resolveSocketClosed = resolvePromise;
    });
    webSocket.events.push({ type: "open" });
    socket.on("framesent", (event) => webSocket.events.push({ direction: "client-to-server", ...decodeFrame(event.payload) }));
    socket.on("framereceived", (event) => webSocket.events.push({ direction: "server-to-client", ...decodeFrame(event.payload) }));
    socket.on("socketerror", (error) => {
      const message = String(error);
      socketErrors.push(message);
      webSocket.events.push({ type: "error", message });
    });
    socket.on("close", () => {
      if (!intentionalDisconnect && !allowExpectedSocketClose) {
        unexpectedSocketCloses += 1;
      }
      webSocket.events.push({ type: "close" });
      resolveSocketClosed();
    });
  });
  page.on("response", (response) => {
    if (response.request().resourceType() === "document" && response.url() === `${baseUrl}${scenario.path}`) {
      documentResponse = response;
    }
  });

  await page.goto(`${baseUrl}${scenario.path}`, { waitUntil: "domcontentloaded" });
  await page.waitForFunction(
    () => document.querySelector("#connection-state")?.textContent?.trim() === "connected",
  );
  assert.ok(documentResponse, "the scenario document response was not captured");
  assert.ok(
    documentResponse.status() < 400,
    `HTTP document response failed for ${targetId}:${scenario.id} (status=${documentResponse.status()})`,
  );
  const connectedDom = await page.locator("html").evaluate((element) => element.outerHTML);
  const request = documentResponse.request();
  const responseHeaders = await documentResponse.allHeaders();
  const requestHeaders = await request.allHeaders();
  const responseHtml = await documentResponse.text();
  const cookies = await page.context().cookies(baseUrl);
  const redirects = await redirectRecords(request);
  const domCheckpoints = [
    { name: "before-connection", dom: disconnectedDom, outcome: disconnectedOutcome },
    { name: "after-connected-mount", dom: connectedDom, outcome: await browserOutcome(page) },
  ];

  const peers = new Map();
  async function closePeerEntry(peerId) {
    const peer = peers.get(peerId);
    if (!peer) return;
    peers.delete(peerId);
    peer.intentionalDisconnect = true;
    try {
      await peer.page.evaluate(() => window.liveSocket?.disconnect());
      await Promise.race([
        peer.socketClosed,
        new Promise((resolvePromise) => setTimeout(resolvePromise, 1_000)),
      ]);
    } catch {
      // peer page may already be closed
    }
    await peer.page.close();
    await peer.context.close();
    assertRuntimeHygiene(
      { ...peer.diagnostics, webSocketEvents: peer.webSocketEvents },
      `${targetId ?? "target"}:${scenario.id}:peer(${peerId})`,
    );
  }

  try {
  for (const action of scenario.actions) {
    if (action.type === "click") {
      if (action.waitForSelector !== undefined && action.waitForText !== undefined) {
        await page.locator(action.selector).click();
        await page.waitForFunction(
          ({ selector, expected }) => {
            const root = document.querySelector("#oracle-root");
            if (root?.querySelector(".phx-click-loading, .phx-change-loading, .phx-submit-loading")) return false;
            return document.querySelector(selector)?.textContent?.trim() === expected;
          },
          { selector: action.waitForSelector, expected: action.waitForText },
        );
        await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => r())));
      } else if (action.waitForSelector !== undefined && action.waitForAttr !== undefined) {
        await page.locator(action.selector).click();
        await page.waitForFunction(
          ({ selector, attr, expected, waitForVisible, waitForClass }) => {
            const el = document.querySelector(selector);
            if (!el) return false;
            if (el.getAttribute(attr) !== expected) return false;
            if (waitForVisible && (el.hasAttribute("hidden") || window.getComputedStyle(el).display === "none")) {
              return false;
            }
            if (waitForClass && !el.classList.contains(waitForClass)) {
              return false;
            }
            return true;
          },
          {
            selector: action.waitForSelector,
            attr: action.waitForAttr,
            expected: action.waitForValue ?? null,
            waitForVisible: Boolean(action.waitForVisible),
            waitForClass: action.waitForClass ?? null,
          },
        );
        // Allow any chained rAF-based JS command (e.g. sibling toggle_class / focus) to flush
        await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
      } else if (action.clientOnly) {
        await page.locator(action.selector).click();
        await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
        await page.waitForFunction(() => {
          const root = document.querySelector("#oracle-root");
          return Boolean(root) && !root.querySelector(".phx-click-loading, .phx-change-loading, .phx-submit-loading");
        });
      } else {
        const beforeHtml = await page.locator("#oracle-root").evaluate((el) => el.innerHTML);
        await page.locator(action.selector).click();
        await page.waitForFunction(
          (previous) => {
            const root = document.querySelector("#oracle-root");
            if (!root) return false;
            if (root.querySelector(".phx-click-loading, .phx-change-loading, .phx-submit-loading")) return false;
            return root.innerHTML !== previous;
          },
          beforeHtml,
        );
      }
    } else if (action.type === "fill") {
      const beforeHtml = await page.locator("#oracle-root").evaluate((el) => el.innerHTML);
      await page.locator(action.selector).fill(action.value);
      if (action.waitForSelector !== undefined && action.waitForText !== undefined) {
        await page.waitForFunction(
          ({ selector, expected }) => document.querySelector(selector)?.textContent?.trim() === expected,
          { selector: action.waitForSelector, expected: action.waitForText },
        );
      } else {
        await page.waitForFunction(
          (previous) => {
            const root = document.querySelector("#oracle-root");
            if (!root) return false;
            if (root.querySelector(".phx-click-loading, .phx-change-loading, .phx-submit-loading")) return false;
            return root.innerHTML !== previous;
          },
          beforeHtml,
        );
      }
    } else if (action.type === "setInputFiles") {
      const files = (action.files ?? []).map((file) => ({
        name: file.name,
        mimeType: file.mimeType ?? "application/octet-stream",
        buffer: Buffer.from(file.content ?? "", file.encoding ?? "utf8"),
      }));
      const beforeHtml = await page.locator("#oracle-root").evaluate((el) => el.innerHTML);
      await page.locator(action.selector).setInputFiles(files);
      if (action.waitForSelector !== undefined && action.waitForText !== undefined) {
        await page.waitForFunction(
          ({ selector, expected }) => {
            const root = document.querySelector("#oracle-root");
            if (root?.querySelector(".phx-click-loading, .phx-change-loading, .phx-submit-loading")) return false;
            return document.querySelector(selector)?.textContent?.trim() === expected;
          },
          { selector: action.waitForSelector, expected: action.waitForText },
        );
        await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => r())));
      } else {
        await page.waitForFunction(
          (previous) => {
            const root = document.querySelector("#oracle-root");
            if (!root) return false;
            if (root.querySelector(".phx-click-loading, .phx-change-loading, .phx-submit-loading")) return false;
            return root.innerHTML !== previous;
          },
          beforeHtml,
        );
      }
    } else if (action.type === "openPeer") {
      const peerId = action.peerId ?? "peer";
      const peerContext = await browser.newContext();
      const peerPage = await peerContext.newPage();
      const peerDiagnostics = {
        consoleMessages: [],
        consoleErrors: [],
        protocolWarnings: [],
        pageErrors: [],
        requestFailures: [],
        socketErrors: [],
        unexpectedSocketCloses: 0,
      };
      const peerWebSocketEvents = [];
      let peerResolveClosed = () => {};
      let peerSocketClosed = new Promise((resolvePromise) => {
        peerResolveClosed = resolvePromise;
      });
      const peerEntry = {
        context: peerContext,
        page: peerPage,
        diagnostics: peerDiagnostics,
        webSocketEvents: peerWebSocketEvents,
        intentionalDisconnect: false,
        get socketClosed() {
          return peerSocketClosed;
        },
      };
      peerPage.on("console", (msg) => {
        const entry = { type: msg.type(), text: msg.text() };
        peerDiagnostics.consoleMessages.push(entry);
        if (msg.type() === "error") peerDiagnostics.consoleErrors.push(entry);
        if (PROTOCOL_WARNING_PATTERN.test(msg.text())) peerDiagnostics.protocolWarnings.push(entry);
      });
      peerPage.on("pageerror", (err) => peerDiagnostics.pageErrors.push(String(err)));
      peerPage.on("requestfailed", (req) => {
        peerDiagnostics.requestFailures.push({
          url: req.url(),
          method: req.method(),
          errorText: req.failure()?.errorText ?? "failed",
        });
      });
      peerPage.on("websocket", (socket) => {
        peerSocketClosed = new Promise((resolvePromise) => {
          peerResolveClosed = resolvePromise;
        });
        peerWebSocketEvents.push({ type: "open" });
        socket.on("framesent", (ev) => peerWebSocketEvents.push({ direction: "client-to-server", ...decodeFrame(ev.payload) }));
        socket.on("framereceived", (ev) => peerWebSocketEvents.push({ direction: "server-to-client", ...decodeFrame(ev.payload) }));
        socket.on("socketerror", (error) => {
          peerDiagnostics.socketErrors.push(String(error));
          peerWebSocketEvents.push({ type: "error", message: String(error) });
        });
        socket.on("close", () => {
          if (!peerEntry.intentionalDisconnect) {
            peerDiagnostics.unexpectedSocketCloses += 1;
          }
          peerWebSocketEvents.push({ type: "close" });
          peerResolveClosed();
        });
      });
      peers.set(peerId, peerEntry);
      await peerPage.goto(`${baseUrl}${action.path ?? scenario.path}`, { waitUntil: "domcontentloaded" });
      await peerPage.waitForFunction(
        () => document.querySelector("#connection-state")?.textContent?.trim() === "connected",
      );
    } else if (action.type === "peerClick") {
      const peerId = action.peerId ?? "peer";
      const peer = peers.get(peerId);
      assert.ok(peer, `peer "${peerId}" is not open for peerClick`);
      await peer.page.locator(action.selector).click();
      if (action.peerWaitForSelector !== undefined && action.peerWaitForText !== undefined) {
        await peer.page.waitForFunction(
          ({ selector, expected }) => {
            const root = document.querySelector("#oracle-root");
            if (root?.querySelector(".phx-click-loading, .phx-change-loading, .phx-submit-loading")) return false;
            return document.querySelector(selector)?.textContent?.trim() === expected;
          },
          { selector: action.peerWaitForSelector, expected: action.peerWaitForText },
        );
      }
      if (action.waitForSelector !== undefined && action.waitForText !== undefined) {
        await page.waitForFunction(
          ({ selector, expected }) => {
            const root = document.querySelector("#oracle-root");
            if (root?.querySelector(".phx-click-loading, .phx-change-loading, .phx-submit-loading")) return false;
            return document.querySelector(selector)?.textContent?.trim() === expected;
          },
          { selector: action.waitForSelector, expected: action.waitForText },
        );
        await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => r())));
      } else if (action.settleMs) {
        await new Promise((resolvePromise) => setTimeout(resolvePromise, action.settleMs));
      }
    } else if (action.type === "closePeer") {
      await closePeerEntry(action.peerId ?? "peer");
    } else if (action.type === "reconnect") {
      const previousOpenCount = socketOpenCount;
      allowExpectedSocketClose = true;
      const closedPromise = socketClosed;
      await page.evaluate(() => {
        window.liveSocket.disconnect(() => {
          window.liveSocket.connect();
        });
      });
      await Promise.race([
        closedPromise,
        new Promise((resolvePromise) => setTimeout(resolvePromise, 2_000)),
      ]);
      // Wait for the new WebSocket connection to open and complete rejoin + recovery
      const deadline = Date.now() + 5_000;
      while (socketOpenCount <= previousOpenCount && Date.now() < deadline) {
        await new Promise((resolvePromise) => setTimeout(resolvePromise, 25));
      }
      assert.ok(socketOpenCount > previousOpenCount, `reconnect did not open a new WebSocket for ${targetId}:${scenario.id}`);
      await page.waitForFunction(
        () => document.querySelector("[data-phx-main]")?.classList.contains("phx-connected") === true,
      );
      if (action.waitForSelector !== undefined && action.waitForText !== undefined) {
        await page.waitForFunction(
          ({ selector, expected }) => document.querySelector(selector)?.textContent?.trim() === expected,
          { selector: action.waitForSelector, expected: action.waitForText },
        );
      }
      // Wait for any in-flight phx-change/recovery loading classes to settle
      await page.waitForFunction(() => {
        const root = document.querySelector("#oracle-root");
        return Boolean(root) && !root.querySelector(".phx-click-loading, .phx-change-loading, .phx-submit-loading");
      });
      allowExpectedSocketClose = false;
    } else if (action.type === "goBack" || action.type === "goForward") {
      const beforeHtml = await page.locator("#oracle-root").evaluate((el) => el.innerHTML);
      if (action.type === "goBack") {
        await page.goBack({ waitUntil: "domcontentloaded" });
      } else {
        await page.goForward({ waitUntil: "domcontentloaded" });
      }
      await page.waitForFunction(
        () =>
          document.querySelector("#connection-state")?.textContent?.trim() === "connected" &&
          document.querySelector("[data-phx-main]")?.classList.contains("phx-connected") === true,
      );
      if (action.waitForLocation !== undefined) {
        await page.waitForFunction(
          (expectedLocation) => `${window.location.pathname}${window.location.search}${window.location.hash}` === expectedLocation,
          action.waitForLocation,
        );
      }
      if (action.waitForSelector !== undefined && action.waitForText !== undefined) {
        await page.waitForFunction(
          ({ selector, expected }) => {
            const root = document.querySelector("#oracle-root");
            if (root?.querySelector(".phx-click-loading, .phx-change-loading, .phx-submit-loading")) return false;
            return document.querySelector(selector)?.textContent?.trim() === expected;
          },
          { selector: action.waitForSelector, expected: action.waitForText },
        );
      } else if (action.waitForSelector !== undefined) {
        await page.waitForFunction(
          (selector) => Boolean(document.querySelector(selector)),
          action.waitForSelector,
        );
      } else if (action.waitForLocation === undefined) {
        await page.waitForFunction(
          (previous) => {
            const root = document.querySelector("#oracle-root");
            if (!root) return false;
            if (root.querySelector(".phx-click-loading, .phx-change-loading, .phx-submit-loading")) return false;
            return root.innerHTML !== previous;
          },
          beforeHtml,
        );
      }
      await page.waitForFunction(() => {
        const root = document.querySelector("#oracle-root");
        const main = document.querySelector("[data-phx-main]");
        return (
          Boolean(root) &&
          main?.classList.contains("phx-connected") === true &&
          !main.classList.contains("phx-loading") &&
          !root.querySelector(".phx-click-loading, .phx-change-loading, .phx-submit-loading")
        );
      });
      await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => r())));
    } else {
      throw new Error(`unsupported action type: ${action.type}`);
    }
    domCheckpoints.push({
      name: action.checkpoint,
      dom: await page.locator("html").evaluate((element) => element.outerHTML),
      outcome: await browserOutcome(page),
    });
  }
  } finally {
    for (const peerId of Array.from(peers.keys())) {
      try {
        await closePeerEntry(peerId);
      } catch {
        // best-effort teardown if an earlier assertion failed
      }
    }
  }

  intentionalDisconnect = true;
  await page.evaluate(() => window.liveSocket.disconnect());
  await Promise.race([
    socketClosed,
    new Promise((resolvePromise) => setTimeout(resolvePromise, 1_000)),
  ]);
  await page.close();
  assert.ok(webSocket.url, "the Phoenix LiveView WebSocket was not opened");
  assert.equal(webSocket.events.at(-1)?.type, "close", "the WebSocket close event was not captured");
  const reportedLiveViewVersion = webSocket.events.find(
    (event) =>
      event.direction === "server-to-client" &&
      event.payload?.[2]?.startsWith("lv:") &&
      event.payload?.[3] === "phx_reply",
  )?.payload?.[4]?.response?.liveview_version;
  assert.equal(
    reportedLiveViewVersion,
    expectedLiveViewVersion,
    `incompatible Phoenix LiveView protocol: expected server ${expectedLiveViewVersion}, received ${reportedLiveViewVersion ?? "no version"}`,
  );

  const diagnostics = {
    consoleMessages,
    consoleErrors,
    protocolWarnings,
    pageErrors,
    requestFailures,
    socketErrors,
    unexpectedSocketCloses,
  };
  assertRuntimeHygiene(
    { ...diagnostics, webSocketEvents: webSocket.events },
    `${targetId ?? "target"}:${scenario.id}`,
  );

  return {
    schemaVersion: 1,
    scenarioId: scenario.id,
    capabilityId: scenario.capabilityId,
    capturedAt: new Date().toISOString(),
    metadata,
    diagnostics,
    http: {
      request: {
        method: request.method(),
        url: request.url(),
        headers: selectedHeaders(requestHeaders, ["accept", "cookie", "user-agent"]),
      },
      response: {
        status: documentResponse.status(),
        headers: selectedHeaders(responseHeaders, ["cache-control", "content-type", "date", "location", "set-cookie"]),
        html: responseHtml,
      },
      redirects,
      cookies: cookies.map((cookie) => ({
        name: cookie.name,
        cookieValue: cookie.value,
        domain: cookie.domain,
        path: cookie.path,
        httpOnly: cookie.httpOnly,
        secure: cookie.secure,
        sameSite: cookie.sameSite,
      })),
    },
    webSocket,
    domCheckpoints,
  };
}

if (mode === "--write") guardFixtures();
const commonMetadata = {
  phoenixClientVersion: compatibility.target.phoenixClientVersion,
  browser: "chromium",
  recorderVersion: recorderPackage.version,
  playwrightVersion: recorderPackage.dependencies.playwright,
  seed: scenarioManifest.seed,
};

const runtimeTargetSpecs = {
  node: {
    id: "liveviewjs",
    label: "LiveViewJS",
    cwd: liveViewJsRoot,
    command: "node",
    args: ["build/server.cjs"],
    port: port + 1,
    env: {},
    hasFixture: true,
    isLiveViewJs: true,
    fixtureVersion: compatibility.target.phoenixClientVersion,
    expectedLiveViewVersion: compatibility.target.phoenixClientVersion,
    metadata: {
      liveViewJsVersion: compatibility.release.liveViewJsVersion,
      ...commonMetadata,
    },
  },
  bun: {
    id: "liveviewjs-bun",
    label: "LiveViewJS (Bun)",
    cwd: liveViewJsRoot,
    command: "bun",
    args: ["build/server-bun.mjs"],
    port: port + 2,
    env: {},
    hasFixture: false,
    isLiveViewJs: true,
    fixtureVersion: compatibility.target.phoenixClientVersion,
    expectedLiveViewVersion: compatibility.target.phoenixClientVersion,
    metadata: {
      liveViewJsVersion: compatibility.release.liveViewJsVersion,
      runtime: "bun",
      ...commonMetadata,
    },
  },
  workerd: {
    id: "liveviewjs-workerd",
    label: "LiveViewJS (workerd)",
    cwd: liveViewJsRoot,
    command: resolve(liveViewJsRoot, "node_modules/.bin/workerd"),
    args: ["serve", "--socket-addr", `http=127.0.0.1:${port + 3}`, "build/workerd.capnp"],
    port: port + 3,
    env: {},
    hasFixture: false,
    isLiveViewJs: true,
    fixtureVersion: compatibility.target.phoenixClientVersion,
    expectedLiveViewVersion: compatibility.target.phoenixClientVersion,
    metadata: {
      liveViewJsVersion: compatibility.release.liveViewJsVersion,
      runtime: "workerd",
      ...commonMetadata,
    },
  },
};

const targetSpecs = [
  {
    id: "phoenix-live-view",
    label: "Phoenix",
    cwd: phoenixRoot,
    command: "mix",
    args: ["phx.server"],
    port,
    env: { MIX_ENV: "test", PHX_SERVER: "true" },
    hasFixture: true,
    isLiveViewJs: false,
    fixtureVersion: compatibility.target.phoenixLiveViewVersion,
    expectedLiveViewVersion: compatibility.target.phoenixLiveViewVersion,
    metadata: {
      phoenixVersion: compatibility.target.phoenixVersion,
      phoenixSourceChecksum: compatibility.target.phoenixSourceChecksum,
      phoenixLiveViewVersion: compatibility.target.phoenixLiveViewVersion,
      phoenixLiveViewSourceChecksum: compatibility.target.phoenixLiveViewSourceChecksum,
      ...commonMetadata,
    },
  },
  ...runtimes.map((runtime) => runtimeTargetSpecs[runtime]),
];

const targets = targetSpecs.map((target) => {
  const output = [];
  const process = spawn(target.command, target.args, {
    cwd: target.cwd,
    env: { ...globalThis.process.env, ...target.env, PORT: String(target.port) },
    stdio: ["ignore", "pipe", "pipe"],
  });
  process.stdout.on("data", (chunk) => output.push(chunk.toString()));
  process.stderr.on("data", (chunk) => output.push(chunk.toString()));
  return { ...target, output, process, baseUrl: `http://localhost:${target.port}` };
});

let activeBrowser;
try {
  await Promise.all(targets.map((target) => waitForServer(target.baseUrl, target.process, target.label)));
  for (const browserName of browsers) {
    const engine = BROWSER_ENGINES[browserName];
    const isDefaultChromium = browserName === "chromium" && browsers.length === 1;
    const browserTag = isDefaultChromium ? "" : ` [${browserName}]`;
    activeBrowser = await engine.launch();
    try {
      const traces = new Map();
      for (const scenario of scenarioManifest.scenarios) {
        for (const target of targets) {
          const metadata = {
            ...target.metadata,
            browser: browserName,
            browserVersion: activeBrowser.version(),
          };
          const targetScope = isDefaultChromium ? target.id : `${browserName}:${target.id}`;
          const raw = await recordScenario(
            activeBrowser,
            target.baseUrl,
            scenario,
            metadata,
            target.expectedLiveViewVersion,
            targetScope,
          );
          const normalized = normalizeTrace(raw);
          traces.set(`${target.id}:${scenario.id}`, normalized);
          const rawPath = isDefaultChromium
            ? resolve(rawRoot, target.id, `${scenario.id}.json`)
            : resolve(rawRoot, browserName, target.id, `${scenario.id}.json`);
          mkdirSync(dirname(rawPath), { recursive: true });
          writeFileSync(rawPath, prettyJson({ ...raw, serverOutput: target.output }), "utf8");

          if (target.hasFixture && browserName === "chromium") {
            const fixturePath = resolve(fixtureRoot, target.id, target.fixtureVersion, `${scenario.id}.json`);
            if (mode === "--write") {
              mkdirSync(dirname(fixturePath), { recursive: true });
              writeFileSync(fixturePath, prettyJson(normalized), "utf8");
              console.log(`wrote ${fixturePath.slice(repositoryRoot.length + 1)}`);
            } else {
              assertFixtureMatches(normalized, readJson(fixturePath), scenario.id);
              console.log(`verified ${fixturePath.slice(repositoryRoot.length + 1)}${browserTag}`);
            }
          }
        }

        const oracleTrace = traces.get(`phoenix-live-view:${scenario.id}`);
        for (const target of targets.filter((entry) => entry.isLiveViewJs)) {
          const actualTrace = traces.get(`${target.id}:${scenario.id}`);
          const differentialScope = isDefaultChromium
            ? `${target.id}:${scenario.id}`
            : `${browserName}:${target.id}:${scenario.id}`;
          assertBrowserOutcomesMatch(actualTrace.domCheckpoints, oracleTrace.domCheckpoints, differentialScope);
          assertProtocolLifecycleMatches(
            actualTrace.webSocket.events,
            oracleTrace.webSocket.events,
            differentialScope,
          );
          console.log(
            `verified differential protocol lifecycle and browser outcomes for ${target.label}${browserTag} (${scenario.id})`,
          );
        }
      }
    } finally {
      await activeBrowser.close();
      activeBrowser = undefined;
    }
  }
} catch (error) {
  for (const target of targets) console.error(target.output.join(""));
  throw error;
} finally {
  await activeBrowser?.close();
  for (const target of targets) target.process.kill("SIGTERM");
}
