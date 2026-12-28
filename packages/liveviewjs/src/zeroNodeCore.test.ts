import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { parse } from "@babel/parser";

const NODE_BUILTINS = new Set([
  "assert",
  "async_hooks",
  "buffer",
  "child_process",
  "cluster",
  "crypto",
  "dgram",
  "diagnostics_channel",
  "dns",
  "events",
  "fs",
  "http",
  "http2",
  "https",
  "inspector",
  "module",
  "net",
  "os",
  "path",
  "perf_hooks",
  "process",
  "querystring",
  "readline",
  "stream",
  "string_decoder",
  "timers",
  "tls",
  "tty",
  "url",
  "util",
  "v8",
  "vm",
  "worker_threads",
  "zlib",
]);

function isNodeBuiltinSpecifier(specifier: string): boolean {
  if (specifier.startsWith("node:")) {
    return true;
  }
  const root = specifier.split("/")[0];
  return NODE_BUILTINS.has(root);
}

function collectSourceFiles(dir: string): string[] {
  const results: string[] = [];
  for (const entry of readdirSync(dir)) {
    const fullPath = join(dir, entry);
    const stat = statSync(fullPath);
    if (stat.isDirectory()) {
      // Skip test-only helper directories
      if (entry === "test" || entry === "__snapshots__") {
        continue;
      }
      results.push(...collectSourceFiles(fullPath));
    } else if (
      (entry.endsWith(".ts") || entry.endsWith(".tsx")) &&
      !entry.endsWith(".test.ts") &&
      !entry.endsWith(".test.tsx")
    ) {
      results.push(fullPath);
    }
  }
  return results;
}

function collectImportSpecifiers(code: string): string[] {
  const ast = parse(code, {
    sourceType: "module",
    plugins: ["typescript", "jsx"],
  });
  const specifiers: string[] = [];

  function walk(node: any): void {
    if (!node || typeof node !== "object") {
      return;
    }
    if (
      (node.type === "ImportDeclaration" ||
        node.type === "ExportAllDeclaration" ||
        node.type === "ExportNamedDeclaration") &&
      node.source &&
      typeof node.source.value === "string"
    ) {
      specifiers.push(node.source.value);
    } else if (
      node.type === "CallExpression" &&
      ((node.callee?.type === "Import" && node.arguments?.[0]?.type === "StringLiteral") ||
        (node.callee?.type === "Identifier" &&
          node.callee.name === "require" &&
          node.arguments?.[0]?.type === "StringLiteral"))
    ) {
      specifiers.push(node.arguments[0].value);
    }
    for (const key of Object.keys(node)) {
      if (key === "loc" || key === "start" || key === "end") continue;
      const val = node[key];
      if (Array.isArray(val)) {
        for (const item of val) {
          walk(item);
        }
      } else if (val && typeof val.type === "string") {
        walk(val);
      }
    }
  }

  walk(ast.program);
  return specifiers;
}

describe("Zero-Node core purity", () => {
  const srcRoot = resolve(__dirname);
  const coreDirs = ["server", "jsx", "web", "wasm"];

  it("has zero node:* or Node built-in imports across src/server, src/jsx, src/web, and src/wasm", () => {
    const violations: string[] = [];
    let checkedFileCount = 0;

    for (const dir of coreDirs) {
      const files = collectSourceFiles(join(srcRoot, dir));
      for (const file of files) {
        checkedFileCount++;
        const code = readFileSync(file, "utf8");
        const specifiers = collectImportSpecifiers(code);
        for (const specifier of specifiers) {
          if (isNodeBuiltinSpecifier(specifier)) {
            violations.push(`${relative(srcRoot, file)} imports "${specifier}"`);
          }
        }
      }
    }

    expect(checkedFileCount).toBeGreaterThan(20);
    expect(violations).toEqual([]);
  });
});
