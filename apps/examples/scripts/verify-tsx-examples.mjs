import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { AsyncResult, encodeTemplateStatics, HtmlSafeString, LiveStreamRegistry, UploadConfig } from "liveviewjs";

const pkgRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const tscBin = resolve(pkgRoot, "../../node_modules/.bin/tsc");

// 1. Typecheck TSX examples with jsxImportSource: "liveviewjs"
execFileSync(tscBin, ["-p", resolve(pkgRoot, "tsconfig.json"), "--noEmit"], {
  cwd: pkgRoot,
  stdio: "inherit",
});

// 2. Build examples bundle via liveViewEsbuildPlugin()
execFileSync(process.execPath, [resolve(pkgRoot, "build.mjs")], {
  cwd: pkgRoot,
  stdio: "inherit",
});

// 3. Render and assert TSX LiveView outputs and static template pools
const mod = await import(pathToFileURL(resolve(pkgRoot, "dist/liveviewjs-examples.mjs")).href);

const counterTemplate = await mod.tsxCounterLiveView.render(
  { count: 5, history: [0, 5], status: "synced" },
  { csrfToken: "test", url: new URL("http://localhost/tsx-counter"), uploads: {}, live_component: async () => { throw new Error("unused"); } }
);
assert.ok(counterTemplate instanceof HtmlSafeString, "tsxCounterLiveView must render HtmlSafeString");
const counterHtml = counterTemplate.toString();
assert.ok(counterHtml.includes('<span class="badge badge-synced">synced</span>'), "renders StatusBadge component");
assert.ok(counterHtml.includes('<output id="count">5</output>'), "renders dynamic count");
assert.ok(counterHtml.includes('<li class="history-entry">0</li><li class="history-entry">5</li>'), "renders history comprehension");

const encodedCounter = encodeTemplateStatics(counterTemplate.partsTree(), true);
assert.equal(encodedCounter.r, 1);
assert.ok(encodedCounter.p && Object.keys(encodedCounter.p).length >= 2, "deduplicates static template pool");

const checklistTemplate = await mod.tsxChecklistLiveView.render(
  {
    items: [
      { id: "1", label: "Install liveviewjs", done: true },
      { id: "2", label: "Write TSX", done: false },
    ],
    showCompletedSummary: true,
  },
  { csrfToken: "test", url: new URL("http://localhost/tsx-checklist"), uploads: {}, live_component: async () => { throw new Error("unused"); } }
);
assert.ok(checklistTemplate instanceof HtmlSafeString, "tsxChecklistLiveView must render HtmlSafeString");
const checklistHtml = checklistTemplate.toString();
assert.ok(checklistHtml.includes('<label for="item-1">'), "normalizes htmlFor -> for");
assert.ok(checklistHtml.includes('id="summary">Completed 1 of 2</p>'), "renders conditional summary");

const componentsTemplate = await mod.tsxComponentsLiveView.render(
  { lastEvent: "alpha:1", betaNote: "synced:alpha:1" },
  {
    csrfToken: "test",
    url: new URL("http://localhost/tsx-components"),
    uploads: {},
    live_component: async () => {
      throw new Error("unused");
    },
    live_components: async (comp, items) => {
      const preloaded = comp.preload ? await comp.preload(items) : items;
      return preloaded.map((item, idx) =>
        comp.render({ cardId: item.cardId, title: item.title, clicks: 0, note: item.note ?? "ready" }, { myself: idx + 1 })
      );
    },
  }
);
assert.ok(componentsTemplate instanceof HtmlSafeString, "tsxComponentsLiveView must render HtmlSafeString");
const componentsHtml = componentsTemplate.toString();
assert.ok(componentsHtml.includes('<span class="badge">alpha:1</span>'), "renders named header slot");
assert.ok(componentsHtml.includes('phx-target="1"'), "renders first stateful LiveComponent target");
assert.ok(componentsHtml.includes('id="note-beta">synced:alpha:1</p>'), "renders updated sibling note");

