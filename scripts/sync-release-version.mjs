#!/usr/bin/env node

import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const pkgPath = resolve(root, "packages/liveviewjs/package.json");
const compatibilityPath = resolve(root, "compatibility/liveview.json");
const protocolDocPath = resolve(root, "apps/liveviewjs.com/docs/13-misc/protocol-and-compatibility.md");

const pkg = JSON.parse(readFileSync(pkgPath, "utf8"));
const targetVersion = pkg.version;
const compatibility = JSON.parse(readFileSync(compatibilityPath, "utf8"));

if (compatibility.release?.liveViewJsVersion !== targetVersion) {
  compatibility.release = {
    ...compatibility.release,
    liveViewJsVersion: targetVersion,
  };
  writeFileSync(compatibilityPath, `${JSON.stringify(compatibility, null, 2)}\n`, "utf8");
  console.log(`Synced compatibility/liveview.json release.liveViewJsVersion -> ${targetVersion}`);
}

const targetLiveViewVersion = compatibility.target?.phoenixLiveViewVersion;
if (targetLiveViewVersion) {
  const fixturesDir = resolve(root, "compatibility/fixtures/liveviewjs", targetLiveViewVersion);
  if (existsSync(fixturesDir)) {
    let updatedFixtures = 0;
    for (const entry of readdirSync(fixturesDir).sort()) {
      if (!entry.endsWith(".json")) continue;
      const fixturePath = resolve(fixturesDir, entry);
      const fixture = JSON.parse(readFileSync(fixturePath, "utf8"));
      if (fixture.metadata && fixture.metadata.liveViewJsVersion !== targetVersion) {
        fixture.metadata.liveViewJsVersion = targetVersion;
        writeFileSync(fixturePath, `${JSON.stringify(fixture, null, 2)}\n`, "utf8");
        updatedFixtures += 1;
      }
    }
    if (updatedFixtures > 0) {
      console.log(`Synced ${updatedFixtures} fixtures in compatibility/fixtures/liveviewjs/${targetLiveViewVersion}/ -> ${targetVersion}`);
    }
  }
}

if (existsSync(protocolDocPath)) {
  const doc = readFileSync(protocolDocPath, "utf8");
  const updatedDoc = doc.replace(
    /(- \*\*LiveViewJS release\*\*: `)[^`]+(`)/,
    `$1${targetVersion}$2`
  );
  if (updatedDoc !== doc) {
    writeFileSync(protocolDocPath, updatedDoc, "utf8");
    console.log(`Synced protocol-and-compatibility.md LiveViewJS release -> ${targetVersion}`);
  }
}
