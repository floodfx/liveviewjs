import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const scriptsDir = dirname(fileURLToPath(import.meta.url));
const buildDir = resolve(scriptsDir, "../build");

const llmsTxtPath = resolve(buildDir, "llms.txt");
const llmsFullPath = resolve(buildDir, "llms-full.txt");
const llmsMirrorDir = resolve(buildDir, "llms");
const uiRegistryPath = resolve(buildDir, "ui-registry.json");

assert.ok(existsSync(llmsTxtPath), "build/llms.txt must exist");
assert.ok(existsSync(llmsFullPath), "build/llms-full.txt must exist");
assert.ok(existsSync(llmsMirrorDir), "build/llms/ raw .md mirror directory must exist");
assert.ok(existsSync(uiRegistryPath), "build/ui-registry.json must exist");

const llmsTxt = readFileSync(llmsTxtPath, "utf8");
const llmsTxtBytes = Buffer.byteLength(llmsTxt, "utf8");
assert.ok(llmsTxtBytes < 4096, `build/llms.txt must be < 4096 bytes (got ${llmsTxtBytes})`);
assert.ok(llmsTxt.includes("liveviewjs/web"), "build/llms.txt must list subpath exports");
assert.ok(llmsTxt.includes("liveviewjs/wasm"), "build/llms.txt must list liveviewjs/wasm subpath export");
assert.ok(llmsTxt.includes("useState"), "build/llms.txt must include anti-hallucination guardrail");
assert.ok(llmsTxt.includes("components/index.md"), "build/llms.txt must link components/index.md");
assert.ok(llmsTxt.includes("ui-registry.json"), "build/llms.txt must link ui-registry.json");

const uiRegistry = JSON.parse(readFileSync(uiRegistryPath, "utf8"));
assert.equal(uiRegistry.minVersion, "1.3.0", "ui-registry.json must specify minVersion");
assert.equal(uiRegistry.tailwindVersion, "4", "ui-registry.json must specify tailwindVersion");
assert.equal(uiRegistry.installCommands?.core, "npx liveviewjs add --core");
assert.equal(uiRegistry.installCommands?.ai, "npx liveviewjs add --ai");
assert.ok(
  Array.isArray(uiRegistry.components) && uiRegistry.components.length >= 37,
  "build/ui-registry.json must contain >= 37 components"
);
const dialogEntry = uiRegistry.components.find((c) => c.name === "dialog");
assert.ok(dialogEntry?.exports?.includes("showDialog"), "ui-registry.json dialog entry must list exports");
assert.ok(dialogEntry?.usage?.includes("showDialog("), "ui-registry.json dialog entry must include usage");
assert.equal(dialogEntry?.docsUrl, "https://www.liveviewjs.com/docs/components/core/dialog");
assert.equal(dialogEntry?.llmsUrl, "https://www.liveviewjs.com/llms/components/core/dialog.md");
for (const docHtml of [
  "docs/components.html",
  "docs/components/cli.html",
  "docs/components/theming.html",
  "docs/components/core/button.html",
  "docs/components/ai/tool.html",
]) {
  assert.ok(existsSync(resolve(buildDir, docHtml)), `build/${docHtml} must exist`);
}
for (const docMirror of [
  "components/index.md",
  "components/cli.md",
  "components/theming.md",
  "components/core/button.md",
  "components/ai/tool.md",
]) {
  assert.ok(existsSync(resolve(llmsMirrorDir, docMirror)), `build/llms/${docMirror} must exist`);
}
for (const aiName of [
  "conversation",
  "message",
  "prompt-input",
  "suggestion",
  "trace",
  "code-block",
  "reasoning",
  "tool",
  "confirmation",
  "plan",
  "queue",
  "sources",
  "context",
  "checkpoint",
  "artifact",
  "shimmer",
]) {
  assert.ok(
    uiRegistry.components.some((c) => c.name === aiName && c.category === "ai"),
    `build/ui-registry.json must include AI component "${aiName}"`
  );
}
assert.ok(
  existsSync(resolve(llmsMirrorDir, "misc/ui-components.md")),
  "build/llms/misc/ui-components.md must exist"
);

const llmsFull = readFileSync(llmsFullPath, "utf8");
assert.ok(llmsFull.includes("Anti-Hallucination Guardrails"), "build/llms-full.txt must include guardrails");
assert.ok(llmsFull.includes("Appendix: Protocol & Compatibility"), "build/llms-full.txt must include compatibility appendix");
assert.ok(llmsFull.includes("Capability Parity Ledger"), "build/llms-full.txt must include capability ledger");
assert.ok(!llmsFull.includes("<LiveExample"), "build/llms-full.txt must not contain raw <LiveExample> MDX tags");
assert.ok(!llmsFull.includes("import LiveExample"), "build/llms-full.txt must not contain raw LiveExample imports");

