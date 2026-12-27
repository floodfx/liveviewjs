/**
 * Transition class specification: either a single space-delimited transition class string,
 * or a 3-tuple of `[transitionClasses, startClasses, endClasses]`.
 */
export type Transition = string | [string, string, string];

/**
 * Wire-encoded transition tuple: `[transition[], start[], end[]]`.
 */
export type TransitionBodyCmd = [string[], string[], string[]];

/**
 * DOM selector accepted by JS command `:to` options, including Phoenix 1.2.x scoped selectors:
 * - `"#modal"` — document selector
 * - `{ inner: ".menu" }` — descendant of the interacted element
 * - `{ closest: ".card" }` — nearest matching ancestor of the interacted element
 * - `{ document: "#modal" }` — explicit document selector (serialized as plain string)
 */
export type JsSelector = string | { inner: string } | { closest: string } | { document: string };

type WireSelector = string | { inner: string } | { closest: string };

export interface ClassOptions {
  to?: JsSelector;
  time?: number;
  transition?: Transition;
  blocking?: boolean;
}

export interface ShowOptions {
  to?: JsSelector;
  time?: number;
  transition?: Transition;
  display?: string;
  blocking?: boolean;
}

export interface HideOptions {
  to?: JsSelector;
  time?: number;
  transition?: Transition;
  blocking?: boolean;
}

export interface ToggleOptions {
  to?: JsSelector;
  time?: number;
  in?: Transition;
  out?: Transition;
  display?: string;
  blocking?: boolean;
}

export interface AttributeOptions {
  to?: JsSelector;
}

export interface TransitionOptions {
  to?: JsSelector;
  time?: number;
  blocking?: boolean;
}

export interface DispatchOptions {
  to?: JsSelector;
  detail?: Record<string, unknown>;
  bubbles?: boolean;
  blocking?: boolean;
}

export interface PushOptions {
  target?: string | number;
  loading?: string;
  page_loading?: boolean;
  pageLoading?: boolean;
  value?: Record<string, unknown>;
}

export interface FocusOptions {
  to?: JsSelector;
}

export interface NavigationOptions {
  replace?: boolean;
}

export interface ExecOptions {
  to?: JsSelector;
}

export type JsCommandOp = [string, Record<string, unknown>];

function normalizeSelector(to: JsSelector | undefined, kind: string): WireSelector | undefined {
  if (to === undefined || to === null) {
    return undefined;
  }
  if (typeof to === "string") {
    return to;
  }
  if (typeof to === "object") {
    const keys = Object.keys(to);
    if (keys.length === 1) {
      if ("document" in to && typeof to.document === "string") {
        return to.document;
      }
      if ("inner" in to && typeof to.inner === "string") {
        return { inner: to.inner };
      }
      if ("closest" in to && typeof to.closest === "string") {
        return { closest: to.closest };
      }
    }
  }
  throw new Error(
    `Invalid selector for "to" option in JS.${kind}. Expected a string or { inner }, { closest }, or { document }.`
  );
}

function splitClassNames(names: string): string[] {
  return names.trim().length === 0 ? [] : names.trim().split(/\s+/);
}

function encodeTransition(transition?: Transition): TransitionBodyCmd | undefined {
  if (transition === undefined) {
    return undefined;
  }
  if (typeof transition === "string") {
    return [splitClassNames(transition), [], []];
  }
  return [splitClassNames(transition[0]), splitClassNames(transition[1]), splitClassNames(transition[2])];
}

function buildArgs(raw: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const key of Object.keys(raw).sort()) {
    const val = raw[key];
    if (val !== undefined && val !== null) {
      out[key] = val;
    }
  }
  return out;
}

