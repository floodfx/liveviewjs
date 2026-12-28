// Initially copied from https://github.com/Janpot/escape-html-template-tag/blob/master/src/index.ts
// This is a modified version of escape-html-template-tag that builds a tree
// of statics and dynamics that can be used to render the template.
//

import { deepDiff, partsEqual } from "./diff";

const ENTITIES: {
  [key: string]: string;
} = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
  "/": "&#x2F;",
  "`": "&#x60;",
  "=": "&#x3D;",
};

const ENT_REGEX = new RegExp(Object.keys(ENTITIES).join("|"), "g");

export function join(array: (string | HtmlSafeString)[], separator: string | HtmlSafeString = "") {
  if (array.length <= 0) {
    return new HtmlSafeString([""], []);
  }

  return new HtmlSafeString(["", ...Array(array.length - 1).fill(separator), ""], array);
}

export function safe(value: unknown) {
  if (value instanceof HtmlSafeString) {
    return value;
  }
  return new HtmlSafeString([String(value)], []);
}

export function escapehtml(unsafe: unknown): string {
  if (unsafe instanceof HtmlSafeString) {
    return unsafe.toString();
  }
  if (Array.isArray(unsafe)) {
    return join(unsafe, "").toString();
  }
  return String(unsafe).replace(ENT_REGEX, (char) => ENTITIES[char]);
}

// cases
//   1. only statics e.g. html`abc`
//     { s: ['abc'] }
//   2. statics and dynamics e.g. html`ab${1}c` or html`${1}`
//     {'0': '1', s: ['ab', 'c'] } or { 0: '1', s: ['', ''] }
//   3. array of html substring e.g. html`${[1, 2, 3].map(x => html`<a>${x}</a>`)}`
//     { d: [['1'], ['2'], ['3']], s:['<a>''</a>']}
//   4. tree of statics and dymaics e.g. html`${html`${html`${1}${2}${3}`}`}`
// type IndexPart = { [index: string]: string | Parts | number }
// type StaticsPart = { s: readonly string[] }
// type DynamicsPart = { d: (string | Parts)[] }
// type Parts = IndexPart | StaticsPart | DynamicsPart
export type Parts = { [key: string]: unknown };

/**
 * Internal non-enumerable symbol storing comprehension item keys on `Parts`
 * objects so keyed comprehensions (`key={...}` / `.withKey(...)`) emit Phoenix
 * LiveView 1.2.x `km: true` move diffs without leaking metadata onto wire JSON
 * or breaking `Object.keys` / snapshot checks.
 */
export const COMPREHENSION_KEYS = Symbol.for("liveviewjs.comprehensionKeys");

export function getComprehensionKeys(node: Parts | undefined): readonly (string | number)[] | undefined {
  if (!node || typeof node !== "object") return undefined;
  return (node as Record<symbol, unknown>)[COMPREHENSION_KEYS] as readonly (string | number)[] | undefined;
}

export function setComprehensionKeys(node: Parts, keys: readonly (string | number)[]): void {
  Object.defineProperty(node, COMPREHENSION_KEYS, {
    value: keys,
    enumerable: false,
    configurable: true,
    writable: true,
  });
}

function cloneParts<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((entry) => cloneParts(entry)) as unknown as T;
  }
  if (value && typeof value === "object") {
    const src = value as Parts;
    const out: Parts = {};
    for (const [k, v] of Object.entries(src)) {
      out[k] = cloneParts(v);
    }
    const keys = getComprehensionKeys(src);
    if (keys !== undefined) {
      setComprehensionKeys(out, [...keys]);
    }
    return out as T;
  }
  return value;
}

function rowArrayToKeyedObject(row: unknown[]): Parts {
  const obj: Parts = {};
  for (let i = 0; i < row.length; i++) {
    obj[String(i)] = row[i];
  }
  return obj;
}

function isPlainPartsObject(value: unknown): value is Parts {
  return Boolean(value && typeof value === "object" && !Array.isArray(value));
}