const formTemplate = await mod.tsxFormValidationLiveView.render(
  {
    form: mod.contactForm.validate({
      contact: { name: "A", _unused_email: "", email: "" },
    }),
  },
  {
    csrfToken: "csrf-form-token",
    url: new URL("http://localhost/tsx-form"),
    uploads: {},
    live_component: async () => {
      throw new Error("unused");
    },
  }
);
assert.ok(formTemplate instanceof HtmlSafeString, "tsxFormValidationLiveView must render HtmlSafeString");
const formHtml = formTemplate.toString();
assert.ok(formHtml.includes('name="_csrf_token" value="csrf-form-token"'), "renders CsrfInput");
assert.ok(formHtml.includes('name="contact[name]" value="A"'), "renders bound contact[name] input");
assert.ok(formHtml.includes("must be at least 2 characters"), "renders error for touched field");
assert.ok(!formHtml.includes("must be a valid email"), "hides error for untouched _unused_email field");

const navTemplate = await mod.tsxNavigationLiveView.render(
  { tab: "settings" },
  {
    csrfToken: "csrf-nav-token",
    url: new URL("http://localhost/workspace?tab=settings"),
    uploads: {},
    flash: { info: "Changes saved" },
    live_component: async () => {
      throw new Error("unused");
    },
  }
);
assert.ok(navTemplate instanceof HtmlSafeString, "tsxNavigationLiveView must render HtmlSafeString");
const navHtml = navTemplate.toString();
assert.ok(navHtml.includes('data-phx-link="patch"'), "renders patch <Link>");
assert.ok(navHtml.includes('data-phx-link="redirect"'), "renders navigate <Link>");
assert.ok(navHtml.includes("Changes saved"), "renders meta.flash.info banner");

const streamRegistry = new LiveStreamRegistry();
streamRegistry.stream("events", [
  { id: 1, title: "Deployed release v1.0" },
  { id: 2, title: "Connected WebSocket clients" },
]);
const streamsTemplate = await mod.tsxStreamsLiveView.render(
  { nextId: 3 },
  {
    csrfToken: "csrf-stream-token",
    url: new URL("http://localhost/streams"),
    uploads: {},
    streams: streamRegistry.getStreamsObject(),
    live_component: async () => {
      throw new Error("unused");
    },
  }
);
assert.ok(streamsTemplate instanceof HtmlSafeString, "tsxStreamsLiveView must render HtmlSafeString");
const streamsHtml = streamsTemplate.toString();
assert.ok(streamsHtml.includes('id="events" phx-update="stream"'), "renders phx-update=stream container");
assert.ok(streamsHtml.includes('<li id="events-1">'), "renders stream item DOM ID");

const asyncLoadingTemplate = await mod.tsxAsyncLiveView.render(
  { profile: AsyncResult.loading(), auditStatus: "idle" },
  {
    csrfToken: "csrf-async-token",
    url: new URL("http://localhost/async"),
    uploads: {},
    streams: {},
    live_component: async () => {
      throw new Error("unused");
    },
  }
);
assert.ok(asyncLoadingTemplate instanceof HtmlSafeString, "tsxAsyncLiveView must render HtmlSafeString");
assert.ok(asyncLoadingTemplate.toString().includes("Loading profile..."), "renders AsyncResult loading branch");

const asyncOkTemplate = await mod.tsxAsyncLiveView.render(
  { profile: AsyncResult.ok({ name: "Ada Lovelace", role: "Principal Engineer" }), auditStatus: "complete:passed" },
  {
    csrfToken: "csrf-async-token",
    url: new URL("http://localhost/async"),
    uploads: {},
    streams: {},
    live_component: async () => {
      throw new Error("unused");
    },
  }
);
assert.ok(asyncOkTemplate.toString().includes("Ada Lovelace — Principal Engineer"), "renders AsyncResult ok branch");