/**
 * Composable client-side `JS` command builder for instant DOM updates without a server round-trip.
 *
 * Supports both static entrypoints (`JS.show(...)`, `JS.push(...)`, etc.) and
 * fluent instance chaining (`JS.push("save").addClass("saved", { to: "#card" })`),
 * as well as both camelCase and snake_case method names.
 * @example
 * ```tsx
 * import { JS } from "liveviewjs";
 *
 * <button type="button" phx-click={JS.toggle({ to: "#drawer" }).push("drawer-toggled")}>
 *   Toggle Drawer
 * </button>
 * ```
 */
export class JS {
  private readonly ops: readonly JsCommandOp[];

  constructor(ops: readonly JsCommandOp[] = []) {
    this.ops = ops;
  }

  private putOp(kind: string, args: Record<string, unknown>): JS {
    return new JS([...this.ops, [kind, buildArgs(args)]]);
  }

  /**
   * Returns the JSON-encodable array of command ops (matching `Phoenix.LiveView.JS.to_encodable/1`).
   */
  toEncodable(): JsCommandOp[] {
    return [...this.ops];
  }

  to_encodable(): JsCommandOp[] {
    return this.toEncodable();
  }

  toJSON(): JsCommandOp[] {
    return this.toEncodable();
  }

  /**
   * Concatenates another `JS` command sequence onto this one.
   */
  concat(other: JS): JS {
    return new JS([...this.ops, ...other.ops]);
  }

  static concat(first: JS, second: JS): JS {
    return first.concat(second);
  }

  /* ---- push ---- */
  push(event: string, options?: PushOptions): JS {
    const pageLoading = options?.page_loading ?? options?.pageLoading;
    return this.putOp("push", {
      event,
      target: options?.target,
      loading: options?.loading,
      page_loading: pageLoading,
      value: options?.value,
    });
  }

  static push(event: string, options?: PushOptions): JS {
    return new JS().push(event, options);
  }

  /* ---- dispatch ---- */
  dispatch(event: string, options?: DispatchOptions): JS {
    if (event === "click" && options?.detail !== undefined) {
      throw new Error('click events cannot be dispatched with "detail"');
    }
    if (options?.blocking && options.detail && Object.prototype.hasOwnProperty.call(options.detail, "done")) {
      throw new Error('the detail map passed to JS.dispatch must not contain a "done" key when blocking is true');
    }
    return this.putOp("dispatch", {
      event,
      to: normalizeSelector(options?.to, "dispatch"),
      detail: options?.detail,
      bubbles: options?.bubbles,
      blocking: options?.blocking === true ? true : undefined,
    });
  }

  static dispatch(event: string, options?: DispatchOptions): JS {
    return new JS().dispatch(event, options);
  }

  /* ---- toggle ---- */
  toggle(options?: ToggleOptions): JS {
    return this.putOp("toggle", {
      to: normalizeSelector(options?.to, "toggle"),
      display: options?.display,
      ins: encodeTransition(options?.in),
      outs: encodeTransition(options?.out),
      time: options?.time,
      blocking: options?.blocking,
    });
  }

  static toggle(options?: ToggleOptions): JS {
    return new JS().toggle(options);
  }

  /* ---- show ---- */
  show(options?: ShowOptions): JS {
    return this.putOp("show", {
      to: normalizeSelector(options?.to, "show"),
      display: options?.display,
      transition: encodeTransition(options?.transition),
      time: options?.time,
      blocking: options?.blocking,
    });
  }

  static show(options?: ShowOptions): JS {
    return new JS().show(options);
  }

  /* ---- hide ---- */
  hide(options?: HideOptions): JS {
    return this.putOp("hide", {
      to: normalizeSelector(options?.to, "hide"),
      transition: encodeTransition(options?.transition),
      time: options?.time,
      blocking: options?.blocking,
    });
  }

  static hide(options?: HideOptions): JS {
    return new JS().hide(options);
  }

  /* ---- addClass / add_class ---- */
  addClass(names: string, options?: ClassOptions): JS {
    return this.putOp("add_class", {
      to: normalizeSelector(options?.to, "addClass"),
      names: splitClassNames(names),
      transition: encodeTransition(options?.transition),
      time: options?.time,
      blocking: options?.blocking,
    });
  }

