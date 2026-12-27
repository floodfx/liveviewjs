import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const scriptsDir = dirname(fileURLToPath(import.meta.url));
const buildDir = resolve(scriptsDir, "../build");

const llmsTxtPath = resolve(buildDir, "llms.txt");
const llmsFullPath = resolve(buildDir, "llms-full.txt");
const llmsMirrorDir = resolve(buildDir, "llms");

assert.ok(existsSync(llmsTxtPath), "build/llms.txt must exist");
assert.ok(existsSync(llmsFullPath), "build/llms-full.txt must exist");
assert.ok(existsSync(llmsMirrorDir), "build/llms/ raw .md mirror directory must exist");

const llmsTxt = readFileSync(llmsTxtPath, "utf8");
const llmsTxtBytes = Buffer.byteLength(llmsTxt, "utf8");
assert.ok(llmsTxtBytes < 4096, `build/llms.txt must be < 4096 bytes (got ${llmsTxtBytes})`);
assert.ok(llmsTxt.includes("liveviewjs/web"), "build/llms.txt must list subpath exports");
assert.ok(llmsTxt.includes("useState"), "build/llms.txt must include anti-hallucination guardrail");

const llmsFull = readFileSync(llmsFullPath, "utf8");
assert.ok(llmsFull.includes("Anti-Hallucination Guardrails"), "build/llms-full.txt must include guardrails");
assert.ok(llmsFull.includes("Appendix: Protocol & Compatibility"), "build/llms-full.txt must include compatibility appendix");
assert.ok(llmsFull.includes("Capability Parity Ledger"), "build/llms-full.txt must include capability ledger");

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
  `Verified Docusaurus build agent artifacts: build/llms.txt (${llmsTxtBytes} bytes), build/llms-full.txt (${Buffer.byteLength(llmsFull, "utf8")} bytes), and ${mirrorCount} raw .md mirrors.`
);