const asyncReloadingTemplate = await mod.tsxAsyncLiveView.render(
  {
    profile: AsyncResult.loading(AsyncResult.ok({ name: "Ada Lovelace", role: "Principal Engineer" })),
    auditStatus: "running",
  },
  {
    csrfToken: "csrf-async-token",
    url: new URL("http://localhost/async"),
    uploads: {},
    streams: {},
    live_component: async () => {
      throw new Error("unused");
    },
  }
);
assert.ok(
  asyncReloadingTemplate.toString().includes("(Refreshing...)"),
  "renders AsyncResult reloading metadata in children"
);

const asyncFailedTemplate = await mod.tsxAsyncLiveView.render(
  {
    profile: AsyncResult.failed(
      AsyncResult.ok({ name: "Ada Lovelace", role: "Principal Engineer" }),
      new Error("upstream_timeout")
    ),
    auditStatus: "failed:upstream_timeout",
  },
  {
    csrfToken: "csrf-async-token",
    url: new URL("http://localhost/async"),
    uploads: {},
    streams: {},
    live_component: async () => {
      throw new Error("unused");
    },
  }
);
assert.ok(
  asyncFailedTemplate.toString().includes("Failed: upstream_timeout"),
  "renders Option A failed reload error cleanly"
);

const jsDrawerTemplate = await mod.tsxJsDrawerLiveView.render(
  { savedLabel: "unsaved" },
  {
    csrfToken: "csrf-js-token",
    url: new URL("http://localhost/js-drawer"),
    uploads: {},
    streams: {},
    live_component: async () => {
      throw new Error("unused");
    },
  }
);
assert.ok(jsDrawerTemplate instanceof HtmlSafeString, "tsxJsDrawerLiveView must render HtmlSafeString");
const jsDrawerHtml = jsDrawerTemplate.toString();
assert.ok(jsDrawerHtml.includes("push_focus"), "renders JS.pushFocus op");
assert.ok(jsDrawerHtml.includes("focus_first"), "renders JS.focusFirst op");
assert.ok(jsDrawerHtml.includes("toggle_attr"), "renders JS.toggleAttribute op");

const hooksTemplate = await mod.tsxHooksLiveView.render(
  { pings: 2, active: true },
  {
    csrfToken: "csrf-hooks-token",
    url: new URL("http://localhost/hooks"),
    uploads: {},
    streams: {},
    live_component: async () => {
      throw new Error("unused");
    },
  }
);
assert.ok(hooksTemplate instanceof HtmlSafeString, "tsxHooksLiveView must render HtmlSafeString");
const hooksHtml = hooksTemplate.toString();
assert.ok(hooksHtml.includes('phx-hook="TelemetryHook"'), "renders phx-hook binding");
assert.ok(hooksHtml.includes('phx-update="ignore"'), "renders phx-update=ignore container");
assert.equal(typeof mod.tsxDemoHooks.TelemetryHook.mounted, "function", "exports typed defineHooks map");

const uploadConfig = new UploadConfig("documents", {
  accept: [".txt", "image/*"],
  max_entries: 3,
  auto_upload: true,
});
uploadConfig.putEntries([
  { ref: "0", name: "photo.png", type: "image/png", size: 120, last_modified: 1 },
  { ref: "1", name: "bad.exe", type: "application/octet-stream", size: 50, last_modified: 2 },
]);
const uploadsTemplate = await mod.tsxUploadsLiveView.render(
  { uploadedSummaries: ["notes.txt (40 bytes)"] },
  {
    csrfToken: "csrf-uploads-token",
    url: new URL("http://localhost/uploads"),
    uploads: { documents: uploadConfig },
    streams: {},
    live_component: async () => {
      throw new Error("unused");
    },
  }
);
assert.ok(uploadsTemplate instanceof HtmlSafeString, "tsxUploadsLiveView must render HtmlSafeString");
const uploadsHtml = uploadsTemplate.toString();
assert.ok(uploadsHtml.includes('data-phx-hook="Phoenix.LiveFileUpload"'), "renders LiveFileInput hook");
assert.ok(uploadsHtml.includes('data-phx-error-refs="1"'), "renders error refs on LiveFileInput");
assert.ok(!uploadsHtml.includes('data-phx-upload-ref="' + uploadConfig.ref + '" data-phx-update="ignore"'), "does not ignore LiveFileInput morphing");
assert.ok(uploadsHtml.includes('data-phx-hook="Phoenix.LiveImgPreview"'), "renders LiveImgPreview for image entry");
assert.ok(uploadsHtml.includes("Not allowed"), "renders humanized uploadErrorToString message");