const introMirror = readFileSync(resolve(llmsMirrorDir, "overview/introduction.md"), "utf8");
assert.ok(!introMirror.includes("<LiveExample"), "build/llms/overview/introduction.md must strip <LiveExample> tags");
assert.ok(
  introMirror.includes("https://www.liveviewjs.com/examples/counter/"),
  "build/llms/overview/introduction.md must include clean Markdown link to interactive counter demo"
);

const requiredExampleAssets = [
  "examples/index.html",
  "examples/counter/index.html",
  "examples/uploads/index.html",
  "examples/assets/client-wasm.js",
  "examples/assets/worker-wasm.js",
  "examples/assets/sqlite3.wasm",
];
for (const relPath of requiredExampleAssets) {
  assert.ok(
    existsSync(resolve(buildDir, relPath)),
    `build/${relPath} must exist in production Docusaurus build output`
  );
}

function countMd(dir) {
  let count = 0;
  for (const entry of readdirSync(dir)) {
    const full = resolve(dir, entry);
    if (statSync(full).isDirectory()) count += countMd(full);
    else if (entry.endsWith(".md")) count += 1;
  }
  return count;
}

const mirrorCount = countMd(llmsMirrorDir);
assert.ok(mirrorCount >= 20, `Expected >= 20 raw .md mirrors in build/llms/, found ${mirrorCount}`);

console.log(
  `Verified Docusaurus build agent & WASM gallery artifacts: build/llms.txt (${llmsTxtBytes} bytes), build/llms-full.txt (${Buffer.byteLength(llmsFull, "utf8")} bytes), ${mirrorCount} raw .md mirrors, and ${requiredExampleAssets.length} static WASM gallery assets.`
);

// Verify SEO, OpenGraph, Twitter Card, robots.txt, sitemap.xml, and JSON-LD
const robotsPath = resolve(buildDir, "robots.txt");
const ogCardPath = resolve(buildDir, "img/og-card.png");
const sitemapPath = resolve(buildDir, "sitemap.xml");
assert.ok(existsSync(robotsPath), "build/robots.txt must exist");
assert.ok(
  readFileSync(robotsPath, "utf8").includes("Sitemap: https://www.liveviewjs.com/sitemap.xml"),
  "build/robots.txt must declare Sitemap URL"
);
assert.ok(existsSync(ogCardPath), "build/img/og-card.png must exist");

const sitemap = readFileSync(sitemapPath, "utf8");
assert.ok(!sitemap.includes("/blog"), "build/sitemap.xml must not include disabled sample /blog URLs");
for (const expectedLoc of [
  "https://www.liveviewjs.com/docs/components",
  "https://www.liveviewjs.com/examples/",
  "https://www.liveviewjs.com/examples/ui-components/",
  "https://www.liveviewjs.com/examples/ai-components/",
]) {
  assert.ok(sitemap.includes(`<loc>${expectedLoc}</loc>`), `build/sitemap.xml must include ${expectedLoc}`);
}

const homeHtml = readFileSync(resolve(buildDir, "index.html"), "utf8");
assert.ok(
  homeHtml.includes('application/ld+json') &&
    homeHtml.includes('"SoftwareApplication"') &&
    homeHtml.includes('"WebSite"'),
  "build/index.html must include WebSite and SoftwareApplication JSON-LD"
);

for (const pagePath of [
  "index.html",
  "playground.html",
  "docs/components.html",
  "docs/components/cli.html",
  "docs/components/theming.html",
  "docs/misc/protocol-and-compatibility.html",
  "examples/index.html",
  "examples/ui-components/index.html",
  "examples/ai-components/index.html",
]) {
  const html = readFileSync(resolve(buildDir, pagePath), "utf8");
  const descMatch = /<meta[^>]*name="description"[^>]*content="([^"]*)"/i.exec(html);
  assert.ok(descMatch && descMatch[1].trim().length >= 20, `${pagePath} must have a meaningful meta description`);
  assert.ok(!descMatch[1].includes("{/"), `${pagePath} meta description must not leak JSX comments`);
  assert.ok(
    html.includes("https://www.liveviewjs.com/img/og-card.png"),
    `${pagePath} must reference og-card.png`
  );
  assert.ok(/rel="canonical"/i.test(html), `${pagePath} must include canonical link`);
  assert.ok(/href="\/llms\.txt"/i.test(html), `${pagePath} must link /llms.txt`);
}

assert.ok(
  /<title[^>]*>[\s\S]*Core UI Components[\s\S]*<\/title>/i.test(
    readFileSync(resolve(buildDir, "examples/ui-components/index.html"), "utf8")
  ),
  "build/examples/ui-components/index.html must have Core UI Components in <title>"
);
assert.ok(
  !/^(?:index|cli|theming|protocol-and-compatibility)\s*\|/.test(
    (/<title[^>]*>([^<]*)<\/title>/i.exec(
      readFileSync(resolve(buildDir, "docs/components.html"), "utf8")
    )?.[1] ?? "").trim()
  ),
  "build/docs/components.html must have a proper title, not raw filename"
);

console.log("Verified SEO, OpenGraph, robots.txt, sitemap.xml, JSON-LD, and /examples/* meta tags.");