function convertComprehensions(value: unknown, previous?: unknown, insideSiblingComponent: boolean = false): void {
  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i++) {
      convertComprehensions(value[i], Array.isArray(previous) ? previous[i] : undefined, insideSiblingComponent);
    }
    return;
  }
  if (!isPlainPartsObject(value)) return;

  const node = value;
  const prevNode = isPlainPartsObject(previous) ? previous : undefined;

  if (Array.isArray(node.d)) {
    const newD = node.d as unknown[][];
    const isStream = Array.isArray(node.stream);
    // If `node.s` is present, Phoenix 1.2.x treats the comprehension as a new fingerprint
    // and replaces the entire node on the client, so all rows must be emitted in full.
    const isNewFingerprint = node.s !== undefined;
    const oldD =
      !isStream && !isNewFingerprint && prevNode && Array.isArray(prevNode.d)
        ? (prevNode.d as unknown[][])
        : undefined;
    const newKeys = !isStream && !isNewFingerprint ? getComprehensionKeys(node) : undefined;
    const oldKeys = oldD !== undefined ? getComprehensionKeys(prevNode) : undefined;
    const useKeyedMoves =
      oldD !== undefined &&
      oldKeys !== undefined &&
      newKeys !== undefined &&
      oldKeys.length === oldD.length &&
      newKeys.length === newD.length;

    let oldKeyToIndex: Map<string | number, number> | undefined;
    if (useKeyedMoves) {
      oldKeyToIndex = new Map<string | number, number>();
      for (let j = 0; j < oldKeys.length; j++) {
        oldKeyToIndex.set(oldKeys[j], j);
      }
    }

    const keyed: Parts = {};
    let anyMoved = false;

    for (let i = 0; i < newD.length; i++) {
      const newRow = rowArrayToKeyedObject(newD[i]);
      const oldIdx =
        oldKeyToIndex !== undefined
          ? oldKeyToIndex.get(newKeys![i])
          : oldD !== undefined && i < oldD.length
            ? i
            : undefined;

      if (oldIdx !== undefined) {
        const moved = oldIdx !== i;
        if (moved) {
          anyMoved = true;
        }
        const oldRow = rowArrayToKeyedObject(oldD![oldIdx]);
        if (partsEqual(oldRow, newRow)) {
          if (moved) {
            keyed[String(i)] = oldIdx;
          }
          continue;
        }
        const entryDiff: Parts = {};
        for (const [slotKey, slotVal] of Object.entries(newRow)) {
          const oldSlot = oldRow[slotKey];
          if (partsEqual(oldSlot, slotVal)) {
            continue;
          }
          if (isPlainPartsObject(oldSlot) && isPlainPartsObject(slotVal)) {
            const slotDiff = deepDiff(oldSlot, slotVal);
            if (Object.keys(slotDiff).length > 0) {
              convertComprehensions(slotDiff, oldSlot, insideSiblingComponent);
              entryDiff[slotKey] = slotDiff;
            }
          } else {
            convertComprehensions(slotVal, undefined, insideSiblingComponent);
            entryDiff[slotKey] = slotVal;
          }
        }
        if (Object.keys(entryDiff).length === 0) {
          if (moved) {
            keyed[String(i)] = oldIdx;
          }
        } else if (moved) {
          keyed[String(i)] = [oldIdx, entryDiff];
        } else {
          keyed[String(i)] = entryDiff;
        }
      } else {
        convertComprehensions(newRow, undefined, insideSiblingComponent);
        keyed[String(i)] = newRow;
      }
    }

    if (anyMoved) {
      keyed.km = true;
    }
    keyed.kc = newD.length;
    delete node.d;
    delete (node as Record<symbol, unknown>)[COMPREHENSION_KEYS];
    node.k = keyed;
    if (
      node.s === undefined &&
      oldD === undefined &&
      !insideSiblingComponent &&
      (!isStream || prevNode === undefined)
    ) {
      node.s = ["", ""];
    }
    return;
  }

  // If this node carries `s` (a new fingerprint), the client replaces its entire subtree,
  // so descendants must not be diffed against previous slots.
  const nextPrev = node.s !== undefined ? undefined : prevNode;

  for (const [key, entry] of Object.entries(node)) {
    if (key === "s" || key === "p" || key === "e" || key === "t" || key === "r" || key === "stream") continue;
    if (key === "c" && isPlainPartsObject(entry)) {
      const prevC = isPlainPartsObject(prevNode?.c) ? (prevNode.c as Parts) : undefined;
      for (const [cid, compEntry] of Object.entries(entry)) {
        const isSiblingRef = isPlainPartsObject(compEntry) && typeof compEntry.s === "number";
        convertComprehensions(compEntry, prevC?.[cid], isSiblingRef);
      }
      continue;
    }
    convertComprehensions(entry, nextPrev?.[key], insideSiblingComponent);
  }
}

