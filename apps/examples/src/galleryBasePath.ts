export interface TsxSourceEntry {
  filename: string;
  source: string;
  highlightedHtml?: string;
}

export type TsxSourcesMap = Record<string, TsxSourceEntry>;

declare const __TSX_SOURCES__: TsxSourcesMap | undefined;

export function getBundledTsxSources(): TsxSourcesMap {
  return typeof __TSX_SOURCES__ !== "undefined" && __TSX_SOURCES__ ? __TSX_SOURCES__ : {};
}

export function normalizeBasePath(basePath?: string): string {
  if (!basePath) return "";
  const trimmed = basePath.trim().replace(/^\/+|\/+$/g, "");
  return trimmed.length > 0 ? `/${trimmed}` : "";
}

export function withBasePath(basePath: string, routePath: string): string {
  const normalizedBase = normalizeBasePath(basePath);
  if (!normalizedBase) {
    return routePath;
  }
  if (routePath === "/" || routePath === "") {
    return `${normalizedBase}/`;
  }
  if (routePath.startsWith("/")) {
    return `${normalizedBase}${routePath}`;
  }
  return `${normalizedBase}/${routePath}`;
}

export function stripBasePath(basePath: string, pathname: string): string {
  const normalizedBase = normalizeBasePath(basePath);
  if (!normalizedBase) {
    return pathname || "/";
  }
  if (pathname === normalizedBase || pathname === `${normalizedBase}/`) {
    return "/";
  }
  if (pathname.startsWith(`${normalizedBase}/`)) {
    return pathname.slice(normalizedBase.length);
  }
  return pathname || "/";
}

export function resolveTsxSourceForPath(
  basePath: string,
  pathname: string | undefined,
  sources: TsxSourcesMap
): TsxSourceEntry | undefined {
  if (!pathname) return undefined;
  const rel = stripBasePath(basePath, pathname).replace(/\/+$/, "") || "/";
  if (rel === "/") return undefined;
  if (sources[rel]) return sources[rel];
  if (rel === "/workspace" || rel === "/workspace/summary") {
    return sources["/navigation"];
  }
  if (rel.startsWith("/router-layouts/")) {
    return sources["/router-layouts"];
  }
  return undefined;
}