  add_class(names: string, options?: ClassOptions): JS {
    return this.addClass(names, options);
  }

  static addClass(names: string, options?: ClassOptions): JS {
    return new JS().addClass(names, options);
  }

  static add_class(names: string, options?: ClassOptions): JS {
    return new JS().addClass(names, options);
  }

  /* ---- removeClass / remove_class ---- */
  removeClass(names: string, options?: ClassOptions): JS {
    return this.putOp("remove_class", {
      to: normalizeSelector(options?.to, "removeClass"),
      names: splitClassNames(names),
      transition: encodeTransition(options?.transition),
      time: options?.time,
      blocking: options?.blocking,
    });
  }

  remove_class(names: string, options?: ClassOptions): JS {
    return this.removeClass(names, options);
  }

  static removeClass(names: string, options?: ClassOptions): JS {
    return new JS().removeClass(names, options);
  }

  static remove_class(names: string, options?: ClassOptions): JS {
    return new JS().removeClass(names, options);
  }

  /* ---- toggleClass / toggle_class ---- */
  toggleClass(names: string, options?: ClassOptions): JS {
    return this.putOp("toggle_class", {
      to: normalizeSelector(options?.to, "toggleClass"),
      names: splitClassNames(names),
      transition: encodeTransition(options?.transition),
      time: options?.time,
      blocking: options?.blocking,
    });
  }

  toggle_class(names: string, options?: ClassOptions): JS {
    return this.toggleClass(names, options);
  }

  static toggleClass(names: string, options?: ClassOptions): JS {
    return new JS().toggleClass(names, options);
  }

  static toggle_class(names: string, options?: ClassOptions): JS {
    return new JS().toggleClass(names, options);
  }

  /* ---- transition ---- */
  transition(transition: Transition, options?: TransitionOptions): JS {
    return this.putOp("transition", {
      to: normalizeSelector(options?.to, "transition"),
      time: options?.time,
      transition: encodeTransition(transition),
      blocking: options?.blocking,
    });
  }

  static transition(transition: Transition, options?: TransitionOptions): JS {
    return new JS().transition(transition, options);
  }

  /* ---- setAttribute / set_attribute ---- */
  setAttribute(attr: [string, string], options?: AttributeOptions): JS {
    return this.putOp("set_attr", {
      to: normalizeSelector(options?.to, "setAttribute"),
      attr,
    });
  }

  set_attribute(attr: [string, string], options?: AttributeOptions): JS {
    return this.setAttribute(attr, options);
  }

  static setAttribute(attr: [string, string], options?: AttributeOptions): JS {
    return new JS().setAttribute(attr, options);
  }

  static set_attribute(attr: [string, string], options?: AttributeOptions): JS {
    return new JS().setAttribute(attr, options);
  }

  /* ---- removeAttribute / remove_attribute ---- */
  removeAttribute(attr: string, options?: AttributeOptions): JS {
    return this.putOp("remove_attr", {
      to: normalizeSelector(options?.to, "removeAttribute"),
      attr,
    });
  }

  remove_attribute(attr: string, options?: AttributeOptions): JS {
    return this.removeAttribute(attr, options);
  }

  static removeAttribute(attr: string, options?: AttributeOptions): JS {
    return new JS().removeAttribute(attr, options);
  }

  static remove_attribute(attr: string, options?: AttributeOptions): JS {
    return new JS().removeAttribute(attr, options);
  }

  /* ---- toggleAttribute / toggle_attribute ---- */
  toggleAttribute(attr: [string, string] | [string, string, string], options?: AttributeOptions): JS {
    return this.putOp("toggle_attr", {
      to: normalizeSelector(options?.to, "toggleAttribute"),
      attr,
    });
  }

  toggle_attribute(attr: [string, string] | [string, string, string], options?: AttributeOptions): JS {
    return this.toggleAttribute(attr, options);
  }