/**
 * When a slot that previously held a comprehension (`{ d: [...], s: [...] }`)
 * renders an empty array (`""`), preserves the comprehension shape (`{ d: [], s }`)
 * so diffs emit Phoenix 1.2.x `{ k: { kc: 0 } }` and subsequent refills reuse
 * the cached client static template without resending `s` / `p`.
 *
 * Also reconciles unchanged stream slots (`{ __streamUnchanged: true }`) against
 * stored stream slot state so unchanged streams emit nothing in diffs.
 */
export function preserveEmptyComprehensions(prevParts: Parts, newParts: Parts): Parts {
  const result: Parts = { ...newParts };
  const newCompKeys = getComprehensionKeys(newParts);
  if (newCompKeys !== undefined) {
    setComprehensionKeys(result, newCompKeys);
  }
  for (const [key, nextVal] of Object.entries(result)) {
    if (key === "s" || key === "p" || key === "e" || key === "t" || key === "c" || key === "r" || key === "stream") {
      continue;
    }
    const prevVal = prevParts[key];
    if (nextVal && typeof nextVal === "object" && !Array.isArray(nextVal)) {
      const nextObj = nextVal as Parts;
      if (nextObj.__streamUnchanged === true && prevVal && typeof prevVal === "object" && !Array.isArray(prevVal)) {
        result[key] = prevVal;
        continue;
      }
    }
    if (prevVal && typeof prevVal === "object" && !Array.isArray(prevVal)) {
      const prevObj = prevVal as Parts;
      if (Array.isArray(prevObj.d) && nextVal === "") {
        const emptyComp: Parts = prevObj.s !== undefined ? { d: [], s: prevObj.s } : { d: [] };
        if (getComprehensionKeys(prevObj) !== undefined) {
          setComprehensionKeys(emptyComp, []);
        }
        result[key] = emptyComp;
      } else if (nextVal && typeof nextVal === "object" && !Array.isArray(nextVal) && !Array.isArray((nextVal as Parts).stream)) {
        result[key] = preserveEmptyComprehensions(prevObj, nextVal as Parts);
      }
    }
  }
  return result;
}

/**
 * Strips rendered stream item payloads (`d`, `stream`) from a stored `Parts` tree
 * after diffing/rendering so server memory never retains previously streamed items,
 * while preserving the slot's cached static template `s` and stream ref.
 */
export function stripStreamPayloadsForStorage(parts: Parts, prevParts?: Parts): Parts {
  const out: Parts = {};
  const compKeys = getComprehensionKeys(parts);
  if (compKeys !== undefined) {
    setComprehensionKeys(out, compKeys);
  }
  for (const [key, val] of Object.entries(parts)) {
    if (key === "s" || key === "p" || key === "e" || key === "t" || key === "c" || key === "r") {
      out[key] = val;
      continue;
    }
    const prevVal = prevParts?.[key];
    if (val && typeof val === "object" && !Array.isArray(val)) {
      const obj = val as Parts;
      const prevObj = prevVal && typeof prevVal === "object" && !Array.isArray(prevVal) ? (prevVal as Parts) : undefined;
      if (Array.isArray(obj.stream)) {
        const ref = String((obj.stream as unknown[])[0]);
        const s = obj.s ?? prevObj?.s;
        out[key] = s !== undefined ? { __streamSlot: true, __streamRef: ref, s } : { __streamSlot: true, __streamRef: ref };
      } else if (obj.__streamSlot === true) {
        out[key] = obj;
      } else if (obj.__streamUnchanged === true) {
        out[key] = prevObj ?? { __streamSlot: true, __streamRef: obj.__streamRef };
      } else {
        out[key] = stripStreamPayloadsForStorage(obj, prevObj);
      }
    } else {
      out[key] = val;
    }
  }
  return out;
}

/**
 * Encodes statics and comprehensions using the current Phoenix LiveView 1.2.x
 * wire representation (`p` shared template pool and `k`/`kc` keyed comprehensions).
 */
