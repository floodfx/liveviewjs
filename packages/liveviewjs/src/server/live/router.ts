import type { SessionData } from "../session";
import { HtmlSafeString } from "../templates/htmlSafeString";
import {
  AnyLiveContext,
  AnyLiveEvent,
  AnyLiveInfo,
  LiveContext,
  LiveEvent,
  LiveInfo,
  LiveView,
} from "./liveView";
import type { LiveViewTemplate } from "./types";

/**
 * Type representing parameters extracted from a URL path.
 */
export type PathParams = { [key: string]: string };

type CleanRoutePattern<Pattern extends string> = Pattern extends `${infer Path}?${string}` ? Path : Pattern;

type ExtractSegmentParamKey<Segment extends string> = Segment extends `[...${infer Name}]`
  ? Name
  : Segment extends `[${infer Name}]`
    ? Name
    : Segment extends `:${infer Name}`
      ? Name
      : Segment extends "*"
        ? "*"
        : never;

type ExtractRouteParamKeys<Pattern extends string> =
  CleanRoutePattern<Pattern> extends `${infer Head}/${infer Tail}`
    ? ExtractSegmentParamKey<Head> | ExtractRouteParamKeys<Tail>
    : ExtractSegmentParamKey<CleanRoutePattern<Pattern>>;

/**
 * Extracts typed route parameter names from a route pattern string.
 * Supports `:param`, `[param]`, `[...slug]`, and `*` wildcard segments.
 */
export type ExtractRouteParams<Pattern extends string> = Record<ExtractRouteParamKeys<Pattern>, string>;

/**
 * Props passed to a cascading route layout component.
 */
export interface LayoutProps<TParams extends PathParams = PathParams> {
  children: LiveViewTemplate;
  url?: URL;
  params?: TParams;
  session?: SessionData;
  flash?: Record<string, string>;
}

/**
 * A cascading layout component wrapping a matched LiveView or nested layout.
 */
export type LayoutComponent<TParams extends PathParams = PathParams> = (
  props: LayoutProps<TParams>
) => LiveViewTemplate | Promise<LiveViewTemplate>;

/**
 * Maps a route pattern to a LiveView.
 */
export interface LiveViewRouter {
  [key: string]: LiveView<AnyLiveContext, AnyLiveEvent, AnyLiveInfo, any>;
}

export interface MatchResult<P extends object = PathParams> {
  path: string;
  index: number;
  params: P;
  pattern?: string;
  layouts?: LayoutComponent[];
}

export interface DefineRouteOptions {
  layouts?: LayoutComponent[];
  layout?: false | LayoutComponent | LayoutComponent[];
}

export interface RouteDefinition<
  Pattern extends string = string,
  TContext extends LiveContext = AnyLiveContext,
  TEvents extends LiveEvent = AnyLiveEvent,
  TInfos extends LiveInfo = AnyLiveInfo
> {
  pattern: Pattern;
  view: LiveView<TContext, TEvents, TInfos, ExtractRouteParams<Pattern>>;
  layouts?: LayoutComponent[];
  layout?: false | LayoutComponent | LayoutComponent[];
}

/**
 * Declares a strongly typed route binding a URL pattern to a LiveView whose `mount` / `handleParams`
 * parameters match `ExtractRouteParams<Pattern>`.
 */
export function defineRoute<
  Pattern extends string,
  TContext extends LiveContext = AnyLiveContext,
  TEvents extends LiveEvent = AnyLiveEvent,
  TInfos extends LiveInfo = AnyLiveInfo
>(
  pattern: Pattern,
  view: LiveView<TContext, TEvents, TInfos, ExtractRouteParams<Pattern>>,
  options?: DefineRouteOptions
): RouteDefinition<Pattern, TContext, TEvents, TInfos> {
  return {
    pattern,
    view,
    layouts: options?.layouts,
    layout: options?.layout,
  };
}

const ROUTE_FILE_EXT_RE = /\.(?:tsx|ts|jsx|js|mts|mjs|cts|cjs)$/i;
const TEST_OR_DECL_RE = /\.(?:test|spec)\.[^.]+$|\.d\.ts$/i;
const LAYOUT_BASENAME_RE = /^_layout\.(?:tsx|ts|jsx|js|mts|mjs|cts|cjs)$/i;

