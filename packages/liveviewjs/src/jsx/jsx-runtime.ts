import { HtmlSafeString } from "../server";
import { __jsxAttr, __jsxChild, __jsxComponent, FunctionComponent, VOID_ELEMENTS } from "./helpers";
import type { JSX, JSXChild } from "./types";

export type { HTMLAttributes, IntrinsicElementsMap, JSX, JSXChild, PhxAttributes, PhxEventAttr } from "./types";

export interface FragmentProps {
  key?: string | number;
  children?: JSXChild;
}

export function Fragment(props: FragmentProps): HtmlSafeString {
  const children = props?.children;
  if (children === null || children === undefined || children === false || children === true) {
    return new HtmlSafeString([""], []);
  }
  if (children instanceof HtmlSafeString) {
    return children;
  }
  if (Array.isArray(children)) {
    const statics = Array<string>(children.length + 1).fill("");
    const dynamics = children.map((child) => __jsxChild(child));
    return new HtmlSafeString(statics, dynamics);
  }
  return new HtmlSafeString(["", ""], [__jsxChild(children)]);
}

function renderIntrinsic(
  tag: string,
  props: Record<string, unknown> | null | undefined,
  isStaticChildren: boolean
): HtmlSafeString {
  const statics: string[] = [];
  const dynamics: unknown[] = [];

  const propEntries = props
    ? Object.entries(props).filter(([key]) => key !== "children" && key !== "key")
    : [];

  let openBuf = `<${tag}`;
  if (propEntries.length > 0) {
    statics.push(openBuf);
    for (let i = 0; i < propEntries.length; i++) {
      const [key, value] = propEntries[i];
      dynamics.push(__jsxAttr(key, value));
      if (i < propEntries.length - 1) {
        statics.push("");
      }
    }
    openBuf = ">";
  } else {
    openBuf += ">";
  }

  if (VOID_ELEMENTS.has(tag)) {
    if (statics.length === 0) {
      return new HtmlSafeString([openBuf], []);
    }
    statics.push(openBuf);
    return new HtmlSafeString(statics, dynamics);
  }

  const hasChildren = props !== null && props !== undefined && "children" in props && props.children !== undefined;
  if (!hasChildren) {
    if (statics.length === 0) {
      return new HtmlSafeString([`${openBuf}</${tag}>`], []);
    }
    statics.push(`${openBuf}</${tag}>`);
    return new HtmlSafeString(statics, dynamics);
  }

  const children = props!.children;
  if (isStaticChildren && Array.isArray(children)) {
    if (children.length === 0) {
      if (statics.length === 0) {
        return new HtmlSafeString([`${openBuf}</${tag}>`], []);
      }
      statics.push(`${openBuf}</${tag}>`);
      return new HtmlSafeString(statics, dynamics);
    }
    statics.push(openBuf);
    for (let i = 0; i < children.length; i++) {
      dynamics.push(__jsxChild(children[i]));
      if (i < children.length - 1) {
        statics.push("");
      }
    }
    statics.push(`</${tag}>`);
    return new HtmlSafeString(statics, dynamics);
  }

  statics.push(openBuf);
  dynamics.push(__jsxChild(children));
  statics.push(`</${tag}>`);
  return new HtmlSafeString(statics, dynamics);
}

function attachKey(
  result: HtmlSafeString,
  props: Record<string, unknown> | null | undefined,
  key?: string | number
): HtmlSafeString {
  const resolvedKey =
    key !== undefined
      ? key
      : props && typeof props === "object" && "key" in props
        ? (props.key as string | number | null | undefined)
        : undefined;
  return resolvedKey !== undefined && resolvedKey !== null ? result.withKey(resolvedKey) : result;
}

export function jsx<P extends Record<string, unknown> = Record<string, unknown>>(
  type: string | FunctionComponent<P>,
  props: P,
  key?: string | number
): HtmlSafeString {
  const result = typeof type === "function" ? __jsxComponent(type, props) : renderIntrinsic(type, props, false);
  return attachKey(result, props, key);
}

export function jsxs<P extends Record<string, unknown> = Record<string, unknown>>(
  type: string | FunctionComponent<P>,
  props: P,
  key?: string | number
): HtmlSafeString {
  const result = typeof type === "function" ? __jsxComponent(type, props) : renderIntrinsic(type, props, true);
  return attachKey(result, props, key);
}

export function jsxDEV<P extends Record<string, unknown> = Record<string, unknown>>(
  type: string | FunctionComponent<P>,
  props: P,
  key?: string | number,
  isStaticChildren: boolean = false
): HtmlSafeString {
  const result =
    typeof type === "function" ? __jsxComponent(type, props) : renderIntrinsic(type, props, isStaticChildren);
  return attachKey(result, props, key);
}

export type { JSX as LiveViewJSX };
