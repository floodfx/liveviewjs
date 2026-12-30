import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const scriptsDir = dirname(fileURLToPath(import.meta.url));
const buildDir = resolve(scriptsDir, "../build");
const sitemapPath = resolve(buildDir, "sitemap.xml");
const examplesDir = resolve(buildDir, "examples");
const siteUrl = "https://www.liveviewjs.com";

assert.ok(existsSync(sitemapPath), "build/sitemap.xml must exist before injecting examples URLs");
assert.ok(existsSync(examplesDir), "build/examples must exist before injecting examples URLs");

function findIndexHtmlRoutes(dir, found = []) {
  for (const entry of readdirSync(dir, { withFileTypes: true }).sort((a, b) =>
    a.name.localeCompare(b.name)
  )) {
    const full = resolve(dir, entry.name);
    if (entry.isDirectory()) {
      findIndexHtmlRoutes(full, found);
    } else if (entry.name === "index.html") {
      const relDir = relative(examplesDir, dirname(full)).replace(/\\/g, "/");
      const urlPath = relDir ? `/examples/${relDir}/` : "/examples/";
      found.push(`${siteUrl}${urlPath}`);
    }
  }
  return found;
}

const sitemap = readFileSync(sitemapPath, "utf8");
const routes = findIndexHtmlRoutes(examplesDir);
const missingEntries = routes
  .filter((loc) => !sitemap.includes(`<loc>${loc}</loc>`))
  .map((loc) => `<url><loc>${loc}</loc><changefreq>weekly</changefreq><priority>0.7</priority></url>`);

if (missingEntries.length > 0) {
  assert.ok(sitemap.includes("</urlset>"), "build/sitemap.xml must contain closing </urlset>");
  const updated = sitemap.replace("</urlset>", `${missingEntries.join("")}</urlset>`);
  writeFileSync(sitemapPath, updated, "utf8");
  console.log(`Injected ${missingEntries.length} /examples/* URLs into build/sitemap.xml`);
}
