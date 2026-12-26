#!/usr/bin/env node

import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");

export function parseToolVersions(content) {
  const versions = {};
  for (const rawLine of String(content ?? "").split(/\r?\n/)) {
    const line = rawLine.replace(/#.*$/, "").trim();
    if (!line) continue;
    const parts = line.split(/\s+/);
    if (parts.length >= 2) {
      versions[parts[0]] = parts[1];
    }
  }
  return versions;
}

export function extractSemverParts(version) {
  if (typeof version !== "string") return null;
  const trimmed = version.trim().replace(/^v/i, "");
  const match = trimmed.match(/(\d+)(?:\.(\d+))?(?:\.(\d+))?/);
  if (!match) return null;
  return {
    major: Number.parseInt(match[1], 10),
    minor: match[2] !== undefined ? Number.parseInt(match[2], 10) : null,
    patch: match[3] !== undefined ? Number.parseInt(match[3], 10) : null,
  };
}

export function checkVersionMatch(actual, expected, precision = "major") {
  const actualParts = extractSemverParts(actual);
  const expectedParts = extractSemverParts(expected);
  if (!actualParts || !expectedParts) return false;
  if (actualParts.major !== expectedParts.major) return false;
  if (precision === "major") return true;
  if (actualParts.minor !== expectedParts.minor) return false;
  if (precision === "major.minor") return true;
  if (precision === "exact") {
    return actualParts.patch === expectedParts.patch;
  }
  return false;
}

function runCapture(command, args = [], options = {}) {
  try {
    const stdout = execFileSync(command, args, {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
      ...options,
    });
    return { ok: true, stdout: stdout.trim() };
  } catch (error) {
    return {
      ok: false,
      stdout: typeof error.stdout === "string" ? error.stdout.trim() : "",
      stderr: typeof error.stderr === "string" ? error.stderr.trim() : "",
      code: error.code,
    };
  }
}

function commandExists(command) {
  const result = spawnSync("which", [command], { stdio: "ignore" });
  return result.status === 0;
}

function runInherited(command, args, options = {}) {
  const result = spawnSync(command, args, {
    stdio: "inherit",
    ...options,
  });
  if (result.error) {
    throw result.error;
  }
  if (result.status !== 0) {
    throw new Error(`Command failed (${result.status}): ${command} ${args.join(" ")}`);
  }
}

function checkPlaywrightChromium(repoRoot) {
  const recorderDir = resolve(repoRoot, "compatibility/recorder");
  const recorderNodeModules = resolve(recorderDir, "node_modules");
  if (!existsSync(recorderNodeModules)) {
    return {
      name: "playwright chromium",
      status: "MISSING",
      detail: "compatibility/recorder/node_modules not installed",
    };
  }

  const probe = runCapture(
    process.execPath,
    [
      "-e",
      'import("playwright").then(({ chromium }) => process.stdout.write(chromium.executablePath() ?? ""))',
    ],
    { cwd: recorderDir },
  );

  if (!probe.ok || !probe.stdout) {
    return {
      name: "playwright chromium",
      status: "MISSING",
      detail: "unable to resolve chromium.executablePath()",
    };
  }

  if (!existsSync(probe.stdout)) {
    return {
      name: "playwright chromium",
      status: "MISSING",
      detail: `binary missing at ${probe.stdout}`,
    };
  }

  return {
    name: "playwright chromium",
    status: "OK",
    detail: probe.stdout,
  };
}

export function collectDoctorChecks(repoRoot = root) {
  const toolVersionsPath = resolve(repoRoot, ".tool-versions");
  const toolVersions = existsSync(toolVersionsPath)
    ? parseToolVersions(readFileSync(toolVersionsPath, "utf8"))
    : {};

  const checks = [];

  // Node
  const expectedNode = toolVersions.nodejs ?? "24.12.0";
  const nodeRun = runCapture("node", ["-v"]);
  if (!nodeRun.ok) {
    checks.push({
      name: "node",
      kind: "runtime",
      status: "MISSING",
      detail: `expected major ${extractSemverParts(expectedNode)?.major ?? expectedNode}`,
    });
  } else if (!checkVersionMatch(nodeRun.stdout, expectedNode, "major")) {
    checks.push({
      name: "node",
      kind: "runtime",
      status: "MISMATCH",
      detail: `found ${nodeRun.stdout}, expected major ${extractSemverParts(expectedNode)?.major} (.tool-versions: ${expectedNode})`,
    });
  } else {
    checks.push({
      name: "node",
      kind: "runtime",
      status: "OK",
      detail: `${nodeRun.stdout} (expected ${expectedNode})`,
    });
  }

  // npm
  const npmRun = runCapture("npm", ["-v"]);
  checks.push(
    npmRun.ok
      ? { name: "npm", kind: "runtime", status: "OK", detail: `v${npmRun.stdout}` }
      : { name: "npm", kind: "runtime", status: "MISSING", detail: "npm not found on PATH" },
  );

  // Erlang / OTP
  const expectedErlang = toolVersions.erlang ?? "28.1.1";
  const erlRun = runCapture("erl", [
    "-noshell",
    "-eval",
    'io:format("~s", [erlang:system_info(otp_release)]), halt().',
  ]);
  if (!erlRun.ok) {
    checks.push({
      name: "erl",
      kind: "runtime",
      status: "MISSING",
      detail: `expected OTP ${extractSemverParts(expectedErlang)?.major ?? expectedErlang}`,
    });
  } else if (!checkVersionMatch(erlRun.stdout, expectedErlang, "major")) {
    checks.push({
      name: "erl",
      kind: "runtime",
      status: "MISMATCH",
      detail: `found OTP ${erlRun.stdout}, expected OTP ${extractSemverParts(expectedErlang)?.major} (.tool-versions: ${expectedErlang})`,
    });
  } else {
    checks.push({
      name: "erl",
      kind: "runtime",
      status: "OK",
      detail: `OTP ${erlRun.stdout} (expected ${expectedErlang})`,
    });
  }

  // Elixir
  const expectedElixir = toolVersions.elixir ?? "1.19.5-otp-28";
  const elixirRun = runCapture("elixir", ["-v"]);
  const elixirVersion = elixirRun.stdout.match(/Elixir\s+(\d+\.\d+\.\d+)/)?.[1] ?? "";
  if (!elixirRun.ok || !elixirVersion) {
    checks.push({
      name: "elixir",
      kind: "runtime",
      status: "MISSING",
      detail: `expected ${expectedElixir}`,
    });
  } else if (!checkVersionMatch(elixirVersion, expectedElixir, "major.minor")) {
    checks.push({
      name: "elixir",
      kind: "runtime",
      status: "MISMATCH",
      detail: `found ${elixirVersion}, expected ${expectedElixir}`,
    });
  } else {
    checks.push({
      name: "elixir",
      kind: "runtime",
      status: "OK",
      detail: `${elixirVersion} (expected ${expectedElixir})`,
    });
  }

  // Mix
  const mixRun = runCapture("mix", ["--version"]);
  const mixVersion = mixRun.stdout.match(/Mix\s+(\d+\.\d+\.\d+)/)?.[1] ?? "";
  if (!mixRun.ok || !mixVersion) {
    checks.push({
      name: "mix",
      kind: "runtime",
      status: "MISSING",
      detail: `expected ${expectedElixir}`,
    });
  } else if (!checkVersionMatch(mixVersion, expectedElixir, "major.minor")) {
    checks.push({
      name: "mix",
      kind: "runtime",
      status: "MISMATCH",
      detail: `found ${mixVersion}, expected ${expectedElixir}`,
    });
  } else {
    checks.push({
      name: "mix",
      kind: "runtime",
      status: "OK",
      detail: mixVersion,
    });
  }

  // Bun
  const bunRun = runCapture("bun", ["--version"]);
  checks.push(
    bunRun.ok
      ? { name: "bun", kind: "runtime", status: "OK", detail: bunRun.stdout }
      : { name: "bun", kind: "runtime", status: "MISSING", detail: "bun not found on PATH" },
  );

  // Cloudflare workerd (installed via compatibility/liveviewjs npm dependencies)
  const workerdBin = resolve(repoRoot, "compatibility/liveviewjs/node_modules/.bin/workerd");
  const workerdRun = existsSync(workerdBin) ? runCapture(workerdBin, ["--version"]) : { ok: false, stdout: "" };
  const workerdVersion = workerdRun.stdout.split("\n")[0]?.trim();
  checks.push(
    workerdRun.ok && workerdVersion
      ? { name: "workerd", kind: "artifact", status: "OK", detail: workerdVersion }
      : { name: "workerd", kind: "artifact", status: "MISSING", detail: "compatibility/liveviewjs/node_modules/.bin/workerd not installed" },
  );

  // Installed project artifacts
  const requiredArtifacts = [
    "compatibility/phoenix/deps",
    "compatibility/phoenix/assets/node_modules",
    "compatibility/liveviewjs/node_modules",
    "compatibility/liveviewjs/build/server.cjs",
    "compatibility/liveviewjs/build/server-bun.mjs",
    "compatibility/liveviewjs/build/server-workerd.mjs",
    "compatibility/liveviewjs/build/workerd.capnp",
    "compatibility/recorder/node_modules",
  ];

  for (const relPath of requiredArtifacts) {
    const absPath = resolve(repoRoot, relPath);
    checks.push({
      name: relPath,
      kind: "artifact",
      status: existsSync(absPath) ? "OK" : "MISSING",
      detail: existsSync(absPath) ? "present" : "not installed/built",
    });
  }

  checks.push({
    ...checkPlaywrightChromium(repoRoot),
    kind: "artifact",
  });

  return checks;
}

export function printDoctorReport(checks) {
  const nameWidth = Math.max(...checks.map((c) => c.name.length), 12);
  console.log("Compatibility Doctor Report");
  console.log("=".repeat(nameWidth + 24));
  for (const check of checks) {
    const badge = `[${check.status}]`.padEnd(10);
    console.log(`${badge} ${check.name.padEnd(nameWidth)}  ${check.detail}`);
  }
  console.log("=".repeat(nameWidth + 24));
}

function installMissingRuntimes(checks, repoRoot) {
  const missingRuntimes = checks.filter((c) => c.kind === "runtime" && c.status !== "OK");
  if (missingRuntimes.length === 0) return;

  const missingNames = new Set(missingRuntimes.map((c) => c.name));
  console.log(`Missing or mismatched runtimes: ${[...missingNames].join(", ")}`);

  if (commandExists("mise")) {
    console.log("Installing toolchains via mise...");
    runInherited("mise", ["install"], { cwd: repoRoot });
    return;
  }

  if (commandExists("asdf")) {
    console.log("Installing toolchains via asdf...");
    runInherited("asdf", ["install"], { cwd: repoRoot });
    return;
  }

  if (process.platform === "darwin" && commandExists("brew")) {
    const formulae = [];
    if (missingNames.has("erl") || missingNames.has("elixir") || missingNames.has("mix")) {
      formulae.push("elixir");
    }
    if (missingNames.has("node") || missingNames.has("npm")) {
      formulae.push("node@24");
    }
    if (missingNames.has("bun")) {
      formulae.push("oven-sh/bun/bun");
    }
    if (formulae.length > 0) {
      console.log(`Installing missing formulae via Homebrew: ${formulae.join(", ")}`);
      runInherited("brew", ["install", ...formulae], { cwd: repoRoot });
    }
    return;
  }

  console.error(
    [
      "Unable to automatically install missing runtimes (no mise, asdf, or Homebrew detected).",
      "Please install the required toolchains manually:",
      "  - Erlang/OTP 28 & Elixir 1.19 (see .tool-versions or https://elixir-lang.org/install.html)",
      "  - Node.js 24 (https://nodejs.org/)",
      "  - Bun (https://bun.sh/docs/installation)",
    ].join("\n"),
  );
  process.exit(1);
}

function runDoctor(repoRoot = root) {
  const checks = collectDoctorChecks(repoRoot);
  printDoctorReport(checks);
  const failures = checks.filter((c) => c.status !== "OK");
  if (failures.length > 0) {
    console.error('\nRun "npm run compatibility:bootstrap" to install missing dependencies');
    return 1;
  }
  console.log("\nAll compatibility checks passed.");
  return 0;
}

function runInstall(repoRoot = root) {
  const initialChecks = collectDoctorChecks(repoRoot);
  installMissingRuntimes(initialChecks, repoRoot);

  const phoenixDir = resolve(repoRoot, "compatibility/phoenix");
  console.log("Ensuring Hex and Rebar are installed...");
  runInherited("mix", ["local.hex", "--force", "--if-missing"], { cwd: phoenixDir });
  runInherited("mix", ["local.rebar", "--force", "--if-missing"], { cwd: phoenixDir });

  console.log("Running npm run compatibility:setup...");
  runInherited("npm", ["run", "compatibility:setup"], { cwd: repoRoot });

  console.log("Installing Playwright Chromium browser...");
  runInherited("npm", ["--prefix", "compatibility/recorder", "exec", "playwright", "install", "chromium"], {
    cwd: repoRoot,
  });

  console.log("\nRe-running compatibility doctor verification...");
  return runDoctor(repoRoot);
}

function main() {
  const mode = process.argv[2] ?? "--check";
  if (mode === "--check") {
    process.exit(runDoctor(root));
  } else if (mode === "--install") {
    process.exit(runInstall(root));
  } else {
    console.error("Usage: node scripts/compatibility-bootstrap.mjs [--check|--install]");
    process.exit(2);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main();
}