/**
 * Resolves the effective outer-to-inner layout chain for a LiveView.
 * When `viewLayout === false`, all inherited directory layouts are suppressed.
 */
export function resolveCascadingLayout(
  routeLayouts: readonly LayoutComponent[],
  viewLayout?: false | LayoutComponent | LayoutComponent[]
): LayoutComponent[] {
  if (viewLayout === false) {
    return [];
  }
  if (typeof viewLayout === "function") {
    return [...routeLayouts, viewLayout];
  }
  if (Array.isArray(viewLayout)) {
    return [...routeLayouts, ...viewLayout];
  }
  return [...routeLayouts];
}

/**
 * Wraps a rendered LiveView template with an outer-to-inner chain of layouts.
 */
export async function applyLayouts(
  view: LiveViewTemplate,
  layouts: readonly LayoutComponent[],
  context: Omit<LayoutProps, "children"> = {}
): Promise<LiveViewTemplate> {
  let current: LiveViewTemplate =
    layouts.length > 0 && view instanceof HtmlSafeString && !view.isRoot
      ? new HtmlSafeString(view.statics, view.dynamics, view.isLiveComponent, true)
      : view;
  for (let i = layouts.length - 1; i >= 0; i--) {
    const wrapped = await layouts[i]({
      ...context,
      children: current,
    });
    current =
      i > 0 && wrapped instanceof HtmlSafeString && !wrapped.isRoot
        ? new HtmlSafeString(wrapped.statics, wrapped.dynamics, wrapped.isLiveComponent, true)
        : wrapped;
  }
  return current;
}

/**
 * Normalizes a relative route file path into a canonical LiveViewJS route pattern.
 *
 * Examples:
 * - `index.tsx` -> `/`
 * - `about.tsx` -> `/about`
 * - `users/index.tsx` -> `/users`
 * - `users/[id].tsx` -> `/users/:id`
 * - `docs/[...slug].tsx` -> `/docs/*`
 */
