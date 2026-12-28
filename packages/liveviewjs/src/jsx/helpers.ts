import { escapehtml, HtmlSafeString } from "../server";
import type { HTMLAttributes, JSXChild } from "./types";

export const VOID_ELEMENTS = new Set([
  "area",
  "base",
  "br",
  "col",
  "embed",
  "hr",
  "img",
  "input",
  "link",
  "meta",
  "param",
  "source",
  "track",
  "wbr",
]);

export function normalizeAttrName(name: string): string {
  if (name === "className") return "class";
  if (name === "htmlFor") return "for";
  return name;
}

function escapeAttrValue(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function renderAttrPair(rawName: string, value: unknown): string {
  if (rawName === "children" || rawName === "key") return "";
  if (value === false || value === null || value === undefined) return "";
  const name = normalizeAttrName(rawName);
  if (value === true) return ` ${name}`;
  return ` ${name}="${escapeAttrValue(String(value))}"`;
}

/**
 * Runtime helper emitted by the compile-time TSX transform (and used by the
 * JSX runtime) for dynamic attributes. Returns a single-static HtmlSafeString
 * so attribute values stay XSS-safe and emit compact string diff slots.
 */
export function __jsxAttr(name: string, value: unknown): HtmlSafeString {
  return new HtmlSafeString([renderAttrPair(name, value)], []);
}

/**
 * Runtime helper for JSX spread attributes (`{...props}`).
 */
export function __jsxSpread(props: Record<string, unknown> | null | undefined): HtmlSafeString {
  if (!props) return new HtmlSafeString([""], []);
  let out = "";
  for (const [key, value] of Object.entries(props)) {
    out += renderAttrPair(key, value);
  }
  return new HtmlSafeString([out], []);
}

function sameStatics(a: readonly string[], b: readonly string[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

function flattenChildren(input: unknown[], out: unknown[] = []): unknown[] {
  for (const item of input) {
    if (item === null || item === undefined || item === false || item === true) {
      continue;
    }
    if (Array.isArray(item)) {
      flattenChildren(item, out);
    } else {
      out.push(item);
    }
  }
  return out;
}

/**
 * Normalizes a JSX child expression for insertion into an HtmlSafeString slot:
 * - null / undefined / boolean -> ""
 * - HtmlSafeString -> passed through unescaped
 * - Homogeneous HtmlSafeString[] -> preserved as array for LiveView `{ d, s }` comprehensions
 * - Heterogeneous array -> wrapped in an HtmlSafeString with invariant empty statics
 * - Primitives (string / number) -> returned for HTML-escaping by HtmlSafeString
 */
export function __jsxChild(value: unknown): unknown {
  if (value === null || value === undefined || value === false || value === true) {
    return "";
  }
  if (value instanceof HtmlSafeString) {
    return value;
  }
  if (Array.isArray(value)) {
    const items = flattenChildren(value);
    if (items.length === 0) {
      return "";
    }
    const allSafe = items.every((item): item is HtmlSafeString => item instanceof HtmlSafeString);
    if (allSafe) {
      const first = items[0];
      const allLiveComponents = items.every((item) => item.isLiveComponent);
      const noneLiveComponents = items.every((item) => !item.isLiveComponent);
      if (allLiveComponents || (noneLiveComponents && items.every((item) => sameStatics(item.statics, first.statics)))) {
        return items;
      }
    }
    const statics = Array<string>(items.length + 1).fill("");
    return new HtmlSafeString(statics, items);
  }
  return value;
}

export type FunctionComponent<P = Record<string, unknown>> = (props: P) => HtmlSafeString;

export type LiveViewFC<P = {}> = (
  props: P & {
    children?: JSXChild;
  }
) => HtmlSafeString;

function isSingleRootElement(tpl: HtmlSafeString): boolean {
  if (tpl.isLiveComponent || tpl.statics.length === 0) return false;
  const first = tpl.statics[0].trimStart();
  const last = tpl.statics[tpl.statics.length - 1].trimEnd();
  const openMatch = first.match(/^<([a-zA-Z][a-zA-Z0-9-]*)(?=[\s>\/]|$)/);
  if (!openMatch) return false;
  const tag = openMatch[1];
  if (VOID_ELEMENTS.has(tag)) return last.endsWith(">");
  return last.endsWith(`</${tag}>`);
}

/**
 * Invokes a JSX function component and guarantees an HtmlSafeString result.
 * Single-root function components are marked with `isRoot = true` (`r: 1`)
 * matching Phoenix LiveView 1.2.x root change-tracking semantics.
 */
export function __jsxComponent<P>(Component: FunctionComponent<P>, props: P): HtmlSafeString {
  const key =
    props && typeof props === "object" && "key" in props
      ? ((props as Record<string, unknown>).key as string | number | null | undefined)
      : undefined;
  const result = Component(props);
  let safeResult: HtmlSafeString;
  if (result instanceof HtmlSafeString) {
    if (!result.isRoot && result.dynamics.length > 0 && isSingleRootElement(result)) {
      safeResult = new HtmlSafeString(result.statics, result.dynamics, result.isLiveComponent, true, result.key);
    } else {
      safeResult = result;
    }
  } else {
    const normalized = __jsxChild(result);
    if (normalized instanceof HtmlSafeString) {
      safeResult = normalized;
    } else {
      safeResult = new HtmlSafeString(["", ""], [normalized]);
    }
  }
  return key !== undefined && key !== null ? safeResult.withKey(key) : safeResult;
}

export interface CsrfInputProps {
  token: string;
  name?: string;
}

/**
 * Typed TSX helper rendering a hidden `_csrf_token` input for LiveView forms.
 */
export function CsrfInput({ token, name = "_csrf_token" }: CsrfInputProps): HtmlSafeString {
  return new HtmlSafeString([`<input type="hidden" name="${escapehtml(name)}" value="`, '">'], [token]);
}

export interface LinkProps extends Omit<HTMLAttributes, "href"> {
  /**
   * Patches the current LiveView in-place (invoking `handleParams` without remounting).
   */
  patch?: string;
  /**
   * Navigates to another LiveView over the existing WebSocket connection (preserving layout/flash).
   */
  navigate?: string;
  /**
   * Standard anchor destination for full HTTP navigation.
   */
  href?: string;
  /**
   * When `true`, replaces the current browser history entry instead of pushing a new one.
   */
  replace?: boolean;
  children?: JSXChild;
}

/**
 * Typed TSX `<Link>` component supporting `patch`, `navigate`, `replace`, and `href`.
 * @example
 * ```tsx
 * <Link patch="/docs/guides/routing?mode=compact">Patch in place</Link>
 * <Link navigate="/settings">Live navigate</Link>
 * ```
 */
export function Link(props: LinkProps): HtmlSafeString {
  const { patch, navigate, href, replace = false, children, ...rest } = props;
  const linkState = replace ? "replace" : "push";

  if (patch !== undefined) {
    return new HtmlSafeString(
      ["<a", ' data-phx-link="patch"', "", ">", "</a>"],
      [__jsxAttr("href", patch), __jsxAttr("data-phx-link-state", linkState), __jsxSpread(rest), __jsxChild(children)],
      false,
      true
    );
  }
  if (navigate !== undefined) {
    return new HtmlSafeString(
      ["<a", ' data-phx-link="redirect"', "", ">", "</a>"],
      [
        __jsxAttr("href", navigate),
        __jsxAttr("data-phx-link-state", linkState),
        __jsxSpread(rest),
        __jsxChild(children),
      ],
      false,
      true
    );
  }
  return new HtmlSafeString(
    ["<a", "", ">", "</a>"],
    [__jsxAttr("href", href ?? "#"), __jsxSpread(rest), __jsxChild(children)],
    false,
    true
  );
}
