#!/usr/bin/env node

import { readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const pkgPath = resolve(root, "packages/liveviewjs/package.json");
const compatibilityPath = resolve(root, "compatibility/liveview.json");

const pkg = JSON.parse(readFileSync(pkgPath, "utf8"));
const compatibilityRaw = readFileSync(compatibilityPath, "utf8");
const compatibility = JSON.parse(compatibilityRaw);

if (compatibility.release?.liveViewJsVersion !== pkg.version) {
  compatibility.release = {
    ...compatibility.release,
    liveViewJsVersion: pkg.version,
  };
  writeFileSync(compatibilityPath, `${JSON.stringify(compatibility, null, 2)}\n`, "utf8");
  console.log(`Synced compatibility/liveview.json release.liveViewJsVersion -> ${pkg.version}`);
}
