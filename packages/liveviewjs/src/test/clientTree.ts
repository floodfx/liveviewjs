import type { Parts } from "../server";

type TemplatePool = Record<string, readonly string[]>;

interface ClientStreamItem {
  domId: string;
  html: string;
}

function isPlainObject(value: unknown): value is Parts {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * Injects `data-phx-component="<cid>"` on the first opening tag of a rendered stateful
 * LiveComponent HTML string (matching Phoenix LiveView 1.2.x client and SSR output).
 */
function injectComponentCidAttr(renderedHtml: string, cid: number): string {
  const firstTagMatch = /^\s*<[a-zA-Z][a-zA-Z0-9-]*[^>]*>/.exec(renderedHtml);
  if (!firstTagMatch || /\bdata-phx-component=/.test(firstTagMatch[0])) {
    return renderedHtml;
  }
  return renderedHtml.replace(
    /^(\s*<[a-zA-Z][a-zA-Z0-9-]*)(?=[\s>/]|$)/,
    `$1 data-phx-component="${cid}"`
  );
}

/**
 * Recursively clones static templates (`s`, `r`) from a sibling component into a
 * stripped sibling component (Phoenix 1.2.x `s: cid` / `s: -cid` sharing).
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
 * Internal Phoenix LiveView 1.2.x client `Rendered` tree merger used by `mountTestLiveView`
 * to reconstruct the exact client DOM HTML from real `WsHandler` wire diffs (`p`, `k`/`kc`,
 * `c`, sibling `s: cid|-cid`, and `stream` deltas).
 */
export class PhoenixClientTree {
  private rendered: Parts = {};
  private components: Record<string, Parts> = {};
  private streams: Map<string, ClientStreamItem[]> = new Map();

  applyInitial(wireRendered: Parts): void {
    this.rendered = {};
    this.components = {};
    this.streams = new Map();
    this.applyDiff(wireRendered);
  }

  applyDiff(wireDiff: Parts): void {
    const clone = structuredClone(wireDiff);
    const templates = isPlainObject(clone.p) ? (clone.p as TemplatePool) : undefined;

    // 1. Merge LiveComponents (`c`) before root slots (components never reference root `p` pool)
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
        const existing = this.components[cid];
        this.components[cid] = this.mutableMerge(existing ?? {}, compDiff, undefined) as Parts;
      }
    }

    // 2. Merge root rendered tree using per-message `p` template pool
    this.rendered = this.mutableMerge(this.rendered, clone, templates) as Parts;
  }

  toHtml(): string {
    if (Object.keys(this.rendered).length === 0) {
      return "";
    }
    return this.renderNode(this.rendered);
  }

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
      if (key === "p" || key === "c" || key === "e" || key === "t" || key === "r" || key === "stream") {
        continue;
      }
      if (key === "s") {
        if (typeof entry === "number") {
          if (!templates || !Array.isArray(templates[String(entry)])) {
            throw new Error(`Unresolved static pool index s=${entry}`);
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

    const renderedByDomId = new Map<string, string>();
    if (kc > 0) {
      if (!Array.isArray(statics)) {
        throw new Error(`Stream "${ref}" received kc=${kc} items without cached or incoming statics`);
      }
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
        renderedByDomId.set(uniqueDomIds[i], this.renderStaticAndSlots(statics, expandedRow));
      }
    }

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

    if (Array.isArray(source.stream)) {
      return this.applyStreamNode(target, source, templates);
    }

    // Phoenix 1.2.x `isNewFingerprint(source)`: any node carrying `s` replaces target wholesale
    if (source.s !== undefined) {
      return this.expandTemplateNode(source, templates);
    }

    if (!isPlainObject(target)) {
      throw new Error(
        `Cannot apply patch without statics onto non-object target=${JSON.stringify(target)}`
      );
    }
    const out: Parts = { ...target };

    if (isPlainObject(source.k)) {
      const oldK = isPlainObject(out.k) ? (out.k as Parts) : { kc: 0 };
      const newK = source.k as Parts;
      if (typeof newK.kc !== "number") {
        throw new Error(`Keyed comprehension diff missing numeric kc`);
      }
      const mergedK: Parts = { kc: newK.kc };
      for (let i = 0; i < newK.kc; i++) {
        const idx = String(i);
        if (idx in newK) {
          const entry = newK[idx];
          if (typeof entry === "number") {
            const moved = oldK[String(entry)];
            if (moved === undefined) {
              throw new Error(`Keyed move referenced missing old index ${entry}`);
            }
            mergedK[idx] = moved;
          } else if (Array.isArray(entry) && typeof entry[0] === "number") {
            const moved = oldK[String(entry[0])];
            if (moved === undefined) {
              throw new Error(`Keyed move+diff referenced missing old index ${entry[0]}`);
            }
            mergedK[idx] = this.mutableMerge(moved, entry[1], templates);
          } else if (idx in oldK) {
            mergedK[idx] = this.mutableMerge(oldK[idx], entry, templates);
          } else {
            mergedK[idx] = this.expandTemplateNode(entry, templates);
          }
        } else {
          if (!(idx in oldK)) {
            throw new Error(`Keyed comprehension omitted index ${idx} missing in client cache`);
          }
          mergedK[idx] = oldK[idx];
        }
      }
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

  private renderStaticAndSlots(statics: readonly string[], slots: Parts): string {
    let out = statics[0] ?? "";
    for (let i = 0; i < statics.length - 1; i++) {
      const slotKey = String(i);
      if (!(slotKey in slots)) {
        throw new Error(`Missing dynamic slot "${slotKey}" for statics=${JSON.stringify(statics)}`);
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
      return injectComponentCidAttr(this.renderNode(comp), node);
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
        throw new Error(`Keyed comprehension missing statics array`);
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

    if (Array.isArray(node.d)) {
      const statics = Array.isArray(node.s) ? (node.s as readonly string[]) : ["", ""];
      let out = "";
      for (const row of node.d as unknown[][]) {
        const slotMap: Parts = {};
        for (let i = 0; i < row.length; i++) {
          slotMap[String(i)] = row[i];
        }
        out += this.renderStaticAndSlots(statics, slotMap);
      }
      return out;
    }

    if (!Array.isArray(node.s)) {
      throw new Error(`Rendered node missing statics array`);
    }
    return this.renderStaticAndSlots(node.s as readonly string[], node);
  }
}
