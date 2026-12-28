/** @jsxImportSource liveviewjs */
import * as fc from "fast-check";
import { Fragment, jsx, jsxDEV, jsxs } from "../../jsx/jsx-runtime";
import { createLiveComponent, LiveComponent } from "../live";
import { LiveComponentsContext } from "../socket/ws/wsLiveComponents";
import { LiveStreamRegistry } from "../stream";
import { deepDiff } from "./diff";
import {
  encodeTemplateStatics,
  html,
  HtmlSafeString,
  Parts,
  preserveEmptyComprehensions,
  stripStreamPayloadsForStorage,
} from "./htmlSafeString";

// ============================================================================
// Phoenix LiveView 1.2.18-equivalent client Rendered simulator
// ============================================================================

type TemplatePool = Record<string, readonly string[]>;

interface ClientStreamItem {
  domId: string;
  html: string;
}

function isPlainObject(value: unknown): value is Parts {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * Recursively clones static templates (`s`, `r`) from a sibling component into a
 * stripped sibling component (Phoenix 1.2.18 `s: cid` / `s: -cid` sharing).
 */
function cloneStaticsFromSibling(target: Parts, source: Parts): Parts {
  const out: Parts = { ...target };
  if (Array.isArray(source.s)) {
    out.s = [...source.s];
  }
  if (source.r !== undefined && out.r === undefined) {
    out.r = source.r;
  }

  for (const [key, srcVal] of Object.entries(source)) {
    if (key === "s" || key === "r" || key === "k" || key === "stream" || key === "p") {
      continue;
    }
    const dstVal = out[key];
    if (isPlainObject(srcVal) && isPlainObject(dstVal)) {
      if (isPlainObject(srcVal.k) && isPlainObject(dstVal.k)) {
        const mergedComp: Parts = { ...dstVal };
        if (mergedComp.s === undefined && Array.isArray(srcVal.s)) {
          mergedComp.s = [...srcVal.s];
        }
        out[key] = mergedComp;
      } else {
        out[key] = cloneStaticsFromSibling(dstVal, srcVal);
      }
    }
  }
  return out;
}

/**
 * Phoenix LiveView 1.2.18 `Rendered` client simulator:
 * - Resolves per-message `p` template pool references (never cached across messages)
 * - Enforces Phoenix's `isNewFingerprint` rule: any non-stream object carrying `s` replaces
 *   the target node wholesale rather than falling back to stale target slots
 * - Merges keyed comprehensions (`k`, `kc`, and optional move entries)
 * - Resolves sibling component static sharing (`c[cid].s = cid | -cid`) and merges `c` trees
 * - Applies `stream` deltas (`reset`, `deletes`, chronological `inserts` with `at`/`limit`/`updateOnly`)
 * - Reconstructs the complete HTML string for exact equality checks against a fresh render
 */
class PhoenixClientSimulator {
  rendered: Parts = {};
  components: Record<string, Parts> = {};
  streams: Map<string, ClientStreamItem[]> = new Map();

  applyInitial(wireRendered: Parts): void {
    this.rendered = {};
    this.components = {};
    this.streams = new Map();
    this.applyDiff(wireRendered);
  }

  applyDiff(wireDiff: Parts): void {
    const clone = structuredClone(wireDiff);
    const templates = isPlainObject(clone.p) ? (clone.p as TemplatePool) : undefined;

    // 1. Merge components (`c`) BEFORE root slots (components never use root `p` pool)
    if (isPlainObject(clone.c)) {
      const incomingC = clone.c as Record<string, Parts>;
      const resolvedC: Record<string, Parts> = {};

      const resolveSibling = (cid: string, visiting: Set<string> = new Set()): Parts => {
        if (resolvedC[cid]) return resolvedC[cid];
        const compDiff = incomingC[cid];
        if (!compDiff) {
          throw new Error(`Missing incoming component cid=${cid}`);
        }
        if (typeof compDiff.s === "number") {
          if (visiting.has(cid)) {
            throw new Error(`Circular sibling component static reference at cid=${cid}`);
          }
          visiting.add(cid);
          const refCid = compDiff.s;
          let source: Parts | undefined;
          if (refCid > 0) {
            source = resolveSibling(String(refCid), visiting);
          } else if (refCid < 0) {
            source = this.components[String(-refCid)];
          }
          if (!source) {
            throw new Error(`Unresolved sibling component static reference s=${refCid} on cid=${cid}`);
          }
          const copy = { ...compDiff };
          delete copy.s;
          resolvedC[cid] = cloneStaticsFromSibling(copy, source);
          return resolvedC[cid];
        }
        resolvedC[cid] = compDiff;
        return resolvedC[cid];
      };

      for (const cid of Object.keys(incomingC)) {
        resolveSibling(cid);
      }

      for (const [cid, compDiff] of Object.entries(resolvedC)) {
        if (this.components[cid]) {
          this.components[cid] = this.mutableMerge(this.components[cid], compDiff, undefined) as Parts;
        } else {
          this.components[cid] = this.mutableMerge({}, compDiff, undefined) as Parts;
        }
      }
    }

    // 2. Merge root rendered tree using per-message `p` pool
    this.rendered = this.mutableMerge(this.rendered, clone, templates) as Parts;
  }

  /**
   * Expands integer `s` static-pool references using the current message's `p` pool
   * and processes any nested `stream` nodes inside newly fingerprinted subtrees.
   */
  private expandTemplateNode(value: unknown, templates?: TemplatePool): unknown {
    if (Array.isArray(value)) {
      return value.map((entry) => this.expandTemplateNode(entry, templates));
    }
    if (!isPlainObject(value)) {
      return value;
    }

    if (Array.isArray(value.stream)) {
      return this.applyStreamNode(undefined, value, templates);
    }

    const out: Parts = {};
    for (const [key, entry] of Object.entries(value)) {
      if (key === "p" || key === "c" || key === "e" || key === "t" || key === "stream") {
        continue;
      }
      if (key === "s") {
        if (typeof entry === "number") {
          if (!templates || !Array.isArray(templates[String(entry)])) {
            throw new Error(`Unresolved static pool index s=${entry} (templates=${JSON.stringify(templates)})`);
          }
          out.s = [...templates[String(entry)]];
        } else if (Array.isArray(entry)) {
          out.s = [...entry];
        } else {
          throw new Error(`Invalid statics field s=${JSON.stringify(entry)}`);
        }
        continue;
      }
      out[key] = this.expandTemplateNode(entry, templates);
    }
    return out;
  }

  private applyStreamNode(target: unknown, source: Parts, templates?: TemplatePool): Parts {
    const prevObj = isPlainObject(target) ? target : {};
    let statics: readonly string[] | undefined = Array.isArray(prevObj.s)
      ? (prevObj.s as readonly string[])
      : undefined;

    if (source.s !== undefined) {
      if (typeof source.s === "number") {
        if (!templates || !Array.isArray(templates[String(source.s)])) {
          throw new Error(`Unresolved stream static pool index s=${source.s}`);
        }
        statics = [...templates[String(source.s)]];
      } else if (Array.isArray(source.s)) {
        statics = [...(source.s as readonly string[])];
      } else {
        throw new Error(`Invalid stream statics s=${JSON.stringify(source.s)}`);
      }
    }

    const [ref, inserts, deletes, reset] = source.stream as [
      string,
      Array<[string, number, number | null, boolean | null]>,
      string[],
      boolean?,
    ];

    const kObj = isPlainObject(source.k) ? (source.k as Parts) : { kc: 0 };
    const kc = typeof kObj.kc === "number" ? kObj.kc : 0;

    // Render each inserted row from `source.k` into HTML using `statics`
    const renderedByDomId = new Map<string, string>();
    if (kc > 0) {
      if (!Array.isArray(statics)) {
        throw new Error(`Stream "${ref}" received kc=${kc} items without cached or incoming statics`);
      }
      // Build unique domIds in forward insertion order (matching LiveStream.uniqueEntries())
      const seen = new Set<string>();
      const uniqueDomIds: string[] = [];
      for (const [domId] of inserts) {
        if (seen.has(domId)) continue;
        seen.add(domId);
        uniqueDomIds.unshift(domId);
      }
      if (uniqueDomIds.length !== kc) {
        throw new Error(`Stream "${ref}" unique insert count (${uniqueDomIds.length}) !== kc (${kc})`);
      }
      for (let i = 0; i < kc; i++) {
        const rawRow = kObj[String(i)];
        if (!isPlainObject(rawRow)) {
          throw new Error(`Stream "${ref}" missing row ${i} in k`);
        }
        const expandedRow = this.expandTemplateNode(rawRow, templates) as Parts;
        const rowHtml = this.renderStaticAndSlots(statics, expandedRow);
        renderedByDomId.set(uniqueDomIds[i], rowHtml);
      }
    }

    // Apply stream DOM mutations: reset -> deletes -> inserts (chronological = reverse of wire inserts)
    let items = this.streams.get(ref) ?? [];
    if (reset === true) {
      items = [];
    }
    if (Array.isArray(deletes) && deletes.length > 0) {
      const deleteSet = new Set(deletes);
      items = items.filter((entry) => !deleteSet.has(entry.domId));
    }
    for (let i = inserts.length - 1; i >= 0; i--) {
      const [domId, at, limit, updateOnly] = inserts[i];
      const itemHtml = renderedByDomId.get(domId);
      if (itemHtml === undefined) {
        throw new Error(`Stream "${ref}" missing rendered HTML for domId="${domId}"`);
      }
      const existingIdx = items.findIndex((entry) => entry.domId === domId);
      if (existingIdx !== -1) {
        // Phoenix updates existing stream items in-place without repositioning
        items[existingIdx] = { domId, html: itemHtml };
      } else if (updateOnly !== true) {
        if (at === -1 || at >= items.length) {
          items.push({ domId, html: itemHtml });
        } else if (at < 0) {
          const idx = Math.max(0, items.length + 1 + at);
          items.splice(idx, 0, { domId, html: itemHtml });
        } else {
          items.splice(at, 0, { domId, html: itemHtml });
        }
      }
      if (limit !== null && limit !== undefined) {
        if (limit === 0) {
          items = [];
        } else if (limit > 0 && items.length > limit) {
          items = items.slice(0, limit);
        } else if (limit < 0 && items.length > -limit) {
          items = items.slice(items.length + limit);
        }
      }
    }
    this.streams.set(ref, items);

    return {
      __streamRef: ref,
      ...(statics !== undefined ? { s: statics } : {}),
    };
  }

  private mutableMerge(target: unknown, source: unknown, templates?: TemplatePool): unknown {
    if (!isPlainObject(source)) {
      return source;
    }

    // Stream delta node: preserve cached `s`, render delta `k`, and apply stream DOM mutations
    if (Array.isArray(source.stream)) {
      return this.applyStreamNode(target, source, templates);
    }

    // Phoenix 1.2.18 `isNewFingerprint(source)`: any node with `s` replaces `target` wholesale!
    if (source.s !== undefined) {
      return this.expandTemplateNode(source, templates);
    }

    // Patching an existing target object in-place
    if (!isPlainObject(target)) {
      throw new Error(
        `Cannot apply patch without statics onto non-object target=${JSON.stringify(target)} with source=${JSON.stringify(source)}`
      );
    }
    const out: Parts = { ...target };

    // Keyed comprehension diff (`k` / `kc` / `km`)
    if (isPlainObject(source.k)) {
      const oldK = isPlainObject(out.k) ? (out.k as Parts) : { kc: 0 };
      const newK = source.k as Parts;
      if (typeof newK.kc !== "number") {
        throw new Error(`Keyed comprehension diff missing numeric kc: ${JSON.stringify(newK)}`);
      }
      // Mirror Phoenix 1.2.18 `mergeKeyed`: `clonedTarget = source.k.km && this.clone(target)`
      const clonedOldK = newK.km === true ? structuredClone(oldK) : undefined;
      const mergedK: Parts = { ...oldK };
      for (const [idx, entry] of Object.entries(newK)) {
        if (idx === "kc" || idx === "km") {
          continue;
        }
        if (typeof entry === "number") {
          if (!clonedOldK) {
            throw new Error(`Keyed move integer ${entry} emitted at index ${idx} without km: true`);
          }
          const moved = clonedOldK[String(entry)];
          if (moved === undefined) {
            throw new Error(`Keyed move referenced missing old index ${entry}`);
          }
          mergedK[idx] = moved;
        } else if (Array.isArray(entry) && typeof entry[0] === "number") {
          if (!clonedOldK) {
            throw new Error(`Keyed move+diff tuple emitted at index ${idx} without km: true`);
          }
          const moved = clonedOldK[String(entry[0])];
          if (moved === undefined) {
            throw new Error(`Keyed move+diff referenced missing old index ${entry[0]}`);
          }
          mergedK[idx] = this.mutableMerge(moved, entry[1], templates);
        } else if (idx in oldK) {
          mergedK[idx] = this.mutableMerge(oldK[idx], entry, templates);
        } else {
          mergedK[idx] = this.expandTemplateNode(entry, templates);
        }
      }
      const prevCount = typeof oldK.kc === "number" ? oldK.kc : 0;
      if (newK.kc < prevCount) {
        for (let i = newK.kc; i < prevCount; i++) {
          delete mergedK[String(i)];
        }
      }
      mergedK.kc = newK.kc;
      out.k = mergedK;
    }

    for (const [key, val] of Object.entries(source)) {
      if (key === "p" || key === "c" || key === "e" || key === "t" || key === "r" || key === "k" || key === "stream") {
        continue;
      }
      out[key] = this.mutableMerge(out[key], val, templates);
    }

    return out;
  }

  toHtml(): string {
    return this.renderNode(this.rendered);
  }

  private renderStaticAndSlots(statics: readonly string[], slots: Parts): string {
    let out = statics[0] ?? "";
    for (let i = 0; i < statics.length - 1; i++) {
      const slotKey = String(i);
      if (!(slotKey in slots)) {
        throw new Error(
          `Missing dynamic slot "${slotKey}" for statics=${JSON.stringify(statics)} in node=${JSON.stringify(slots)}`
        );
      }
      out += this.renderNode(slots[slotKey]);
      out += statics[i + 1];
    }
    return out;
  }

  private renderNode(node: unknown): string {
    if (typeof node === "string") {
      return node;
    }
    if (typeof node === "number") {
      const comp = this.components[String(node)];
      if (!comp) {
        throw new Error(`Dangling LiveComponent CID reference: ${node}`);
      }
      return this.renderNode(comp);
    }
    if (!isPlainObject(node)) {
      throw new Error(`Unexpected rendered node type: ${JSON.stringify(node)}`);
    }

    if (typeof node.__streamRef === "string") {
      const items = this.streams.get(node.__streamRef) ?? [];
      return items.map((entry) => entry.html).join("");
    }

    if (isPlainObject(node.k)) {
      if (!Array.isArray(node.s)) {
        throw new Error(`Keyed comprehension missing statics array: ${JSON.stringify(node)}`);
      }
      const statics = node.s as readonly string[];
      const kObj = node.k as Parts;
      const kc = kObj.kc as number;
      let out = "";
      for (let i = 0; i < kc; i++) {
        const row = kObj[String(i)];
        if (!isPlainObject(row)) {
          throw new Error(`Missing row "${i}" in keyed comprehension (kc=${kc})`);
        }
        out += this.renderStaticAndSlots(statics, row);
      }
      return out;
    }

    if (!Array.isArray(node.s)) {
      throw new Error(`Rendered node missing statics array: ${JSON.stringify(node)}`);
    }
    return this.renderStaticAndSlots(node.s as readonly string[], node);
  }
}

// ============================================================================
// Server diff-pipeline helper (mirrors wsRenderPipeline.ts)
// ============================================================================

class ServerDiffSession {
  private prevParts?: Parts;
  readonly client = new PhoenixClientSimulator();
  lastWirePayload: Parts = {};

  renderStep(template: HtmlSafeString): { wire: Parts; html: string; expectedHtml: string } {
    const rawParts = template.partsTree(true);
    let wire: Parts;

    if (this.prevParts === undefined) {
      this.prevParts = stripStreamPayloadsForStorage(rawParts);
      wire = encodeTemplateStatics(rawParts, true);
      this.client.applyInitial(wire);
    } else {
      const prevParts = this.prevParts;
      const newParts = preserveEmptyComprehensions(prevParts, rawParts);
      const diff = deepDiff(prevParts, newParts);
      this.prevParts = stripStreamPayloadsForStorage(newParts, prevParts);
      wire = encodeTemplateStatics(diff, Array.isArray(diff.s), prevParts);
      this.client.applyDiff(wire);
    }

    this.lastWirePayload = wire;
    return {
      wire,
      html: this.client.toHtml(),
      expectedHtml: template.toString(),
    };
  }
}

// Deterministic fast-check options (fast, reproducible, high coverage)
const FC_OPTS: fc.Parameters<unknown> = { seed: 20261228, numRuns: 100, includeErrorInReport: true };
const FC_ASYNC_OPTS: fc.Parameters<unknown> = { seed: 20261228, numRuns: 60, includeErrorInReport: true };

// Safe arbitrary strings that include HTML special chars to stress escaping parity
const textArb = fc.string({ minLength: 0, maxLength: 14 });
const shortIdArb = fc.constantFrom("a", "b", "c", "d", "e", "f", "g", "h");

// ============================================================================
// 1. Nested Conditionals & Attributes/Classes/Styles
// ============================================================================

interface ConditionalState {
  outerMode: "empty" | "static-only" | "card-a" | "card-b" | "deep" | "list-or-text";
  innerMode: "none" | "text" | "info" | "warn" | "nested";
  showListInBranch: boolean;
  title: string;
  body: string;
  badge: string;
  items: string[];
  className: string | undefined;
  style: string | undefined;
  disabled: boolean;
  dataState: string | null;
  includeSpread: boolean;
}

const conditionalStateArb: fc.Arbitrary<ConditionalState> = fc.record({
  outerMode: fc.constantFrom("empty", "static-only", "card-a", "card-b", "deep", "list-or-text"),
  innerMode: fc.constantFrom("none", "text", "info", "warn", "nested"),
  showListInBranch: fc.boolean(),
  title: textArb,
  body: textArb,
  badge: textArb,
  items: fc.array(textArb, { minLength: 0, maxLength: 4 }),
  className: fc.option(fc.constantFrom("active", "muted", "card highlight", ""), { nil: undefined }),
  style: fc.option(fc.constantFrom("color:red", "display:none", "padding:4px"), { nil: undefined }),
  disabled: fc.boolean(),
  dataState: fc.option(fc.constantFrom("idle", "loading", "ready"), { nil: null }),
  includeSpread: fc.boolean(),
});

function BadgeFC(props: { tone: "info" | "warn"; label: string }): HtmlSafeString {
  return <span className={`badge-${props.tone}`}>{props.label}</span>;
}

function renderConditionalView(s: ConditionalState): HtmlSafeString {
  const renderInner = () => {
    switch (s.innerMode) {
      case "none":
        return null;
      case "text":
        return s.badge;
      case "info":
        return <BadgeFC tone="info" label={s.badge} />;
      case "warn":
        return <BadgeFC tone="warn" label={s.badge} />;
      case "nested":
        return (
          <div className={s.className} style={s.style}>
            <em>{s.badge}</em>
            {s.disabled ? <strong>LOCKED</strong> : <span>{s.title}</span>}
          </div>
        );
    }
  };

  const renderOuter = () => {
    switch (s.outerMode) {
      case "empty":
        return "";
      case "static-only":
        return <p>Static branch with zero dynamics</p>;
      // card-a and card-b intentionally share identical dynamic count (2) with different statics!
      case "card-a":
        return (
          <section className="card-a">
            <h2>{s.title}</h2>
            <p>{s.body}</p>
          </section>
        );
      case "card-b":
        return (
          <article className="card-b">
            <h3>{s.title}</h3>
            <div>{s.body}</div>
          </article>
        );
      case "deep":
        return (
          <div data-state={s.dataState ?? undefined}>
            <header>{s.title}</header>
            {renderInner()}
            <footer>{s.body}</footer>
          </div>
        );
      case "list-or-text":
        // Switches between a comprehension and a non-comprehension template in the same slot
        return s.showListInBranch
          ? s.items.map((item) => <li className="entry">{item}</li>)
          : html`<div class="fallback">${s.title}</div>`;
    }
  };

  const spreadProps = s.includeSpread ? { "data-extra": s.badge, tabIndex: 0 } : {};

  return (
    <main className={s.className} style={s.style} {...spreadProps}>
      <button type="button" disabled={s.disabled} data-state={s.dataState ?? undefined}>
        {s.title}
      </button>
      <div id="branch">{renderOuter()}</div>
      <aside id="inner">{renderInner()}</aside>
    </main>
  );
}

// ============================================================================
// 2. Comprehensions (unkeyed, key={...}, nested 2D, template switches)
// ============================================================================

interface ListItem {
  id: string;
  label: string;
  active: boolean;
}

type ListOp =
  | { kind: "push"; item: ListItem }
  | { kind: "unshift"; item: ListItem }
  | { kind: "pop" }
  | { kind: "shift" }
  | { kind: "mutate"; index: number; label: string; active: boolean }
  | { kind: "swap"; i: number; j: number }
  | { kind: "reverse" }
  | { kind: "clear" }
  | { kind: "refill"; items: ListItem[] }
  | { kind: "toggleTemplate" }
  | { kind: "noop" };

const listItemArb: fc.Arbitrary<ListItem> = fc.record({
  id: shortIdArb,
  label: textArb,
  active: fc.boolean(),
});

const listOpArb: fc.Arbitrary<ListOp> = fc.oneof(
  fc.record({ kind: fc.constant("push" as const), item: listItemArb }),
  fc.record({ kind: fc.constant("unshift" as const), item: listItemArb }),
  fc.constant({ kind: "pop" as const }),
  fc.constant({ kind: "shift" as const }),
  fc.record({
    kind: fc.constant("mutate" as const),
    index: fc.integer({ min: 0, max: 6 }),
    label: textArb,
    active: fc.boolean(),
  }),
  fc.record({
    kind: fc.constant("swap" as const),
    i: fc.integer({ min: 0, max: 6 }),
    j: fc.integer({ min: 0, max: 6 }),
  }),
  fc.constant({ kind: "reverse" as const }),
  fc.constant({ kind: "clear" as const }),
  fc.record({
    kind: fc.constant("refill" as const),
    items: fc.array(listItemArb, { minLength: 1, maxLength: 5 }),
  }),
  fc.constant({ kind: "toggleTemplate" as const }),
  fc.constant({ kind: "noop" as const })
);

function applyListOp(state: { items: ListItem[]; altTemplate: boolean }, op: ListOp): void {
  switch (op.kind) {
    case "push":
      state.items = [...state.items, op.item];
      break;
    case "unshift":
      state.items = [op.item, ...state.items];
      break;
    case "pop":
      state.items = state.items.slice(0, -1);
      break;
    case "shift":
      state.items = state.items.slice(1);
      break;
    case "mutate":
      if (state.items.length > 0) {
        const idx = op.index % state.items.length;
        state.items = state.items.map((it, i) => (i === idx ? { ...it, label: op.label, active: op.active } : it));
      }
      break;
    case "swap":
      if (state.items.length > 1) {
        const a = op.i % state.items.length;
        const b = op.j % state.items.length;
        const copy = [...state.items];
        [copy[a], copy[b]] = [copy[b], copy[a]];
        state.items = copy;
      }
      break;
    case "reverse":
      state.items = [...state.items].reverse();
      break;
    case "clear":
      state.items = [];
      break;
    case "refill":
      state.items = op.items;
      break;
    case "toggleTemplate":
      state.altTemplate = !state.altTemplate;
      break;
    case "noop":
      break;
  }
}

interface GroupItem {
  id: string;
  name: string;
  tags: string[];
}

const groupArb: fc.Arbitrary<GroupItem> = fc.record({
  id: shortIdArb,
  name: textArb,
  tags: fc.array(textArb, { minLength: 0, maxLength: 4 }),
});

// ============================================================================
// 3. Sibling & Nested LiveComponents
// ============================================================================

interface CardCompContext {
  label: string;
  count: number;
  tags: string[];
  highlighted: boolean;
}

type CardCompEvent = { type: "bump" } | { type: "add-tag"; tag: string } | { type: "clear-tags" } | { type: "toggle" };

const CardLiveComponent: LiveComponent<CardCompContext, CardCompEvent> = createLiveComponent<
  CardCompContext,
  CardCompEvent
>({
  mount(socket) {
    socket.assign({
      label: socket.context.label ?? "default",
      count: socket.context.count ?? 0,
      tags: socket.context.tags ?? [],
      highlighted: socket.context.highlighted ?? false,
    });
  },
  update(socket, assigns) {
    if (assigns) {
      socket.assign(assigns);
    }
  },
  handleEvent(event, socket) {
    if (event.type === "bump") {
      socket.assign({ count: socket.context.count + 1 });
    } else if (event.type === "add-tag") {
      socket.assign({ tags: [...socket.context.tags, event.tag] });
    } else if (event.type === "clear-tags") {
      socket.assign({ tags: [] });
    } else if (event.type === "toggle") {
      socket.assign({ highlighted: !socket.context.highlighted });
    }
  },
  render(ctx, meta) {
    return (
      <article className={ctx.highlighted ? "card hi" : "card"} data-cid={String(meta.myself)}>
        <h3>{ctx.label}</h3>
        <output>{ctx.count}</output>
        <ul>
          {ctx.tags.map((t) => (
            <li className="tag">{t}</li>
          ))}
        </ul>
      </article>
    );
  },
});

// ============================================================================
// 4. Streams
// ============================================================================

interface StreamRecord {
  id: number;
  label: string;
  pinned: boolean;
}

type StreamOp =
  | { kind: "append"; id: number; label: string; pinned: boolean; limit: number | null }
  | { kind: "prepend"; id: number; label: string; pinned: boolean; limit: number | null }
  | { kind: "insertAt"; id: number; label: string; pinned: boolean; at: number }
  | { kind: "updateOnly"; id: number; label: string; pinned: boolean }
  | { kind: "deleteByDomId"; id: number }
  | { kind: "reset"; items: StreamRecord[] }
  | { kind: "noop"; counter: number };

const streamLimitArb = fc.option(fc.constantFrom(2, 3, 4, -2, -3, -4), { nil: null });
const streamIdArb = fc.integer({ min: 1, max: 12 });

const streamRecordArb: fc.Arbitrary<StreamRecord> = fc.record({
  id: streamIdArb,
  label: textArb,
  pinned: fc.boolean(),
});

const streamOpArb: fc.Arbitrary<StreamOp> = fc.oneof(
  fc.record({
    kind: fc.constant("append" as const),
    id: streamIdArb,
    label: textArb,
    pinned: fc.boolean(),
    limit: streamLimitArb,
  }),
  fc.record({
    kind: fc.constant("prepend" as const),
    id: streamIdArb,
    label: textArb,
    pinned: fc.boolean(),
    limit: streamLimitArb,
  }),
  fc.record({
    kind: fc.constant("insertAt" as const),
    id: streamIdArb,
    label: textArb,
    pinned: fc.boolean(),
    at: fc.integer({ min: 0, max: 5 }),
  }),
  fc.record({
    kind: fc.constant("updateOnly" as const),
    id: streamIdArb,
    label: textArb,
    pinned: fc.boolean(),
  }),
  fc.record({
    kind: fc.constant("deleteByDomId" as const),
    id: streamIdArb,
  }),
  fc.record({
    kind: fc.constant("reset" as const),
    items: fc.array(streamRecordArb, { minLength: 0, maxLength: 4 }),
  }),
  fc.record({
    kind: fc.constant("noop" as const),
    counter: fc.integer({ min: 0, max: 999 }),
  })
);

function applyReferenceStreamInsert(
  model: Array<{ domId: string; item: StreamRecord }>,
  item: StreamRecord,
  at: number,
  limit: number | null,
  updateOnly: boolean
): Array<{ domId: string; item: StreamRecord }> {
  const domId = `items-${item.id}`;
  let next = [...model];
  const existingIdx = next.findIndex((entry) => entry.domId === domId);
  if (existingIdx !== -1) {
    next[existingIdx] = { domId, item };
  } else if (!updateOnly) {
    if (at === -1 || at >= next.length) {
      next.push({ domId, item });
    } else if (at < 0) {
      const idx = Math.max(0, next.length + 1 + at);
      next.splice(idx, 0, { domId, item });
    } else {
      next.splice(at, 0, { domId, item });
    }
  }
  if (limit !== null) {
    if (limit === 0) {
      next = [];
    } else if (limit > 0 && next.length > limit) {
      next = next.slice(0, limit);
    } else if (limit < 0 && next.length > -limit) {
      next = next.slice(next.length + limit);
    }
  }
  return next;
}

// ============================================================================
// Property Tests
// ============================================================================

describe("Property-based diff & static-pool reconstruction (Phoenix 1.2.18 parity)", () => {
  describe("1. Nested conditionals, branch shape switches, and dynamic attributes/classes/styles", () => {
    it("reconstructs exact HTML across randomized multi-step conditional & attribute transitions", () => {
      fc.assert(
        fc.property(fc.array(conditionalStateArb, { minLength: 2, maxLength: 10 }), (steps) => {
          const session = new ServerDiffSession();
          for (const step of steps) {
            const tpl = renderConditionalView(step);
            const { html: reconstructed, expectedHtml } = session.renderStep(tpl);
            expect(reconstructed).toBe(expectedHtml);
          }

          // Re-rendering the exact final state must emit an empty diff `{}`
          const lastTpl = renderConditionalView(steps[steps.length - 1]);
          const noop = session.renderStep(lastTpl);
          expect(noop.wire).toEqual({});
          expect(noop.html).toBe(noop.expectedHtml);
        }),
        FC_OPTS
      );
    });
  });

  describe("2. Comprehensions (unkeyed, key={...}, nested 2D, empty/refill static caching)", () => {
    it("reconstructs exact HTML across grow/shrink/empty/refill/reorder/template-switch on unkeyed and keyed TSX arrays", () => {
      fc.assert(
        fc.property(
          fc.boolean(),
          fc.array(listItemArb, { minLength: 0, maxLength: 5 }),
          fc.array(listOpArb, { minLength: 2, maxLength: 14 }),
          (useKeys, initialItems, ops) => {
            const state = { items: [...initialItems], altTemplate: false };
            const session = new ServerDiffSession();

            const renderList = () => (
              <section>
                <span className="count">{state.items.length}</span>
                <ul>
                  {state.altTemplate
                    ? state.items.map((item) =>
                        useKeys ? (
                          <div key={item.id} className={item.active ? "alt-on" : "alt-off"}>
                            <span>{item.label}</span>
                          </div>
                        ) : (
                          <div className={item.active ? "alt-on" : "alt-off"}>
                            <span>{item.label}</span>
                          </div>
                        )
                      )
                    : state.items.map((item) =>
                        useKeys ? (
                          <li key={item.id} data-id={item.id} className={item.active ? "on" : "off"}>
                            {item.label}
                          </li>
                        ) : (
                          <li data-id={item.id} className={item.active ? "on" : "off"}>
                            {item.label}
                          </li>
                        )
                      )}
                </ul>
              </section>
            );

            // Initial render
            const init = session.renderStep(renderList());
            expect(init.html).toBe(init.expectedHtml);

            for (const op of ops) {
              applyListOp(state, op);
              const res = session.renderStep(renderList());
              expect(res.html).toBe(res.expectedHtml);
              if (op.kind === "noop") {
                expect(res.wire).toEqual({});
              }
            }
          }
        ),
        FC_OPTS
      );
    });

    it("preserves client cached statics across empty -> refill cycles without resending s/p", () => {
      fc.assert(
        fc.property(
          fc.array(listItemArb, { minLength: 1, maxLength: 4 }),
          fc.array(listItemArb, { minLength: 1, maxLength: 4 }),
          (firstBatch, secondBatch) => {
            const session = new ServerDiffSession();
            const renderBatch = (items: ListItem[]) => (
              <ul>
                {items.map((item) => (
                  <li key={item.id}>{item.label}</li>
                ))}
              </ul>
            );

            const r1 = session.renderStep(renderBatch(firstBatch));
            expect(r1.html).toBe(r1.expectedHtml);

            // Empty emits { "0": { k: { kc: 0 } } } with no s or p
            const rEmpty = session.renderStep(renderBatch([]));
            expect(rEmpty.html).toBe(rEmpty.expectedHtml);
            expect(rEmpty.wire).toEqual({ "0": { k: { kc: 0 } } });
            expect(rEmpty.wire.p).toBeUndefined();

            // Refill reuses client cached statics without resending s or p
            const rRefill = session.renderStep(renderBatch(secondBatch));
            expect(rRefill.html).toBe(rRefill.expectedHtml);
            expect(rRefill.wire.p).toBeUndefined();
            expect((rRefill.wire["0"] as Parts)?.s).toBeUndefined();
          }
        ),
        FC_OPTS
      );
    });

    it("reconstructs exact HTML for nested 2D comprehensions across arbitrary group & tag mutations", () => {
      fc.assert(
        fc.property(
          fc.array(fc.array(groupArb, { minLength: 0, maxLength: 4 }), { minLength: 2, maxLength: 8 }),
          (steps) => {
            const session = new ServerDiffSession();
            const renderGroups = (groups: GroupItem[]) => (
              <div className="board">
                {groups.map((g) => (
                  <section key={g.id} data-group={g.id}>
                    <h4>{g.name}</h4>
                    <ul className="tags">
                      {g.tags.map((tag) => (
                        <li>{tag}</li>
                      ))}
                    </ul>
                  </section>
                ))}
              </div>
            );

            for (const groups of steps) {
              const res = session.renderStep(renderGroups(groups));
              expect(res.html).toBe(res.expectedHtml);
            }
          }
        ),
        FC_OPTS
      );
    });

    it("handles 0-dynamic comprehensions and shared static pool (`p`) deduplication across sibling subtrees", () => {
      type StaticPoolStep = {
        mode: "zero-dyn" | "one-dyn" | "empty";
        count: number;
        labels: string[];
        showBadgeA: boolean;
        showBadgeB: boolean;
        badgeTextA: string;
        badgeTextB: string;
      };

      const stepArb: fc.Arbitrary<StaticPoolStep> = fc.record({
        mode: fc.constantFrom("zero-dyn", "one-dyn", "empty"),
        count: fc.integer({ min: 0, max: 5 }),
        labels: fc.array(textArb, { minLength: 0, maxLength: 5 }),
        showBadgeA: fc.boolean(),
        showBadgeB: fc.boolean(),
        badgeTextA: textArb,
        badgeTextB: textArb,
      });

      fc.assert(
        fc.property(fc.array(stepArb, { minLength: 2, maxLength: 10 }), (steps) => {
          const session = new ServerDiffSession();
          const renderStepView = (s: StaticPoolStep) => {
            const listContent =
              s.mode === "empty"
                ? []
                : s.mode === "zero-dyn"
                  ? Array.from({ length: s.count }, () => html`<li>static-item</li>`)
                  : s.labels.map((label) => <li>{label}</li>);

            return (
              <div className="pool-test">
                {s.showBadgeA ? <BadgeFC tone="info" label={s.badgeTextA} /> : ""}
                {s.showBadgeB ? <BadgeFC tone="info" label={s.badgeTextB} /> : ""}
                <ul>{listContent}</ul>
                <ol>{s.labels.map((label) => (
                  <li>{label}</li>
                ))}</ol>
              </div>
            );
          };

          for (const step of steps) {
            const res = session.renderStep(renderStepView(step));
            expect(res.html).toBe(res.expectedHtml);
          }
        }),
        FC_OPTS
      );
    });
  });

  describe("2b. Keyed comprehension moves (k / kc / km) Phoenix 1.2.18 wire parity", () => {
    interface KeyedItem {
      id: string;
      label: string;
      badge: string;
      active: boolean;
    }

    type KeyedOp =
      | { kind: "reverse" }
      | { kind: "swap"; i: number; j: number }
      | { kind: "moveToTop"; index: number }
      | { kind: "moveAndUpdate"; from: number; to: number; label: string; active: boolean }
      | { kind: "prepend"; label: string; badge: string; active: boolean }
      | { kind: "append"; label: string; badge: string; active: boolean }
      | { kind: "insertAt"; index: number; label: string; badge: string; active: boolean }
      | { kind: "deleteAt"; index: number }
      | { kind: "updateInPlace"; index: number; label: string; badge: string; active: boolean }
      | { kind: "clear" }
      | { kind: "refill"; count: number; labelPrefix: string }
      | { kind: "noop" };

    const keyedOpArb: fc.Arbitrary<KeyedOp> = fc.oneof(
      fc.constant({ kind: "reverse" as const }),
      fc.record({
        kind: fc.constant("swap" as const),
        i: fc.integer({ min: 0, max: 6 }),
        j: fc.integer({ min: 0, max: 6 }),
      }),
      fc.record({
        kind: fc.constant("moveToTop" as const),
        index: fc.integer({ min: 0, max: 6 }),
      }),
      fc.record({
        kind: fc.constant("moveAndUpdate" as const),
        from: fc.integer({ min: 0, max: 6 }),
        to: fc.integer({ min: 0, max: 6 }),
        label: textArb,
        active: fc.boolean(),
      }),
      fc.record({
        kind: fc.constant("prepend" as const),
        label: textArb,
        badge: textArb,
        active: fc.boolean(),
      }),
      fc.record({
        kind: fc.constant("append" as const),
        label: textArb,
        badge: textArb,
        active: fc.boolean(),
      }),
      fc.record({
        kind: fc.constant("insertAt" as const),
        index: fc.integer({ min: 0, max: 6 }),
        label: textArb,
        badge: textArb,
        active: fc.boolean(),
      }),
      fc.record({
        kind: fc.constant("deleteAt" as const),
        index: fc.integer({ min: 0, max: 6 }),
      }),
      fc.record({
        kind: fc.constant("updateInPlace" as const),
        index: fc.integer({ min: 0, max: 6 }),
        label: textArb,
        badge: textArb,
        active: fc.boolean(),
      }),
      fc.constant({ kind: "clear" as const }),
      fc.record({
        kind: fc.constant("refill" as const),
        count: fc.integer({ min: 1, max: 4 }),
        labelPrefix: textArb,
      }),
      fc.constant({ kind: "noop" as const })
    );

    it("emits exact Phoenix 1.2.18 km/old_idx/[old_idx, diff] wire payloads and compact integer moves", () => {
      fc.assert(
        fc.property(
          fc.array(
            fc.record({ label: textArb, badge: textArb, active: fc.boolean() }),
            { minLength: 1, maxLength: 5 }
          ),
          fc.array(keyedOpArb, { minLength: 3, maxLength: 16 }),
          (seedDefs, ops) => {
            let nextSeq = 1;
            const makeItem = (label: string, badge: string, active: boolean): KeyedItem => ({
              id: `k-${nextSeq++}`,
              label,
              badge,
              active,
            });

            let items: KeyedItem[] = seedDefs.map((d) => makeItem(d.label, d.badge, d.active));
            const session = new ServerDiffSession();

            const renderView = (list: KeyedItem[]) => (
              <ul id="keyed-list">
                {list.map((item) => (
                  <li key={item.id} data-id={item.id} className={item.active ? "on" : "off"}>
                    <span>{item.label}</span>
                    <em>{item.badge}</em>
                  </li>
                ))}
              </ul>
            );

            const init = session.renderStep(renderView(items));
            expect(init.html).toBe(init.expectedHtml);
            expect(init.html).not.toContain('key="');

            for (const op of ops) {
              const prev = items.map((x) => ({ ...x }));
              switch (op.kind) {
                case "reverse":
                  items = [...items].reverse();
                  break;
                case "swap":
                  if (items.length > 1) {
                    const a = op.i % items.length;
                    const b = op.j % items.length;
                    const copy = [...items];
                    [copy[a], copy[b]] = [copy[b], copy[a]];
                    items = copy;
                  }
                  break;
                case "moveToTop":
                  if (items.length > 1) {
                    const idx = op.index % items.length;
                    const copy = [...items];
                    const [picked] = copy.splice(idx, 1);
                    copy.unshift(picked);
                    items = copy;
                  }
                  break;
                case "moveAndUpdate":
                  if (items.length > 1) {
                    const from = op.from % items.length;
                    const to = op.to % items.length;
                    const copy = [...items];
                    const [picked] = copy.splice(from, 1);
                    copy.splice(to, 0, { ...picked, label: op.label, active: op.active });
                    items = copy;
                  }
                  break;
                case "prepend":
                  items = [makeItem(op.label, op.badge, op.active), ...items];
                  break;
                case "append":
                  items = [...items, makeItem(op.label, op.badge, op.active)];
                  break;
                case "insertAt": {
                  const pos = items.length === 0 ? 0 : op.index % (items.length + 1);
                  const copy = [...items];
                  copy.splice(pos, 0, makeItem(op.label, op.badge, op.active));
                  items = copy;
                  break;
                }
                case "deleteAt":
                  if (items.length > 0) {
                    const idx = op.index % items.length;
                    items = items.filter((_, i) => i !== idx);
                  }
                  break;
                case "updateInPlace":
                  if (items.length > 0) {
                    const idx = op.index % items.length;
                    items = items.map((it, i) =>
                      i === idx ? { ...it, label: op.label, badge: op.badge, active: op.active } : it
                    );
                  }
                  break;
                case "clear":
                  items = [];
                  break;
                case "refill":
                  items = Array.from({ length: op.count }, (_, n) =>
                    makeItem(`${op.labelPrefix}-${n}`, `b-${n}`, n % 2 === 0)
                  );
                  break;
                case "noop":
                  break;
              }

              const res = session.renderStep(renderView(items));
              expect(res.html).toBe(res.expectedHtml);
              expect(res.html).not.toContain('key="');

              // Cached static template must never be resent after initial non-empty render
              expect(res.wire.p).toBeUndefined();

              const prevById = new Map(prev.map((it, idx) => [it.id, { item: it, idx }]));
              const identicalList =
                prev.length === items.length &&
                items.every(
                  (it, i) =>
                    prev[i].id === it.id &&
                    prev[i].label === it.label &&
                    prev[i].badge === it.badge &&
                    prev[i].active === it.active
                );

              if (identicalList) {
                expect(res.wire).toEqual({});
                continue;
              }

              const listSlot = res.wire["0"] as Parts;
              expect(listSlot).toBeDefined();
              expect(listSlot.s).toBeUndefined();
              const k = listSlot.k as Parts;
              expect(k).toBeDefined();
              expect(k.kc).toBe(items.length);

              let expectedAnyMoved = false;
              for (let i = 0; i < items.length; i++) {
                const cur = items[i];
                const match = prevById.get(cur.id);
                const slotKey = String(i);
                if (!match) {
                  // Brand new key -> full row object
                  expect(isPlainObject(k[slotKey])).toBe(true);
                  continue;
                }
                const moved = match.idx !== i;
                if (moved) expectedAnyMoved = true;
                const changed =
                  match.item.label !== cur.label ||
                  match.item.badge !== cur.badge ||
                  match.item.active !== cur.active;

                if (moved && !changed) {
                  // Moved unchanged entry MUST emit compact integer oldIndex (never full row payload!)
                  expect(k[slotKey]).toBe(match.idx);
                } else if (moved && changed) {
                  // Moved + changed entry MUST emit [oldIndex, entryDiff] tuple
                  expect(Array.isArray(k[slotKey])).toBe(true);
                  const [oldIdx, entryDiff] = k[slotKey] as [number, Parts];
                  expect(oldIdx).toBe(match.idx);
                  expect(isPlainObject(entryDiff)).toBe(true);
                  expect(Object.keys(entryDiff).length).toBeGreaterThan(0);
                } else if (!moved && !changed) {
                  // Unchanged entry at same index MUST be omitted
                  expect(slotKey in k).toBe(false);
                } else {
                  // Changed in-place at same index -> plain diff object
                  expect(isPlainObject(k[slotKey])).toBe(true);
                }
              }

              if (expectedAnyMoved) {
                expect(k.km).toBe(true);
              } else {
                expect(k.km).toBeUndefined();
              }
            }
          }
        ),
        FC_OPTS
      );
    });

    it("preserves key metadata across runtime jsx/jsxs/jsxDEV, Fragment, and function components without emitting key attrs", () => {
      function RowFC({ id, text }: { id: string; text: string }): HtmlSafeString {
        return <li data-id={id}>{text}</li>;
      }

      const initial = [
        { id: "a", text: "Alpha" },
        { id: "b", text: "Beta" },
        { id: "c", text: "Gamma" },
      ];
      const reordered = [
        { id: "c", text: "Gamma!" },
        { id: "a", text: "Alpha" },
        { id: "b", text: "Beta" },
      ];

      // 1. Runtime jsx / jsxs / jsxDEV
      const runtimeSession = new ServerDiffSession();
      const renderRuntime = (rows: typeof initial) =>
        jsx("ul", {
          id: "rt",
          children: rows.map((row, idx) =>
            idx % 3 === 0
              ? jsx("li", { "data-id": row.id, children: row.text }, row.id)
              : idx % 3 === 1
                ? jsxs("li", { "data-id": row.id, children: [row.text] }, row.id)
                : jsxDEV("li", { "data-id": row.id, children: row.text }, row.id, false)
          ),
        });

      const rt1 = runtimeSession.renderStep(renderRuntime(initial));
      expect(rt1.html).toBe(rt1.expectedHtml);
      expect(rt1.html).not.toContain('key="');

      const rt2 = runtimeSession.renderStep(renderRuntime(reordered));
      expect(rt2.html).toBe(rt2.expectedHtml);
      expect(rt2.html).not.toContain('key="');
      const rtK = (rt2.wire["1"] as Parts).k as Parts;
      expect(rtK).toEqual({
        "0": [2, { "1": "Gamma!" }],
        "1": 0,
        "2": 1,
        kc: 3,
        km: true,
      });

      // 2. Function component with key={row.id}
      const fcSession = new ServerDiffSession();
      const renderFC = (rows: typeof initial) => (
        <ul id="fc">
          {rows.map((row) => (
            <RowFC key={row.id} id={row.id} text={row.text} />
          ))}
        </ul>
      );
      const fc1 = fcSession.renderStep(renderFC(initial));
      expect(fc1.html).toBe(fc1.expectedHtml);
      expect(fc1.html).not.toContain('key="');

      const fc2 = fcSession.renderStep(renderFC(reordered));
      expect(fc2.html).toBe(fc2.expectedHtml);
      expect(fc2.html).not.toContain('key="');
      expect((fc2.wire["0"] as Parts).k).toEqual({
        "0": [2, { "1": "Gamma!" }],
        "1": 0,
        "2": 1,
        kc: 3,
        km: true,
      });

      // 3. Fragment with key={row.id}
      const fragSession = new ServerDiffSession();
      const renderFrag = (rows: typeof initial) =>
        jsx("dl", {
          children: rows.map((row) =>
            jsx(Fragment, { children: jsx("dd", { children: row.text }) }, row.id)
          ),
        });
      const fr1 = fragSession.renderStep(renderFrag(initial));
      expect(fr1.html).toBe(fr1.expectedHtml);
      const fr2 = fragSession.renderStep(renderFrag(reordered));
      expect(fr2.html).toBe(fr2.expectedHtml);
      expect((fr2.wire["0"] as Parts).k).toEqual({
        "0": [2, { "0": "Gamma!" }],
        "1": 0,
        "2": 1,
        kc: 3,
        km: true,
      });
    });

    it("reconstructs exact HTML and km moves for nested 2D keyed comprehensions", () => {
      interface KeyedGroup {
        id: string;
        title: string;
        tags: Array<{ id: string; text: string }>;
      }

      const tagArb = fc.record({
        id: fc.constantFrom("t1", "t2", "t3", "t4"),
        text: textArb,
      });
      const uniqueGroupsArb = fc
        .array(
          fc.record({
            id: fc.constantFrom("g1", "g2", "g3", "g4"),
            title: textArb,
            tags: fc.array(tagArb, { minLength: 0, maxLength: 4 }).map((arr) => {
              const seen = new Set<string>();
              return arr.filter((t) => (seen.has(t.id) ? false : (seen.add(t.id), true)));
            }),
          }),
          { minLength: 0, maxLength: 4 }
        )
        .map((arr) => {
          const seen = new Set<string>();
          return arr.filter((g) => (seen.has(g.id) ? false : (seen.add(g.id), true)));
        });

      fc.assert(
        fc.property(fc.array(uniqueGroupsArb, { minLength: 2, maxLength: 10 }), (steps) => {
          const session = new ServerDiffSession();
          const renderGroups = (groups: KeyedGroup[]) => (
            <div className="board">
              {groups.map((g) => (
                <section key={g.id} data-group={g.id}>
                  <h4>{g.title}</h4>
                  <ul>
                    {g.tags.map((tag) => (
                      <li key={tag.id}>{tag.text}</li>
                    ))}
                  </ul>
                </section>
              ))}
            </div>
          );

          for (const groups of steps) {
            const res = session.renderStep(renderGroups(groups));
            expect(res.html).toBe(res.expectedHtml);
            expect(res.html).not.toContain('key="');
          }
        }),
        FC_OPTS
      );
    });
  });

  describe("3. Sibling & nested LiveComponent updates and dynamic `c` trees", () => {
    type CompStep =
      | { kind: "addSibling"; pid: string; label: string; tags: string[]; highlighted: boolean }
      | { kind: "removeSibling"; index: number }
      | { kind: "reorderSiblings" }
      | { kind: "parentUpdate"; index: number; label: string; highlighted: boolean }
      | { kind: "componentEvent"; index: number; event: CardCompEvent }
      | { kind: "sendUpdate"; index: number; label: string; tags: string[] }
      | { kind: "updateHeader"; header: string };

    const compStepArb: fc.Arbitrary<CompStep> = fc.oneof(
      fc.record({
        kind: fc.constant("addSibling" as const),
        pid: fc.constantFrom("s1", "s2", "s3", "s4", "s5", "s6"),
        label: textArb,
        tags: fc.array(textArb, { minLength: 0, maxLength: 3 }),
        highlighted: fc.boolean(),
      }),
      fc.record({
        kind: fc.constant("removeSibling" as const),
        index: fc.integer({ min: 0, max: 5 }),
      }),
      fc.constant({ kind: "reorderSiblings" as const }),
      fc.record({
        kind: fc.constant("parentUpdate" as const),
        index: fc.integer({ min: 0, max: 5 }),
        label: textArb,
        highlighted: fc.boolean(),
      }),
      fc.record({
        kind: fc.constant("componentEvent" as const),
        index: fc.integer({ min: 0, max: 5 }),
        event: fc.oneof(
          fc.constant({ type: "bump" as const }),
          fc.record({ type: fc.constant("add-tag" as const), tag: textArb }),
          fc.constant({ type: "clear-tags" as const }),
          fc.constant({ type: "toggle" as const })
        ),
      }),
      fc.record({
        kind: fc.constant("sendUpdate" as const),
        index: fc.integer({ min: 0, max: 5 }),
        label: textArb,
        tags: fc.array(textArb, { minLength: 0, maxLength: 3 }),
      }),
      fc.record({
        kind: fc.constant("updateHeader" as const),
        header: textArb,
      })
    );

    it("reconstructs exact HTML across sibling CID static sharing (s: cid / s: -cid), component events, and dynamic c trees", async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.array(
            fc.record({
              pid: fc.constantFrom("a", "b", "c"),
              label: textArb,
              tags: fc.array(textArb, { minLength: 0, maxLength: 3 }),
              highlighted: fc.boolean(),
            }),
            { minLength: 1, maxLength: 3 }
          ),
          fc.array(compStepArb, { minLength: 2, maxLength: 10 }),
          async (initialDefs, steps) => {
            // Deduplicate initial pids
            const seenPids = new Set<string>();
            const cards: Array<{ pid: string; label: string; tags: string[]; highlighted: boolean }> = [];
            for (const def of initialDefs) {
              if (!seenPids.has(def.pid)) {
                seenPids.add(def.pid);
                cards.push({ ...def });
              }
            }

            let header = "Initial Header";
            const ctx = new LiveComponentsContext("join-prop", () => {}, () => {});
            const client = new PhoenixClientSimulator();
            let prevRootParts: Parts | undefined;

            // Ground-truth full render directly from current component contexts
            const expectedFullHtml = (): string => {
              const allByPid = new Map(ctx.all().map((st) => [String(st.pid), st]));
              const renderedCards = cards.map((card) => {
                const st = allByPid.get(card.pid)!;
                const c = st.context as CardCompContext;
                return (
                  <article className={c.highlighted ? "card hi" : "card"} data-cid={String(st.cid)}>
                    <h3>{c.label}</h3>
                    <output>{c.count}</output>
                    <ul>
                      {c.tags.map((t) => (
                        <li className="tag">{t}</li>
                      ))}
                    </ul>
                  </article>
                ).toString();
              });
              return `<main><h1>${html`${header}`.toString()}</h1><div class="cards">${renderedCards.join("")}</div></main>`;
            };

            const renderParent = async () => {
              const placeholders = await Promise.all(
                cards.map((card) =>
                  ctx.load(CardLiveComponent, {
                    id: card.pid,
                    label: card.label,
                    tags: card.tags,
                    highlighted: card.highlighted,
                  })
                )
              );
              const view = (
                <main>
                  <h1>{header}</h1>
                  <div className="cards">{placeholders}</div>
                </main>
              );

              if (prevRootParts === undefined) {
                const rawParts = view.partsTree(true);
                prevRootParts = stripStreamPayloadsForStorage(rawParts);
                const { c } = ctx.flushDiffs();
                const parts: Parts = c ? { ...rawParts, c } : rawParts;
                const wire = encodeTemplateStatics(parts, true);
                client.applyInitial(wire);
              } else {
                const prev = prevRootParts;
                const newParts = preserveEmptyComprehensions(prev, view.partsTree(true));
                let diff = deepDiff(prev, newParts);
                prevRootParts = stripStreamPayloadsForStorage(newParts, prev);
                const { c, previousComponents } = ctx.flushDiffs();
                if (c) {
                  for (const [slotKey, slotVal] of Object.entries(newParts)) {
                    if (typeof slotVal === "number" && c[String(slotVal)] !== undefined) {
                      diff[slotKey] = slotVal;
                    }
                  }
                  diff = { ...diff, c };
                }
                const prevForEncoding =
                  Object.keys(previousComponents).length > 0 ? { ...prev, c: previousComponents } : prev;
                const wire = encodeTemplateStatics(diff, Array.isArray(diff.s), prevForEncoding);
                client.applyDiff(wire);
              }
            };

            await renderParent();
            expect(client.toHtml()).toBe(expectedFullHtml());

            for (const step of steps) {
              if (step.kind === "addSibling") {
                if (!cards.some((c) => c.pid === step.pid)) {
                  cards.push({
                    pid: step.pid,
                    label: step.label,
                    tags: step.tags,
                    highlighted: step.highlighted,
                  });
                }
                await renderParent();
              } else if (step.kind === "removeSibling") {
                if (cards.length > 0) {
                  cards.splice(step.index % cards.length, 1);
                }
                await renderParent();
              } else if (step.kind === "reorderSiblings") {
                cards.reverse();
                await renderParent();
              } else if (step.kind === "parentUpdate") {
                if (cards.length > 0) {
                  const target = cards[step.index % cards.length];
                  target.label = step.label;
                  target.highlighted = step.highlighted;
                }
                await renderParent();
              } else if (step.kind === "componentEvent") {
                if (cards.length > 0) {
                  const target = cards[step.index % cards.length];
                  const state = ctx.all().find((st) => String(st.pid) === target.pid);
                  if (state) {
                    const flushed = await ctx.handleEvent(state.cid, step.event);
                    // Sync test shadow copy of tags/highlighted so subsequent parent re-renders don't clobber unintentionally
                    const updatedCtx = ctx.all().find((st) => st.cid === state.cid)!.context as CardCompContext;
                    target.tags = [...updatedCtx.tags];
                    target.highlighted = updatedCtx.highlighted;
                    const compDiff: Parts = flushed.c ? { c: flushed.c } : {};
                    const wire = encodeTemplateStatics(
                      compDiff,
                      false,
                      Object.keys(flushed.previousComponents).length > 0
                        ? { c: flushed.previousComponents }
                        : undefined
                    );
                    client.applyDiff(wire);
                  }
                }
              } else if (step.kind === "sendUpdate") {
                if (cards.length > 0) {
                  const target = cards[step.index % cards.length];
                  target.label = step.label;
                  target.tags = [...step.tags];
                  await ctx.sendUpdate(CardLiveComponent, {
                    id: target.pid,
                    label: step.label,
                    tags: step.tags,
                  });
                  const flushed = ctx.flushDiffs();
                  const compDiff: Parts = flushed.c ? { c: flushed.c } : {};
                  const wire = encodeTemplateStatics(
                    compDiff,
                    false,
                    Object.keys(flushed.previousComponents).length > 0 ? { c: flushed.previousComponents } : undefined
                  );
                  client.applyDiff(wire);
                }
              } else if (step.kind === "updateHeader") {
                header = step.header;
                await renderParent();
              }

              expect(client.toHtml()).toBe(expectedFullHtml());
            }
          }
        ),
        FC_ASYNC_OPTS
      );
    });

    it("reconstructs exact HTML for nested stateful LiveComponents (parent component rendering child components)", async () => {
      interface LeafCtx {
        text: string;
        active: boolean;
      }
      const LeafComp = createLiveComponent<LeafCtx, { type: "flip" }>({
        handleEvent(ev, socket) {
          if (ev.type === "flip") socket.assign({ active: !socket.context.active });
        },
        render(ctx) {
          return <span className={ctx.active ? "leaf-on" : "leaf-off"}>{ctx.text}</span>;
        },
      });

      interface WrapperCtx {
        heading: string;
        leafCid: number;
      }
      const WrapperComp = createLiveComponent<WrapperCtx>({
        render(ctx) {
          return (
            <section className="wrapper">
              <h2>{ctx.heading}</h2>
              <div className="slot">{new HtmlSafeString([String(ctx.leafCid)], [], true)}</div>
            </section>
          );
        },
      });

      await fc.assert(
        fc.asyncProperty(
          fc.array(
            fc.record({
              heading: textArb,
              leafA: textArb,
              leafB: textArb,
              useSecondLeaf: fc.boolean(),
              flipLeaf: fc.boolean(),
            }),
            { minLength: 2, maxLength: 8 }
          ),
          async (steps) => {
            const ctx = new LiveComponentsContext("join-nested", () => {}, () => {});
            const client = new PhoenixClientSimulator();
            let prevRoot: Parts | undefined;

            for (const step of steps) {
              const leafPid = step.useSecondLeaf ? "leaf-b" : "leaf-a";
              const leafText = step.useSecondLeaf ? step.leafB : step.leafA;
              const leafPlaceholder = await ctx.load(LeafComp, { id: leafPid, text: leafText, active: false });
              const leafCid = Number(leafPlaceholder.statics[0]);
              const wrapperPlaceholder = await ctx.load(WrapperComp, {
                id: "wrap-1",
                heading: step.heading,
                leafCid,
              });
              const rootView = <main>{wrapperPlaceholder}</main>;

              if (prevRoot === undefined) {
                const raw = rootView.partsTree(true);
                prevRoot = stripStreamPayloadsForStorage(raw);
                const { c } = ctx.flushDiffs();
                const wire = encodeTemplateStatics(c ? { ...raw, c } : raw, true);
                client.applyInitial(wire);
              } else {
                const prev = prevRoot;
                const next = preserveEmptyComprehensions(prev, rootView.partsTree(true));
                let diff = deepDiff(prev, next);
                prevRoot = stripStreamPayloadsForStorage(next, prev);
                const { c, previousComponents } = ctx.flushDiffs();
                if (c) {
                  for (const [k, v] of Object.entries(next)) {
                    if (typeof v === "number" && c[String(v)] !== undefined) diff[k] = v;
                  }
                  diff = { ...diff, c };
                }
                const prevEnc = Object.keys(previousComponents).length > 0 ? { ...prev, c: previousComponents } : prev;
                client.applyDiff(encodeTemplateStatics(diff, Array.isArray(diff.s), prevEnc));
              }

              let expectedActive = false;
              if (step.flipLeaf) {
                const leafState = ctx.all().find((st) => String(st.pid) === leafPid)!;
                const flushed = await ctx.handleEvent(leafState.cid, { type: "flip" });
                expectedActive = (ctx.all().find((st) => st.cid === leafState.cid)!.context as LeafCtx).active;
                const wire = encodeTemplateStatics(
                  flushed.c ? { c: flushed.c } : {},
                  false,
                  Object.keys(flushed.previousComponents).length > 0 ? { c: flushed.previousComponents } : undefined
                );
                client.applyDiff(wire);
              } else {
                const leafState = ctx.all().find((st) => String(st.pid) === leafPid)!;
                expectedActive = (leafState.context as LeafCtx).active;
              }

              const expected = (
                <main>
                  <section className="wrapper">
                    <h2>{step.heading}</h2>
                    <div className="slot">
                      <span className={expectedActive ? "leaf-on" : "leaf-off"}>{leafText}</span>
                    </div>
                  </section>
                </main>
              ).toString();

              expect(client.toHtml()).toBe(expected);
            }
          }
        ),
        FC_ASYNC_OPTS
      );
    });

    it("reconstructs exact HTML when a slot transitions across empty, regular comprehension, LiveComponent array, and template", async () => {
      const PillComp = createLiveComponent<{ label: string }>({
        render(ctx) {
          return <span className="pill">{ctx.label}</span>;
        },
      });

      type SlotMode = "empty" | "regular-list" | "component-list" | "single-template";
      const slotStepArb = fc.record({
        mode: fc.constantFrom<SlotMode>("empty", "regular-list", "component-list", "single-template"),
        values: fc.array(textArb, { minLength: 0, maxLength: 3 }),
        singleText: textArb,
      });

      await fc.assert(
        fc.asyncProperty(fc.array(slotStepArb, { minLength: 2, maxLength: 10 }), async (steps) => {
          const ctx = new LiveComponentsContext("join-slot-switch", () => {}, () => {});
          const client = new PhoenixClientSimulator();
          let prevRoot: Parts | undefined;

          for (const step of steps) {
            let slotNode: unknown;
            let expectedSlotHtml: string;

            if (step.mode === "empty") {
              slotNode = [];
              expectedSlotHtml = "";
            } else if (step.mode === "regular-list") {
              slotNode = step.values.map((v) => <li>{v}</li>);
              expectedSlotHtml = step.values.map((v) => (<li>{v}</li>).toString()).join("");
            } else if (step.mode === "component-list") {
              const placeholders = await Promise.all(
                step.values.map((v, idx) => ctx.load(PillComp, { id: `pill-${idx}`, label: v }))
              );
              slotNode = placeholders;
              expectedSlotHtml = step.values.map((v) => (<span className="pill">{v}</span>).toString()).join("");
            } else {
              slotNode = <p className="solo">{step.singleText}</p>;
              expectedSlotHtml = (<p className="solo">{step.singleText}</p>).toString();
            }

            const rootView = <div className="host">{slotNode as any}</div>;

            if (prevRoot === undefined) {
              const raw = rootView.partsTree(true);
              prevRoot = stripStreamPayloadsForStorage(raw);
              const { c } = ctx.flushDiffs();
              client.applyInitial(encodeTemplateStatics(c ? { ...raw, c } : raw, true));
            } else {
              const prev = prevRoot;
              const next = preserveEmptyComprehensions(prev, rootView.partsTree(true));
              let diff = deepDiff(prev, next);
              prevRoot = stripStreamPayloadsForStorage(next, prev);
              const { c, previousComponents } = ctx.flushDiffs();
              if (c) {
                for (const [k, v] of Object.entries(next)) {
                  if (typeof v === "number" && c[String(v)] !== undefined) diff[k] = v;
                }
                diff = { ...diff, c };
              }
              const prevEnc = Object.keys(previousComponents).length > 0 ? { ...prev, c: previousComponents } : prev;
              client.applyDiff(encodeTemplateStatics(diff, Array.isArray(diff.s), prevEnc));
            }

            expect(client.toHtml()).toBe(`<div class="host">${expectedSlotHtml}</div>`);
          }
        }),
        FC_ASYNC_OPTS
      );
    });
  });

  describe("4. Streams (stream, streamInsert, streamDeleteByDomId, reset: true, unchanged omission)", () => {
    it("reconstructs exact stream DOM HTML across randomized stream operations and prunes server memory", () => {
      fc.assert(
        fc.property(
          fc.array(streamRecordArb, { minLength: 0, maxLength: 4 }),
          fc.array(streamOpArb, { minLength: 2, maxLength: 14 }),
          (initialItems, ops) => {
            const registry = new LiveStreamRegistry();
            const session = new ServerDiffSession();
            let counter = 0;

            // Independent reference DOM model
            let expectedModel: Array<{ domId: string; item: StreamRecord }> = [];
            registry.stream<StreamRecord>("items", initialItems);
            for (const item of initialItems) {
              expectedModel = applyReferenceStreamInsert(expectedModel, item, -1, null, false);
            }

            const renderView = () => {
              const stream = registry.getStream<StreamRecord>("items")!;
              return (
                <main>
                  <span id="counter">{counter}</span>
                  <ul id="items" phx-update="stream">
                    {stream.map(([domId, item]) => (
                      <li id={domId} className={item.pinned ? "pin" : "std"}>
                        {item.label}
                      </li>
                    ))}
                  </ul>
                </main>
              );
            };

            const renderExpectedHtml = () =>
              (
                <main>
                  <span id="counter">{counter}</span>
                  <ul id="items" phx-update="stream">
                    {expectedModel.map(({ domId, item }) => (
                      <li id={domId} className={item.pinned ? "pin" : "std"}>
                        {item.label}
                      </li>
                    ))}
                  </ul>
                </main>
              ).toString();

            // Initial render
            const initRes = session.renderStep(renderView());
            registry.pruneAll();
            expect(initRes.html).toBe(renderExpectedHtml());

            let hasSentStreamStatics = initialItems.length > 0;

            for (const op of ops) {
              const stream = registry.getStream<StreamRecord>("items")!;
              expect(stream.inserts).toEqual([]);
              expect(stream.deletes).toEqual([]);
              expect(stream.reset).toBe(false);
              expect(stream.changed).toBe(false);

              let streamMutated = true;
              switch (op.kind) {
                case "append": {
                  const item: StreamRecord = { id: op.id, label: op.label, pinned: op.pinned };
                  registry.streamInsert("items", item, { at: -1, limit: op.limit ?? undefined });
                  expectedModel = applyReferenceStreamInsert(expectedModel, item, -1, op.limit, false);
                  break;
                }
                case "prepend": {
                  const item: StreamRecord = { id: op.id, label: op.label, pinned: op.pinned };
                  registry.streamInsert("items", item, { at: 0, limit: op.limit ?? undefined });
                  expectedModel = applyReferenceStreamInsert(expectedModel, item, 0, op.limit, false);
                  break;
                }
                case "insertAt": {
                  const item: StreamRecord = { id: op.id, label: op.label, pinned: op.pinned };
                  registry.streamInsert("items", item, { at: op.at });
                  expectedModel = applyReferenceStreamInsert(expectedModel, item, op.at, null, false);
                  break;
                }
                case "updateOnly": {
                  const item: StreamRecord = { id: op.id, label: op.label, pinned: op.pinned };
                  registry.streamInsert("items", item, { updateOnly: true });
                  expectedModel = applyReferenceStreamInsert(expectedModel, item, -1, null, true);
                  break;
                }
                case "deleteByDomId": {
                  const domId = `items-${op.id}`;
                  registry.streamDeleteByDomId("items", domId);
                  expectedModel = expectedModel.filter((e) => e.domId !== domId);
                  break;
                }
                case "reset": {
                  registry.stream("items", op.items, { reset: true });
                  expectedModel = [];
                  for (const item of op.items) {
                    expectedModel = applyReferenceStreamInsert(expectedModel, item, -1, null, false);
                  }
                  break;
                }
                case "noop": {
                  counter = op.counter;
                  streamMutated = false;
                  break;
                }
              }

              const hadItemsInDelta = stream.inserts.length > 0;
              const stepRes = session.renderStep(renderView());
              registry.pruneAll();

              expect(stepRes.html).toBe(renderExpectedHtml());

              if (!streamMutated) {
                // Unchanged stream slot must be completely omitted from the diff
                expect(stepRes.wire["1"]).toBeUndefined();
              } else if (hasSentStreamStatics) {
                // Once stream item statics are cached by the client, do not resend s or p
                const ulDiff = stepRes.wire["1"] as Parts | undefined;
                const streamSlotDiff = ulDiff?.["2"] as Parts | undefined;
                expect(streamSlotDiff?.s).toBeUndefined();
                expect(stepRes.wire.p).toBeUndefined();
              }

              if (hadItemsInDelta) {
                hasSentStreamStatics = true;
              }
            }
          }
        ),
        FC_OPTS
      );
    });

    it("reconstructs exact HTML for component-scoped streams inside stateful LiveComponents", async () => {
      type CompStreamEvent =
        | { type: "insert"; id: number; label: string; pinned: boolean; at: number }
        | { type: "delete"; id: number }
        | { type: "reset"; items: StreamRecord[] }
        | { type: "rename"; title: string };

      const StreamListComp = createLiveComponent<{ title: string }, CompStreamEvent>({
        mount(socket) {
          socket.stream<StreamRecord>("rows", [{ id: 1, label: "init", pinned: false }]);
        },
        handleEvent(event, socket) {
          if (event.type === "insert") {
            socket.streamInsert(
              "rows",
              { id: event.id, label: event.label, pinned: event.pinned },
              { at: event.at }
            );
          } else if (event.type === "delete") {
            socket.streamDeleteByDomId("rows", `rows-${event.id}`);
          } else if (event.type === "reset") {
            socket.stream("rows", event.items, { reset: true });
          } else if (event.type === "rename") {
            socket.assign({ title: event.title });
          }
        },
        render(ctx, meta) {
          return (
            <section className="comp-stream">
              <h2>{ctx.title}</h2>
              <ul phx-update="stream">
                {meta.streams!.rows.map(([domId, item]: [string, StreamRecord]) => (
                  <li id={domId} className={item.pinned ? "pin" : "std"}>
                    {item.label}
                  </li>
                ))}
              </ul>
            </section>
          );
        },
      });

      const compStreamEventArb: fc.Arbitrary<CompStreamEvent> = fc.oneof(
        fc.record({
          type: fc.constant("insert" as const),
          id: streamIdArb,
          label: textArb,
          pinned: fc.boolean(),
          at: fc.constantFrom(-1, 0),
        }),
        fc.record({ type: fc.constant("delete" as const), id: streamIdArb }),
        fc.record({
          type: fc.constant("reset" as const),
          items: fc.array(streamRecordArb, { minLength: 0, maxLength: 3 }),
        }),
        fc.record({ type: fc.constant("rename" as const), title: textArb })
      );

      await fc.assert(
        fc.asyncProperty(fc.array(compStreamEventArb, { minLength: 2, maxLength: 10 }), async (events) => {
          const ctx = new LiveComponentsContext("join-comp-stream", () => {}, () => {});
          const client = new PhoenixClientSimulator();
          let title = "Rows";
          let expectedModel: Array<{ domId: string; item: StreamRecord }> = [
            { domId: "rows-1", item: { id: 1, label: "init", pinned: false } },
          ];

          const placeholder = await ctx.load(StreamListComp, { id: "cs1", title });
          const rootView = <main>{placeholder}</main>;
          const raw = rootView.partsTree(true);
          const { c } = ctx.flushDiffs();
          ctx.pruneStreams();
          client.applyInitial(encodeTemplateStatics(c ? { ...raw, c } : raw, true));

          const renderExpected = () =>
            (
              <main>
                <section className="comp-stream">
                  <h2>{title}</h2>
                  <ul phx-update="stream">
                    {expectedModel.map(({ domId, item }) => (
                      <li id={domId} className={item.pinned ? "pin" : "std"}>
                        {item.label}
                      </li>
                    ))}
                  </ul>
                </section>
              </main>
            ).toString();

          expect(client.toHtml()).toBe(renderExpected());

          for (const ev of events) {
            const flushed = await ctx.handleEvent(1, ev);
            ctx.pruneStreams();
            if (ev.type === "insert") {
              const item: StreamRecord = { id: ev.id, label: ev.label, pinned: ev.pinned };
              const domId = `rows-${item.id}`;
              const existing = expectedModel.findIndex((e) => e.domId === domId);
              if (existing !== -1) {
                expectedModel[existing] = { domId, item };
              } else if (ev.at === 0) {
                expectedModel = [{ domId, item }, ...expectedModel];
              } else {
                expectedModel = [...expectedModel, { domId, item }];
              }
            } else if (ev.type === "delete") {
              expectedModel = expectedModel.filter((e) => e.domId !== `rows-${ev.id}`);
            } else if (ev.type === "reset") {
              expectedModel = [];
              for (const item of ev.items) {
                const domId = `rows-${item.id}`;
                const existing = expectedModel.findIndex((e) => e.domId === domId);
                if (existing !== -1) {
                  expectedModel[existing] = { domId, item };
                } else {
                  expectedModel.push({ domId, item });
                }
              }
            } else if (ev.type === "rename") {
              title = ev.title;
            }

            const wire = encodeTemplateStatics(
              flushed.c ? { c: flushed.c } : {},
              false,
              Object.keys(flushed.previousComponents).length > 0 ? { c: flushed.previousComponents } : undefined
            );
            client.applyDiff(wire);
            expect(client.toHtml()).toBe(renderExpected());
          }
        }),
        FC_ASYNC_OPTS
      );
    });

    it("handles batched multi-mutations per render cycle (including duplicate domId inserts and empty-start streams)", () => {
      type MicroMutation =
        | { kind: "insert"; id: number; label: string; pinned: boolean; at: number }
        | { kind: "delete"; id: number }
        | { kind: "reset"; items: StreamRecord[] };

      const microArb: fc.Arbitrary<MicroMutation> = fc.oneof(
        fc.record({
          kind: fc.constant("insert" as const),
          id: fc.integer({ min: 1, max: 5 }),
          label: textArb,
          pinned: fc.boolean(),
          at: fc.constantFrom(-1, 0),
        }),
        fc.record({
          kind: fc.constant("delete" as const),
          id: fc.integer({ min: 1, max: 5 }),
        }),
        fc.record({
          kind: fc.constant("reset" as const),
          items: fc.array(streamRecordArb, { minLength: 0, maxLength: 3 }),
        })
      );

      fc.assert(
        fc.property(
          fc.array(fc.array(microArb, { minLength: 0, maxLength: 4 }), { minLength: 2, maxLength: 8 }),
          (cycles) => {
            const registry = new LiveStreamRegistry();
            const session = new ServerDiffSession();
            // Intentionally start with an EMPTY stream to verify deferred statics delivery
            registry.stream<StreamRecord>("items", []);
            let expectedModel: Array<{ domId: string; item: StreamRecord }> = [];

            const renderView = () => {
              const stream = registry.getStream<StreamRecord>("items")!;
              return (
                <ul id="batch-items" phx-update="stream">
                  {stream.map(([domId, item]) => (
                    <li id={domId} data-pin={item.pinned ? "1" : "0"}>
                      {item.label}
                    </li>
                  ))}
                </ul>
              );
            };

            const renderExpected = () =>
              (
                <ul id="batch-items" phx-update="stream">
                  {expectedModel.map(({ domId, item }) => (
                    <li id={domId} data-pin={item.pinned ? "1" : "0"}>
                      {item.label}
                    </li>
                  ))}
                </ul>
              ).toString();

            const init = session.renderStep(renderView());
            registry.pruneAll();
            expect(init.html).toBe(renderExpected());

            for (const batch of cycles) {
              // Note: Phoenix applies reset -> all deletes -> all inserts (chronological)
              // for a single render cycle, keeping the latest rendered HTML per domId.
              let hadReset = false;
              const cycleDeletes = new Set<string>();
              const cycleInserts: Array<{ item: StreamRecord; at: number }> = [];

              for (const mut of batch) {
                if (mut.kind === "insert") {
                  const item: StreamRecord = { id: mut.id, label: mut.label, pinned: mut.pinned };
                  registry.streamInsert("items", item, { at: mut.at });
                  cycleInserts.push({ item, at: mut.at });
                } else if (mut.kind === "delete") {
                  const domId = `items-${mut.id}`;
                  registry.streamDeleteByDomId("items", domId);
                  cycleDeletes.add(domId);
                } else if (mut.kind === "reset") {
                  registry.stream("items", mut.items, { reset: true });
                  hadReset = true;
                  for (const item of mut.items) {
                    cycleInserts.push({ item, at: -1 });
                  }
                }
              }

              // Compute latest item per domId for this cycle (matching LiveStream.uniqueEntries)
              const latestByDomId = new Map<string, StreamRecord>();
              for (const ins of cycleInserts) {
                latestByDomId.set(`items-${ins.item.id}`, ins.item);
              }
              if (hadReset) {
                expectedModel = [];
              }
              if (cycleDeletes.size > 0) {
                expectedModel = expectedModel.filter((e) => !cycleDeletes.has(e.domId));
              }
              for (const ins of cycleInserts) {
                const latest = latestByDomId.get(`items-${ins.item.id}`)!;
                expectedModel = applyReferenceStreamInsert(expectedModel, latest, ins.at, null, false);
              }

              const res = session.renderStep(renderView());
              registry.pruneAll();
              expect(res.html).toBe(renderExpected());
            }
          }
        ),
        FC_OPTS
      );
    });
  });
});