export function encodeTemplateStatics(parts: Parts, root: boolean, previousParts?: Parts): Parts {
  const encoded = cloneParts(parts);
  convertComprehensions(encoded, previousParts);
  const templates: Record<string, readonly string[]> = {};
  const positions = new Map<string, number>();

  function visit(value: unknown): void {
    if (Array.isArray(value)) {
      for (const entry of value) visit(entry);
      return;
    }
    if (!value || typeof value !== "object") return;

    const node = value as Parts;
    for (const [key, entry] of Object.entries(node)) {
      // Never rewrite component (`c`) statics into the root template pool (`p`):
      // in Phoenix LiveView 1.2.x, integer `s` on `c[cid]` refers to a sibling CID
      // (positive for current diff, negative for previously rendered), and component
      // subtrees render without the root `p` pool.
      if (key !== "s" && key !== "c" && key !== "r" && key !== "stream") visit(entry);
    }

    if (Array.isArray(node.s)) {
      const fingerprint = JSON.stringify(node.s);
      let position = positions.get(fingerprint);
      if (position === undefined) {
        position = positions.size;
        positions.set(fingerprint, position);
        templates[String(position)] = node.s as readonly string[];
      }
      node.s = position;
    }
  }

  visit(encoded);
  if (root) encoded.r = 1;
  if (Object.keys(templates).length > 0) encoded.p = templates;
  return encoded;
}

/**
 * HtmlSafeString is what a `LiveView` returns from its `render` function.
 * It is based on "tagged template literals" and is what allows LiveViewJS
 * to minimize the amount of data sent to the client.
 */
export class HtmlSafeString {
  readonly statics: readonly string[];
  readonly dynamics: readonly unknown[];
  readonly isLiveComponent: boolean = false;
  readonly isRoot: boolean = false;
  readonly key?: string | number;
  // readonly children: readonly HtmlSafeString[]

  constructor(
    statics: readonly string[],
    dynamics: readonly unknown[],
    isLiveComponent: boolean = false,
    isRoot: boolean = false,
    key?: string | number
  ) {
    this.statics = statics;
    this.dynamics = dynamics;
    this.isLiveComponent = isLiveComponent;
    this.isRoot = isRoot;
    this.key = key;
  }

  /**
   * Attaches a stable Phoenix LiveView 1.2.x comprehension key to this template
   * entry without emitting a `key="..."` HTML attribute.
   */
  withKey(key: string | number | null | undefined): HtmlSafeString {
    if (key === undefined || key === null) {
      return this;
    }
    return new HtmlSafeString(this.statics, this.dynamics, this.isLiveComponent, this.isRoot, key);
  }

  partsTree(includeStatics: boolean = true): Parts {
    // statics.length should always equal dynamics.length + 1
    if (this.dynamics.length === 0) {
      if (this.statics.length !== 1) {
        throw new Error("Expected exactly one static string for HtmlSafeString" + this);
      }
      if (!includeStatics) return {};
      return this.isRoot ? { s: this.statics, r: 1 } : { s: this.statics };
    }

    // otherwise walk the dynamics and build the parts tree
    const parts = this.dynamics.reduce((acc: Parts, cur: unknown, index: number) => {
      if (cur instanceof StreamHtmlSafeString) {
        return {
          ...acc,
          [`${index}`]: cur.partsTree(),
        };
      } else if (cur instanceof HtmlSafeString) {
        // handle isLiveComponent case
        if (cur.isLiveComponent) {
          // for live components, we only send back a number which
          // is the index of the component in the `c` key
          // the `c` key is added to the parts tree by the
          // ComponentManager when it renders the `LiveView`
          return {
            ...acc,
            [`${index}`]: Number(cur.statics[0]),
          };
        } else {
          // this isn't a live component, so we need to contine walking
          // the parts tree for this HtmlSafeString including to the children

          // check if parts only has a single static string
          // and if so make that the parts string instead of using
          // the full parts tree
          if (cur.statics.length === 1) {
            return {
              ...acc,
              [`${index}`]: cur.statics[0],
            };
          }
          // if not just a single static then we need to include the
          // full parts tree
          else {
            return {
              ...acc,
              [`${index}`]: cur.partsTree(), // recurse to children
            };
          }
        }
      } else if (Array.isArray(cur)) {
        // if array is empty just return empty string
        if (cur.length === 0) {
          return {
            ...acc,
            [`${index}`]: "",
          };
        }
        // Not an empty array
        else {
          // elements of Array are either: HtmlSafeString or Promise<HtmlSafeString>
          let d: unknown[][] | Promise<unknown[]>[];
          let s: readonly string[] | Promise<readonly string[]>;
          // istanbul ignore next
          if (cur[0] instanceof Promise) {
            // istanbul ignore next
            throw new Error(
              "Promise not supported in HtmlSafeString, try using Promise.all to wait for all promises to resolve."
            );
          } else if (cur[0] instanceof HtmlSafeString) {
            // if any of the children are live components, then we assume they all are
            // and do not return the statics for this array
            let isLiveComponentArray = false;
            let allKeyed = true;
            const rawKeys: (string | number)[] = [];
            const seenKeys = new Set<string | number>();
            let uniqueKeys = true;
            d = cur.map((c: HtmlSafeString) => {
              if (allKeyed) {
                if (c.key !== undefined) {
                  if (seenKeys.has(c.key)) {
                    uniqueKeys = false;
                  } else {
                    seenKeys.add(c.key);
                    rawKeys.push(c.key);
                  }
                } else {
                  allKeyed = false;
                }
              }
              if (c.isLiveComponent) {
                isLiveComponentArray = true;
                return [Number(c.statics[0])];
              } else {
                return Object.values(c.partsTree(false));
              }
            });
            const compPart: Parts = isLiveComponentArray
              ? { d }
              : { d, s: (cur[0] as HtmlSafeString).statics };
            if (allKeyed && uniqueKeys) {
              setComprehensionKeys(compPart, rawKeys);
            }
            return {
              ...acc,
              [`${index}`]: compPart,
            };
          } else {
            // probably added an array of objects directly
            // e.g. to the dynamic e.g. ${myArray}
            // so just render the object as a string
            s = cur.map((c: unknown) => String(c));
            return {
              ...acc,
              [`${index}`]: s.join(""),
            };
          }
        }
      } else {
        // cur is a literal string or number
        return {
          ...acc,
          [`${index}`]: escapehtml(String(cur)),
        };
      }
    }, {} as Parts);

    // appends the statics to the parts tree
    if (includeStatics) {
      parts["s"] = this.statics;
      if (this.isRoot) {
        parts["r"] = 1;
      }
    }
    return parts;
  }

