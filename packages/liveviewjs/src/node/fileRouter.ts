import { readdirSync } from "node:fs";
import { createRequire } from "node:module";
import { join, relative, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import {
  createModuleMapRouter,
  CreateModuleMapRouterOptions,
  isIgnoredRouteFile,
  LiveViewModuleRouter,
  RouteModule,
} from "../server/live/router";

/**
 * Recursively scans a directory on disk and returns normalized POSIX relative paths
 * for all route and `_layout` files (skipping tests, `.d.ts`, and private `_` files/dirs).
 */
export function scanRouteFiles(routesDir: string): string[] {
  const root = resolve(routesDir);
  const found: string[] = [];

  function walk(currentDir: string): void {
    const entries = readdirSync(currentDir, { withFileTypes: true }).sort((a, b) =>
      a.name.localeCompare(b.name)
    );
    for (const entry of entries) {
      const fullPath = join(currentDir, entry.name);
      if (entry.isDirectory()) {
        if (entry.name.startsWith("_") || entry.name === "node_modules") {
          continue;
        }
        walk(fullPath);
        continue;
      }
      if (!entry.isFile()) continue;
      const rel = relative(root, fullPath).replace(/\\/g, "/");
      if (!isIgnoredRouteFile(rel)) {
        found.push(rel);
      }
    }
  }

  walk(root);
  return found;
}

export interface CreateFileSystemRouterOptions extends CreateModuleMapRouterOptions {
  /** Optional custom synchronous module loader (useful in tests or custom bundlers). */
  requireFn?: (absPath: string) => unknown;
}

/**
 * Synchronously loads a directory of route and `_layout` modules from disk (Node.js)
 * and builds a deterministic `LiveViewModuleRouter`.
 */
export function createFileSystemRouter(
  routesDir: string,
  options: CreateFileSystemRouterOptions = {}
): LiveViewModuleRouter {
  const root = resolve(routesDir);
  const files = scanRouteFiles(root);
  const loader = options.requireFn ?? createRequire(join(root, "index.js"));
  const moduleMap: Record<string, RouteModule> = {};
  for (const relPath of files) {
    const absPath = join(root, relPath);
    moduleMap[relPath] = loader(absPath) as RouteModule;
  }
  return createModuleMapRouter(moduleMap, { prefix: options.prefix });
}

export interface CreateFileSystemRouterAsyncOptions extends CreateModuleMapRouterOptions {
  /** Optional custom async module importer (defaults to dynamic `import(fileUrl)`). */
  importFn?: (fileUrl: string) => Promise<unknown>;
}

/**
 * Asynchronously loads a directory of ESM route and `_layout` modules from disk (Node.js)
 * and builds a deterministic `LiveViewModuleRouter`.
 */
export async function createFileSystemRouterAsync(
  routesDir: string,
  options: CreateFileSystemRouterAsyncOptions = {}
): Promise<LiveViewModuleRouter> {
  const root = resolve(routesDir);
  const files = scanRouteFiles(root);
  const importer =
    options.importFn ??
    ((fileUrl: string) => import(/* webpackIgnore: true */ fileUrl) as Promise<unknown>);
  const moduleMap: Record<string, RouteModule> = {};
  for (const relPath of files) {
    const absPath = join(root, relPath);
    moduleMap[relPath] = (await importer(pathToFileURL(absPath).href)) as RouteModule;
  }
  return createModuleMapRouter(moduleMap, { prefix: options.prefix });
}