const pubSubTemplate = await mod.tsxPubSubLiveView.render(
  { subscribed: true, messages: ["[self] Local self notification", "[room] Hello everyone"] },
  {
    csrfToken: "csrf-pubsub-token",
    url: new URL("http://localhost/pubsub"),
    uploads: {},
    streams: {},
    live_component: async () => {
      throw new Error("unused");
    },
  }
);
assert.ok(pubSubTemplate instanceof HtmlSafeString, "tsxPubSubLiveView must render HtmlSafeString");
const pubSubHtml = pubSubTemplate.toString();
assert.ok(pubSubHtml.includes('<p id="sub-status">Subscribed</p>'), "renders PubSub subscription state");
assert.ok(pubSubHtml.includes("[room] Hello everyone"), "renders broadcast room message");

const staticFreshTemplate = await mod.tsxStaticTrackingLiveView.render(
  { assetsStale: false, mounts: 0 },
  {
    csrfToken: "csrf-static-token",
    url: new URL("http://localhost/static-tracking"),
    uploads: {},
    streams: {},
    live_component: async () => {
      throw new Error("unused");
    },
  }
);
assert.ok(staticFreshTemplate instanceof HtmlSafeString, "tsxStaticTrackingLiveView must render HtmlSafeString");
assert.ok(staticFreshTemplate.toString().includes("Assets are up to date."), "renders fresh assets status");

const staticStaleTemplate = await mod.tsxStaticTrackingLiveView.render(
  { assetsStale: true, mounts: 1 },
  {
    csrfToken: "csrf-static-token",
    url: new URL("http://localhost/static-tracking"),
    uploads: {},
    streams: {},
    live_component: async () => {
      throw new Error("unused");
    },
  }
);
assert.ok(staticStaleTemplate.toString().includes('id="reload-banner"'), "renders stale assets reload banner");

const routerMatch = mod.tsxRouterLayoutsModuleRouter.match("/router-layouts/guides/quickstart");
assert.ok(routerMatch, "tsxRouterLayoutsModuleRouter matches dynamic route");
assert.deepEqual(routerMatch[1].params, { section: "guides", slug: "quickstart" });
assert.equal(routerMatch[1].layouts?.length, 1, "discovers cascading _layout.tsx");
const routedPage = await mod.tsxRouterLayoutsLiveView.render(
  { section: "guides", slug: "quickstart", mode: "compact" },
  {
    csrfToken: "csrf-router-token",
    url: new URL("http://localhost/router-layouts/guides/quickstart?mode=compact"),
    uploads: {},
    streams: {},
    live_component: async () => {
      throw new Error("unused");
    },
  }
);
const routedWrapped = await routerMatch[1].layouts[0]({
  children: routedPage,
  params: routerMatch[1].params,
  url: new URL("http://localhost/router-layouts/guides/quickstart?mode=compact"),
});
assert.ok(routedWrapped instanceof HtmlSafeString, "layout wraps page as HtmlSafeString");
assert.ok(routedWrapped.toString().includes('id="tsx-router-shell"'), "renders cascading layout shell");
assert.ok(routedWrapped.toString().includes("guides/quickstart (compact)"), "renders typed route params");

console.log("Verified TSX examples compile, typecheck, and render cleanly.");