  toString(): string {
    return this.statics.reduce((result, s, i) => {
      const d = this.dynamics[i - 1];
      return result + escapehtml(d) + s;
    });
  }
}

export interface StreamTemplateInfo {
  readonly ref: string;
  readonly changed: boolean;
  wireAnnotation():
    | [string, Array<[string, number, number | null, boolean | null]>, string[]]
    | [string, Array<[string, number, number | null, boolean | null]>, string[], true];
}

/**
 * Specialized `HtmlSafeString` produced by `LiveStream.map(...)`.
 * Renders full item HTML on SSR (`toString()`) and emits Phoenix LiveView 1.2.x
 * `stream` + keyed `k`/`kc` comprehension payloads on WebSocket renders.
 */
export class StreamHtmlSafeString extends HtmlSafeString {
  readonly streamInfo: StreamTemplateInfo;
  readonly streamItems: readonly HtmlSafeString[];

  constructor(streamInfo: StreamTemplateInfo, items: readonly HtmlSafeString[]) {
    super([""], [], false, false);
    this.streamInfo = streamInfo;
    this.streamItems = items;
  }

  override toString(): string {
    return this.streamItems.map((item) => item.toString()).join("");
  }

  override partsTree(_includeStatics: boolean = true): Parts {
    if (!this.streamInfo.changed) {
      return { __streamUnchanged: true, __streamRef: this.streamInfo.ref };
    }
    const stream = this.streamInfo.wireAnnotation();
    if (this.streamItems.length === 0) {
      return { d: [], stream };
    }
    let isLiveComponentArray = false;
    const d = this.streamItems.map((c) => {
      if (c.isLiveComponent) {
        isLiveComponentArray = true;
        return [Number(c.statics[0])];
      }
      return Object.values(c.partsTree(false));
    });
    if (isLiveComponentArray) {
      return { d, stream };
    }
    const s = this.streamItems[0].statics;
    return { d, s, stream };
  }
}

export function html(statics: TemplateStringsArray, ...dynamics: unknown[]) {
  return new HtmlSafeString(statics, dynamics);
}

/**
 * Creates a HtmlSafeString from a template string and object.
 * This allows templates to be loaded directly from a file or other
 * source not typically supported by tagged template literals.
 */
export function htmlFromString(template: string, vars: Record<string, unknown> = {}): HtmlSafeString {
  const func = new Function(...Object.keys(vars), "html", "return html`" + template + "`;");
  return func(...Object.values(vars), html);
}