  static toggleAttribute(attr: [string, string] | [string, string, string], options?: AttributeOptions): JS {
    return new JS().toggleAttribute(attr, options);
  }

  static toggle_attribute(attr: [string, string] | [string, string, string], options?: AttributeOptions): JS {
    return new JS().toggleAttribute(attr, options);
  }

  /* ---- ignoreAttributes / ignore_attributes ---- */
  ignoreAttributes(attrs: string | string[], options?: AttributeOptions): JS {
    return this.putOp("ignore_attrs", {
      to: normalizeSelector(options?.to, "ignoreAttributes"),
      attrs: Array.isArray(attrs) ? attrs : [attrs],
    });
  }

  ignore_attributes(attrs: string | string[], options?: AttributeOptions): JS {
    return this.ignoreAttributes(attrs, options);
  }

  static ignoreAttributes(attrs: string | string[], options?: AttributeOptions): JS {
    return new JS().ignoreAttributes(attrs, options);
  }

  static ignore_attributes(attrs: string | string[], options?: AttributeOptions): JS {
    return new JS().ignoreAttributes(attrs, options);
  }

  /* ---- focus ---- */
  focus(options?: FocusOptions): JS {
    return this.putOp("focus", {
      to: normalizeSelector(options?.to, "focus"),
    });
  }

  static focus(options?: FocusOptions): JS {
    return new JS().focus(options);
  }

  /* ---- focusFirst / focus_first ---- */
  focusFirst(options?: FocusOptions): JS {
    return this.putOp("focus_first", {
      to: normalizeSelector(options?.to, "focusFirst"),
    });
  }

  focus_first(options?: FocusOptions): JS {
    return this.focusFirst(options);
  }

  static focusFirst(options?: FocusOptions): JS {
    return new JS().focusFirst(options);
  }

  static focus_first(options?: FocusOptions): JS {
    return new JS().focusFirst(options);
  }

  /* ---- pushFocus / push_focus ---- */
  pushFocus(options?: FocusOptions): JS {
    return this.putOp("push_focus", {
      to: normalizeSelector(options?.to, "pushFocus"),
    });
  }

  push_focus(options?: FocusOptions): JS {
    return this.pushFocus(options);
  }

  static pushFocus(options?: FocusOptions): JS {
    return new JS().pushFocus(options);
  }

  static push_focus(options?: FocusOptions): JS {
    return new JS().pushFocus(options);
  }

  /* ---- popFocus / pop_focus ---- */
  popFocus(): JS {
    return this.putOp("pop_focus", {});
  }

  pop_focus(): JS {
    return this.popFocus();
  }

  static popFocus(): JS {
    return new JS().popFocus();
  }

  static pop_focus(): JS {
    return new JS().popFocus();
  }

  /* ---- navigate ---- */
  navigate(href: string, options?: NavigationOptions): JS {
    return this.putOp("navigate", {
      href,
      replace: Boolean(options?.replace),
    });
  }

  static navigate(href: string, options?: NavigationOptions): JS {
    return new JS().navigate(href, options);
  }

  /* ---- patch ---- */
  patch(href: string, options?: NavigationOptions): JS {
    return this.putOp("patch", {
      href,
      replace: Boolean(options?.replace),
    });
  }

  static patch(href: string, options?: NavigationOptions): JS {
    return new JS().patch(href, options);
  }

  /* ---- exec ---- */
  exec(attr: string, options?: ExecOptions): JS {
    return this.putOp("exec", {
      attr,
      to: normalizeSelector(options?.to, "exec"),
    });
  }

  static exec(attr: string, options?: ExecOptions): JS {
    return new JS().exec(attr, options);
  }

  /**
   * JSON-stringified command ops for embedding in `phx-*` / `data-*` HTML attributes.
   */
  toString(): string {
    return JSON.stringify(this.ops);
  }
}
