import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { encodeTemplateStatics, HtmlSafeString } from "liveviewjs";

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

console.log("Verified TSX examples compile, typecheck, and render cleanly.");