export function normalizeFilePathToRoute(filePath: string): string {
  const cleaned = filePath
    .replace(/\\/g, "/")
    .replace(/^\.?\//, "")
    .replace(ROUTE_FILE_EXT_RE, "");

  if (!cleaned || cleaned === "index") {
    return "/";
  }

  const rawSegments = cleaned.split("/").filter(Boolean);
  if (rawSegments.length > 0 && rawSegments[rawSegments.length - 1] === "index") {
    rawSegments.pop();
  }

  if (rawSegments.length === 0) {
    return "/";
  }

  const normalizedSegments = rawSegments.map((segment) => {
    const catchAll = /^\[\.\.\.(.+)\]$/.exec(segment);
    if (catchAll) {
      return "*";
    }
    const dynamic = /^\[(.+)\]$/.exec(segment);
    if (dynamic) {
      return `:${dynamic[1]}`;
    }
    return segment;
  });

  return `/${normalizedSegments.join("/")}`;
}

function extractCatchAllParamName(filePathOrPattern: string): string | undefined {
  const cleaned = filePathOrPattern.replace(/\\/g, "/").replace(ROUTE_FILE_EXT_RE, "");
  for (const segment of cleaned.split("/")) {
    const catchAll = /^\[\.\.\.(.+)\]$/.exec(segment);
    if (catchAll) {
      return catchAll[1];
    }
  }
  return undefined;
}

function toUrlPatternPathname(pattern: string): string {
  if (pattern === "/") return "/";
  const segments = pattern.split("/").map((segment, index) => {
    if (index === 0 && segment === "") return "";
    const catchAll = /^\[\.\.\.(.+)\]$/.exec(segment);
    if (catchAll) {
      return "*";
    }
    const dynamic = /^\[(.+)\]$/.exec(segment);
    if (dynamic) {
      return `:${dynamic[1]}`;
    }
    return segment;
  });
  return segments.join("/");
}

function segmentSpecificity(segment: string): number {
  if (segment === "*" || /^\[\.\.\..+\]$/.test(segment)) return 1;
  if (segment.startsWith(":") || /^\[.+\]$/.test(segment) || segment.includes("(")) return 2;
  return 3;
}

/**
 * Comparator for deterministic route matching priority:
 * static segments > dynamic `:param` segments > `*` wildcards.
 */
export function compareRouteSpecificity(a: string, b: string): number {
  const segsA = a.split("/").filter(Boolean);
  const segsB = b.split("/").filter(Boolean);

  const hasWildA = segsA.some((s) => segmentSpecificity(s) === 1);
  const hasWildB = segsB.some((s) => segmentSpecificity(s) === 1);
  if (hasWildA !== hasWildB) {
    return hasWildA ? 1 : -1;
  }

  const minLen = Math.min(segsA.length, segsB.length);
  for (let i = 0; i < minLen; i++) {
    const rankA = segmentSpecificity(segsA[i]);
    const rankB = segmentSpecificity(segsB[i]);
    if (rankA !== rankB) {
      return rankB - rankA;
    }
  }

  const staticCountA = segsA.filter((s) => segmentSpecificity(s) === 3).length;
  const staticCountB = segsB.filter((s) => segmentSpecificity(s) === 3).length;
  if (staticCountA !== staticCountB) {
    return staticCountB - staticCountA;
  }

  if (segsA.length !== segsB.length) {
    return segsB.length - segsA.length;
  }

  return a.localeCompare(b);
}

/**
 * Returns a deterministically sorted copy of routes ordered from most specific to least specific.
 */
export function sortRoutes<T extends string | { pattern: string }>(routes: readonly T[]): T[] {
  return [...routes].sort((a, b) => {
    const patternA = typeof a === "string" ? a : a.pattern;
    const patternB = typeof b === "string" ? b : b.pattern;
    return compareRouteSpecificity(patternA, patternB);
  });
}

export interface RouteModule {
  default?: LiveView<any, any, any, any> | LayoutComponent<any>;
  liveView?: LiveView<any, any, any, any>;
  layout?: LayoutComponent<any>;
}

export const MODULE_ROUTER_SYMBOL = Symbol.for("liveviewjs.moduleRouter");

export interface CompiledRouteEntry {
  pattern: string;
  urlPattern: string;
  view: LiveView<AnyLiveContext, AnyLiveEvent, AnyLiveInfo, any>;
  layouts: LayoutComponent[];
  catchAllParam?: string;
}

export interface LiveViewModuleRouter {
  readonly [MODULE_ROUTER_SYMBOL]: true;
  readonly routes: readonly CompiledRouteEntry[];
  match(pathname: string): [LiveView<AnyLiveContext, AnyLiveEvent, AnyLiveInfo, any>, MatchResult<PathParams>] | undefined;
}

export type LiveViewRouterInput = LiveViewRouter | LiveViewModuleRouter;

export function isModuleRouter(router: LiveViewRouterInput): router is LiveViewModuleRouter {
  return typeof router === "object" && router !== null && MODULE_ROUTER_SYMBOL in router;
}

function isLiveViewValue(value: unknown): value is LiveView<AnyLiveContext, AnyLiveEvent, AnyLiveInfo, any> {
  return (
    typeof value === "object" &&
    value !== null &&
    typeof (value as LiveView).render === "function" &&
    typeof (value as LiveView).mount === "function"
  );
}

function extractLayoutFromModule(mod: RouteModule | LayoutComponent<any> | unknown): LayoutComponent | undefined {
  if (typeof mod === "function") {
    return mod as LayoutComponent;
  }
  if (typeof mod === "object" && mod !== null) {
    const candidate = (mod as RouteModule).layout ?? (mod as RouteModule).default;
    if (typeof candidate === "function") {
      return candidate as LayoutComponent;
    }
  }
  return undefined;
}

function extractLiveViewFromModule(
  mod: RouteModule | LiveView<any, any, any, any> | unknown
): LiveView<AnyLiveContext, AnyLiveEvent, AnyLiveInfo, any> | undefined {
  if (isLiveViewValue(mod)) {
    return mod;
  }
  if (typeof mod === "object" && mod !== null) {
    const candidate = (mod as RouteModule).default ?? (mod as RouteModule).liveView;
    if (isLiveViewValue(candidate)) {
      return candidate;
    }
  }
  return undefined;
}

export interface CreateModuleMapRouterOptions {
  /** Optional URL path prefix prepended to all normalized routes (e.g. `"/app"`). */
  prefix?: string;
}

function applyPrefix(pattern: string, prefix?: string): string {
  if (!prefix) return pattern;
  const cleanPrefix = `/${prefix.replace(/^\/+|\/+$/g, "")}`;
  if (cleanPrefix === "/") return pattern;
  return pattern === "/" ? cleanPrefix : `${cleanPrefix}${pattern}`;
}

function compileAndMatchEntry(
  entry: CompiledRouteEntry,
  path: string
): [LiveView<AnyLiveContext, AnyLiveEvent, AnyLiveInfo, any>, MatchResult<PathParams>] | undefined {
  let pattern = patterns.get(entry.urlPattern);
  if (!pattern) {
    pattern = new URLPattern({ pathname: entry.urlPattern });
    patterns.set(entry.urlPattern, pattern);
  }
  const execResult = pattern.exec({ pathname: path });
  if (!execResult) {
    return undefined;
  }
  const params: PathParams = {};
  for (const [key, rawVal] of Object.entries(execResult.pathname.groups)) {
    if (rawVal !== undefined) {
      const decoded = decodeURIComponent(rawVal);
      params[key] = decoded;
      if (key === "0" && entry.urlPattern.includes("*")) {
        params["*"] = decoded;
        if (entry.catchAllParam) {
          params[entry.catchAllParam] = decoded;
        }
      }
    }
  }
  return [
    entry.view,
    {
      path,
      index: 0,
      params,
      pattern: entry.pattern,
      layouts: entry.layouts,
    },
  ];
}

function buildModuleRouter(entries: CompiledRouteEntry[]): LiveViewModuleRouter {
  const sorted = sortRoutes(entries);
  return {
    [MODULE_ROUTER_SYMBOL]: true,
    routes: sorted,
    match(pathname: string) {
      for (const entry of sorted) {
        const matched = compileAndMatchEntry(entry, pathname);
        if (matched) {
          return matched;
        }
      }
      return undefined;
    },
  };
}

/**
 * Checks whether a relative route path should be ignored during route discovery.
 */
export function isIgnoredRouteFile(relPath: string): boolean {
  const normalized = relPath.replace(/\\/g, "/").replace(/^\.?\//, "");
  if (!normalized || !ROUTE_FILE_EXT_RE.test(normalized) || TEST_OR_DECL_RE.test(normalized)) {
    return true;
  }
  const segments = normalized.split("/");
  const base = segments[segments.length - 1];
  for (let i = 0; i < segments.length - 1; i++) {
    if (segments[i].startsWith("_")) {
      return true;
    }
  }
  if (base.startsWith("_") && !LAYOUT_BASENAME_RE.test(base)) {
    return true;
  }
  return false;
}

/**
 * Cross-runtime router builder (zero `node:fs` dependency; works in Node.js, Bun, and Cloudflare Workers).
 * Accepts a static or bundler-provided map of relative route file paths to modules, discovers cascading
 * `_layout.{tsx,ts,jsx,js}` files per directory level, skips test/declaration/private `_` files,
 * and sorts routes deterministically by specificity.
 * @example
 * ```tsx
 * import { createModuleMapRouter } from "liveviewjs";
 *
 * export const router = createModuleMapRouter({
 *   "_layout.tsx": { default: RootLayout },
 *   "index.tsx": { default: homeView },
 *   "docs/[section]/[slug].tsx": { default: docsView },
 * });
 * ```
 */
export function createModuleMapRouter(
  moduleMap: Record<string, RouteModule | LiveView<any, any, any, any> | LayoutComponent<any>>,
  options: CreateModuleMapRouterOptions = {}
): LiveViewModuleRouter {
  const layoutsByDir = new Map<string, LayoutComponent>();
  const pageFiles: Array<{ relPath: string; dir: string; mod: RouteModule | LiveView<any, any, any, any> | LayoutComponent<any> }> = [];

  for (const [rawKey, mod] of Object.entries(moduleMap)) {
    const relPath = rawKey.replace(/\\/g, "/").replace(/^\.?\//, "");
    if (isIgnoredRouteFile(relPath)) {
      continue;
    }
    const lastSlash = relPath.lastIndexOf("/");
    const dir = lastSlash === -1 ? "" : relPath.slice(0, lastSlash);
    const base = lastSlash === -1 ? relPath : relPath.slice(lastSlash + 1);

    if (LAYOUT_BASENAME_RE.test(base)) {
      const layout = extractLayoutFromModule(mod);
      if (layout) {
        layoutsByDir.set(dir, layout);
      }
      continue;
    }

    pageFiles.push({ relPath, dir, mod });
  }

  const compiled: CompiledRouteEntry[] = [];
  for (const { relPath, dir, mod } of pageFiles) {
    const view = extractLiveViewFromModule(mod);
    if (!view) {
      continue;
    }

    // Collect cascading layouts from root "" down to the page's directory
    const ancestorLayouts: LayoutComponent[] = [];
    const rootLayout = layoutsByDir.get("");
    if (rootLayout) {
      ancestorLayouts.push(rootLayout);
    }
    if (dir) {
      const dirParts = dir.split("/");
      let currentDir = "";
      for (const part of dirParts) {
        currentDir = currentDir ? `${currentDir}/${part}` : part;
        const dirLayout = layoutsByDir.get(currentDir);
        if (dirLayout) {
          ancestorLayouts.push(dirLayout);
        }
      }
    }

    const pattern = applyPrefix(normalizeFilePathToRoute(relPath), options.prefix);
    const catchAllParam = extractCatchAllParamName(relPath);
    const resolvedLayouts = resolveCascadingLayout(ancestorLayouts, view.layout);

    compiled.push({
      pattern,
      urlPattern: toUrlPatternPathname(pattern),
      view,
      layouts: resolvedLayouts,
      catchAllParam,
    });
  }

  return buildModuleRouter(compiled);
}

/**
 * Builds a `LiveViewModuleRouter` from typed `defineRoute(...)` definitions.
 */
export function createRoutesRouter(definitions: readonly RouteDefinition<any, any, any, any>[]): LiveViewModuleRouter {
  const compiled: CompiledRouteEntry[] = definitions.map((def) => {
    const baseLayouts = def.layouts ?? [];
    const override = def.layout !== undefined ? def.layout : def.view.layout;
    return {
      pattern: def.pattern,
      urlPattern: toUrlPatternPathname(def.pattern),
      view: def.view,
      layouts: resolveCascadingLayout(baseLayouts, override),
      catchAllParam: extractCatchAllParamName(def.pattern),
    };
  });
  return buildModuleRouter(compiled);
}

/**
 * Combines plain `LiveViewRouter` maps and/or `LiveViewModuleRouter` instances into one deterministic router.
 */
export function mergeRouters(...routers: LiveViewRouterInput[]): LiveViewModuleRouter {
  const entries: CompiledRouteEntry[] = [];
  for (const router of routers) {
    if (isModuleRouter(router)) {
      entries.push(...router.routes);
    } else {
      for (const [pattern, view] of Object.entries(router)) {
        entries.push({
          pattern,
          urlPattern: toUrlPatternPathname(pattern),
          view,
          layouts: resolveCascadingLayout([], view.layout),
          catchAllParam: extractCatchAllParamName(pattern),
        });
      }
    }
  }
  return buildModuleRouter(entries);
}

const patterns = new Map<string, URLPattern>();

/**
 * Helper function that returns a tuple containing the `LiveView` and
 * the `MatchResult` object containing the parameters extracted from the URL path
 * and any resolved cascading layouts if there is a match. Returns `undefined` if there is no match.
 */
export function matchRoute(
  router: LiveViewRouterInput,
  path: string
): [LiveView<AnyLiveContext, AnyLiveEvent, AnyLiveInfo, any>, MatchResult<PathParams>] | undefined {
  if (isModuleRouter(router)) {
    return router.match(path);
  }
  for (const route in router) {
    const view = router[route];
    const urlPattern = toUrlPatternPathname(route);
    const catchAllParam = extractCatchAllParamName(route);
    let pattern = patterns.get(urlPattern);
    if (!pattern) {
      pattern = new URLPattern({ pathname: urlPattern });
      patterns.set(urlPattern, pattern);
    }
    const execResult = pattern.exec({ pathname: path });
    if (execResult) {
      const params: PathParams = {};
      for (const [key, rawVal] of Object.entries(execResult.pathname.groups)) {
        if (rawVal !== undefined) {
          const decoded = decodeURIComponent(rawVal);
          params[key] = decoded;
          if (key === "0" && urlPattern.includes("*")) {
            params["*"] = decoded;
            if (catchAllParam) {
              params[catchAllParam] = decoded;
            }
          }
        }
      }
      return [
        view,
        {
          path,
          index: 0,
          params,
          pattern: route,
          layouts: resolveCascadingLayout([], view.layout),
        },
      ];
    }
  }
  return undefined;
}
