const VOID_ELEMENTS = new Set([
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

const RAW_TEXT_ELEMENTS = new Set(["script", "style"]);

const NAMED_ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: "\u00a0",
};

/**
 * Decodes HTML named, decimal (`&#39;`), and hexadecimal (`&#x2F;`) character references.
 */
export function decodeHtmlEntities(input: string): string {
  if (!input.includes("&")) return input;
  return input.replace(/&(?:#x([0-9a-fA-F]+)|#(\d+)|([a-zA-Z]+));/g, (match, hex, dec, named) => {
    if (hex) {
      const code = Number.parseInt(hex, 16);
      return Number.isFinite(code) ? String.fromCodePoint(code) : match;
    }
    if (dec) {
      const code = Number.parseInt(dec, 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : match;
    }
    if (named && Object.prototype.hasOwnProperty.call(NAMED_ENTITIES, named)) {
      return NAMED_ENTITIES[named];
    }
    return match;
  });
}

function escapeAttrValue(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function escapeTextContent(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

export interface HtmlTextNode {
  readonly kind: "text";
  readonly text: string;
  parent: HtmlElementNode | null;
}

export interface HtmlElementNode {
  readonly kind: "element";
  readonly tag: string;
  readonly attrs: Record<string, string>;
  readonly children: HtmlNode[];
  parent: HtmlElementNode | null;
}

export type HtmlNode = HtmlElementNode | HtmlTextNode;

/**
 * Matched HTML element wrapper returned by `element()` / `elements()`.
 */
export interface TestElement {
  /** Lowercase HTML tag name (e.g. `"button"`, `"input"`, `"div"`). */
  readonly tag: string;
  /** Decoded HTML attributes on this element (`""` for boolean attributes). */
  readonly attrs: Readonly<Record<string, string>>;
  /** Returns a single attribute value, or `undefined` if not present. */
  attr(name: string): string | undefined;
  /** Returns the decoded text content of this element and its descendants. */
  text(): string;
  /** Returns the serialized outer HTML of this element. */
  html(): string;
  /** Returns the serialized inner HTML of this element. */
  innerHtml(): string;
  /** Queries the first descendant matching a CSS selector, or `null`. */
  query(selector: string): TestElement | null;
  /** Queries all descendants matching a CSS selector. */
  queryAll(selector: string): TestElement[];
}

export function extractText(node: HtmlNode): string {
  if (node.kind === "text") return node.text;
  let out = "";
  for (const child of node.children) {
    out += extractText(child);
  }
  return out;
}

export function serializeInnerHtml(node: HtmlElementNode): string {
  let out = "";
  for (const child of node.children) {
    out += child.kind === "text" ? escapeTextContent(child.text) : serializeOuterHtml(child);
  }
  return out;
}

export function serializeOuterHtml(node: HtmlElementNode): string {
  let attrsStr = "";
  for (const [key, val] of Object.entries(node.attrs)) {
    attrsStr += val === "" ? ` ${key}` : ` ${key}="${escapeAttrValue(val)}"`;
  }
  if (VOID_ELEMENTS.has(node.tag)) {
    return `<${node.tag}${attrsStr}>`;
  }
  return `<${node.tag}${attrsStr}>${serializeInnerHtml(node)}</${node.tag}>`;
}

export function wrapElement(node: HtmlElementNode): TestElement {
  return {
    tag: node.tag,
    attrs: node.attrs,
    attr(name: string): string | undefined {
      const lower = name.toLowerCase();
      return Object.prototype.hasOwnProperty.call(node.attrs, lower) ? node.attrs[lower] : undefined;
    },
    text: () => extractText(node),
    html: () => serializeOuterHtml(node),
    innerHtml: () => serializeInnerHtml(node),
    query: (selector: string) => {
      const hit = querySelectorNode(node, selector);
      return hit ? wrapElement(hit) : null;
    },
    queryAll: (selector: string) => querySelectorAllNodes(node, selector).map(wrapElement),
  };
}

/**
 * Parses an HTML string into a lightweight, zero-dependency DOM tree.
 */
export function parseHtml(html: string): HtmlElementNode {
  const root: HtmlElementNode = { kind: "element", tag: "#root", attrs: {}, children: [], parent: null };
  const stack: HtmlElementNode[] = [root];
  const len = html.length;
  let i = 0;

  const pushText = (raw: string) => {
    if (!raw) return;
    const parent = stack[stack.length - 1];
    parent.children.push({ kind: "text", text: decodeHtmlEntities(raw), parent });
  };

  while (i < len) {
    const lt = html.indexOf("<", i);
    if (lt === -1) {
      pushText(html.slice(i));
      break;
    }
    if (lt > i) {
      pushText(html.slice(i, lt));
      i = lt;
    }

    // HTML comment: <!-- ... -->
    if (html.startsWith("<!--", i)) {
      const end = html.indexOf("-->", i + 4);
      i = end === -1 ? len : end + 3;
      continue;
    }

    // Doctype or declaration: <!...> or <?...>
    if (html[i + 1] === "!" || html[i + 1] === "?") {
      const end = html.indexOf(">", i + 2);
      i = end === -1 ? len : end + 1;
      continue;
    }

    // Closing tag: </tag>
    if (html[i + 1] === "/") {
      const end = html.indexOf(">", i + 2);
      const rawTag = (end === -1 ? html.slice(i + 2) : html.slice(i + 2, end)).trim().toLowerCase();
      i = end === -1 ? len : end + 1;
      if (rawTag) {
        for (let s = stack.length - 1; s >= 1; s--) {
          if (stack[s].tag === rawTag) {
            stack.length = s;
            break;
          }
        }
      }
      continue;
    }

    // Opening tag: <tag ...>
    let pos = i + 1;
    const tagStart = pos;
    while (pos < len && /[a-zA-Z0-9:-]/.test(html[pos])) {
      pos++;
    }
    if (pos === tagStart) {
      // Stray `<` in text
      pushText("<");
      i++;
      continue;
    }

    const tag = html.slice(tagStart, pos).toLowerCase();
    const attrs: Record<string, string> = {};
    let selfClosing = false;

    while (pos < len) {
      while (pos < len && /\s/.test(html[pos])) pos++;
      if (pos >= len) break;

      if (html[pos] === ">") {
        pos++;
        break;
      }
      if (html[pos] === "/" && html[pos + 1] === ">") {
        selfClosing = true;
        pos += 2;
        break;
      }

      const nameStart = pos;
      while (pos < len && !/[\s=/>]/.test(html[pos])) pos++;
      const attrName = html.slice(nameStart, pos).toLowerCase();
      if (!attrName) {
        pos++;
        continue;
      }

      while (pos < len && /\s/.test(html[pos])) pos++;
      let attrVal = "";
      if (html[pos] === "=") {
        pos++;
        while (pos < len && /\s/.test(html[pos])) pos++;
        if (pos < len && (html[pos] === '"' || html[pos] === "'")) {
          const quote = html[pos++];
          const valStart = pos;
          const closeQuote = html.indexOf(quote, pos);
          if (closeQuote === -1) {
            attrVal = html.slice(valStart);
            pos = len;
          } else {
            attrVal = html.slice(valStart, closeQuote);
            pos = closeQuote + 1;
          }
        } else {
          const valStart = pos;
          while (pos < len && !/[\s>]/.test(html[pos]) && !(html[pos] === "/" && html[pos + 1] === ">")) {
            pos++;
          }
          attrVal = html.slice(valStart, pos);
        }
        attrVal = decodeHtmlEntities(attrVal);
      }
      attrs[attrName] = attrVal;
    }

    const parent = stack[stack.length - 1];
    const element: HtmlElementNode = { kind: "element", tag, attrs, children: [], parent };
    parent.children.push(element);
    i = pos;

    if (!selfClosing && !VOID_ELEMENTS.has(tag)) {
      if (RAW_TEXT_ELEMENTS.has(tag)) {
        const closeRe = new RegExp(`</${tag}\\s*>`, "i");
        const match = closeRe.exec(html.slice(i));
        if (match) {
          const rawBody = html.slice(i, i + match.index);
          if (rawBody) {
            element.children.push({ kind: "text", text: rawBody, parent: element });
          }
          i += match.index + match[0].length;
        } else {
          const rawBody = html.slice(i);
          if (rawBody) {
            element.children.push({ kind: "text", text: rawBody, parent: element });
          }
          i = len;
        }
      } else {
        stack.push(element);
      }
    }
  }

  return root;
}

// ============================================================================
// CSS Selector Parser & Matcher
// ============================================================================

type AttrOperator = "=" | "*=" | "^=" | "$=" | "~=" | "|=" | "exists";

interface AttrMatcher {
  name: string;
  op: AttrOperator;
  value?: string;
  caseInsensitive: boolean;
}

type PseudoMatcher =
  | { kind: "nth-child"; a: number; b: number }
  | { kind: "first-child" }
  | { kind: "last-child" };

interface CompoundSelector {
  tag?: string;
  id?: string;
  classes: string[];
  attrs: AttrMatcher[];
  pseudos: PseudoMatcher[];
}

type Combinator = " " | ">" | "+" | "~";

interface ComplexSelectorPart {
  combinator: Combinator | null;
  compound: CompoundSelector;
}

function splitSelectorList(selector: string): string[] {
  const parts: string[] = [];
  let bracketDepth = 0;
  let parenDepth = 0;
  let quote: string | null = null;
  let start = 0;

  for (let i = 0; i < selector.length; i++) {
    const ch = selector[i];
    if (quote) {
      if (ch === "\\" && i + 1 < selector.length) {
        i++;
      } else if (ch === quote) {
        quote = null;
      }
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
    } else if (ch === "[") {
      bracketDepth++;
    } else if (ch === "]") {
      bracketDepth = Math.max(0, bracketDepth - 1);
    } else if (ch === "(") {
      parenDepth++;
    } else if (ch === ")") {
      parenDepth = Math.max(0, parenDepth - 1);
    } else if (ch === "," && bracketDepth === 0 && parenDepth === 0) {
      const piece = selector.slice(start, i).trim();
      if (piece) parts.push(piece);
      start = i + 1;
    }
  }
  const tail = selector.slice(start).trim();
  if (tail) parts.push(tail);
  return parts;
}

function parseNthExpr(expr: string): { a: number; b: number } {
  const cleaned = expr.replace(/\s+/g, "").toLowerCase();
  if (cleaned === "odd") return { a: 2, b: 1 };
  if (cleaned === "even") return { a: 2, b: 0 };
  if (/^[+-]?\d+$/.test(cleaned)) {
    return { a: 0, b: Number.parseInt(cleaned, 10) };
  }
  const match = /^([+-]?\d*)n([+-]\d+)?$/.exec(cleaned);
  if (!match) {
    throw new Error(`Unsupported :nth-child() expression: "${expr}"`);
  }
  const aRaw = match[1];
  const a = aRaw === "" || aRaw === "+" ? 1 : aRaw === "-" ? -1 : Number.parseInt(aRaw, 10);
  const b = match[2] ? Number.parseInt(match[2], 10) : 0;
  return { a, b };
}

function parseComplexSelector(input: string): ComplexSelectorPart[] {
  const parts: ComplexSelectorPart[] = [];
  let i = 0;
  const len = input.length;
  let pendingCombinator: Combinator | null = null;

  const skipWs = () => {
    while (i < len && /\s/.test(input[i])) i++;
  };

  skipWs();
  while (i < len) {
    const compound: CompoundSelector = { classes: [], attrs: [], pseudos: [] };
    const startPos = i;

    // Optional tag or universal selector
    if (input[i] === "*") {
      compound.tag = "*";
      i++;
    } else if (/[a-zA-Z]/.test(input[i])) {
      const s = i;
      while (i < len && /[a-zA-Z0-9_-]/.test(input[i])) i++;
      compound.tag = input.slice(s, i).toLowerCase();
    }

    // Zero or more #id, .class, [attr...], :pseudo
    while (i < len) {
      const ch = input[i];
      if (ch === "#") {
        i++;
        const s = i;
        while (i < len && /[a-zA-Z0-9_-]/.test(input[i])) i++;
        compound.id = input.slice(s, i);
      } else if (ch === ".") {
        i++;
        const s = i;
        while (i < len && /[a-zA-Z0-9_-]/.test(input[i])) i++;
        compound.classes.push(input.slice(s, i));
      } else if (ch === "[") {
        i++;
        skipWs();
        const nameStart = i;
        while (i < len && !/[\s=~|^$*\]]/.test(input[i])) i++;
        const name = input.slice(nameStart, i).toLowerCase();
        skipWs();

        let op: AttrOperator = "exists";
        let value: string | undefined;
        let caseInsensitive = false;

        if (i < len && input[i] !== "]") {
          const two = input.slice(i, i + 2);
          if (two === "*=" || two === "^=" || two === "$=" || two === "~=" || two === "|=") {
            op = two;
            i += 2;
          } else if (input[i] === "=") {
            op = "=";
            i++;
          } else {
            throw new Error(`Invalid attribute selector near "${input.slice(i)}"`);
          }
          skipWs();
          if (input[i] === '"' || input[i] === "'") {
            const q = input[i++];
            let val = "";
            while (i < len && input[i] !== q) {
              if (input[i] === "\\" && i + 1 < len) {
                i++;
              }
              val += input[i++];
            }
            if (input[i] === q) i++;
            value = val;
          } else {
            const valStart = i;
            while (i < len && !/[\s\]]/.test(input[i])) i++;
            value = input.slice(valStart, i);
          }
          skipWs();
          if (input[i] === "i" || input[i] === "I") {
            caseInsensitive = true;
            i++;
            skipWs();
          }
        }
        if (input[i] === "]") i++;
        compound.attrs.push({ name, op, value, caseInsensitive });
      } else if (ch === ":") {
        i++;
        const pStart = i;
        while (i < len && /[a-zA-Z-]/.test(input[i])) i++;
        const pseudoName = input.slice(pStart, i).toLowerCase();
        if (pseudoName === "first-child") {
          compound.pseudos.push({ kind: "first-child" });
        } else if (pseudoName === "last-child") {
          compound.pseudos.push({ kind: "last-child" });
        } else if (pseudoName === "nth-child" && input[i] === "(") {
          i++;
          const exprStart = i;
          while (i < len && input[i] !== ")") i++;
          const expr = input.slice(exprStart, i);
          if (input[i] === ")") i++;
          const { a, b } = parseNthExpr(expr);
          compound.pseudos.push({ kind: "nth-child", a, b });
        } else {
          throw new Error(`Unsupported pseudo-class ":${pseudoName}" in selector "${input}"`);
        }
      } else {
        break;
      }
    }

    if (i === startPos) {
      throw new Error(`Invalid CSS selector syntax near "${input.slice(i)}"`);
    }

    parts.push({ combinator: pendingCombinator, compound });

    // Read combinator
    const wsStart = i;
    skipWs();
    if (i >= len) break;
    const next = input[i];
    if (next === ">" || next === "+" || next === "~") {
      pendingCombinator = next;
      i++;
      skipWs();
    } else if (i > wsStart) {
      pendingCombinator = " ";
    } else {
      throw new Error(`Unexpected token "${next}" in selector "${input}"`);
    }
  }

  return parts;
}

function getElementSiblings(node: HtmlElementNode): HtmlElementNode[] {
  if (!node.parent) return [node];
  return node.parent.children.filter((c): c is HtmlElementNode => c.kind === "element");
}

function matchesCompound(node: HtmlElementNode, compound: CompoundSelector): boolean {
  if (node.tag === "#root") return false;
  if (compound.tag && compound.tag !== "*" && node.tag !== compound.tag) {
    return false;
  }
  if (compound.id !== undefined && node.attrs.id !== compound.id) {
    return false;
  }
  if (compound.classes.length > 0) {
    const classList = (node.attrs.class ?? "").trim().split(/\s+/).filter(Boolean);
    for (const cls of compound.classes) {
      if (!classList.includes(cls)) return false;
    }
  }
  for (const attr of compound.attrs) {
    if (!Object.prototype.hasOwnProperty.call(node.attrs, attr.name)) {
      return false;
    }
    if (attr.op === "exists") continue;
    const rawActual = node.attrs[attr.name];
    const actual = attr.caseInsensitive ? rawActual.toLowerCase() : rawActual;
    const expected = attr.caseInsensitive ? (attr.value ?? "").toLowerCase() : (attr.value ?? "");
    switch (attr.op) {
      case "=":
        if (actual !== expected) return false;
        break;
      case "*=":
        if (!expected || !actual.includes(expected)) return false;
        break;
      case "^=":
        if (!expected || !actual.startsWith(expected)) return false;
        break;
      case "$=":
        if (!expected || !actual.endsWith(expected)) return false;
        break;
      case "~=":
        if (!expected || !actual.trim().split(/\s+/).includes(expected)) return false;
        break;
      case "|=":
        if (actual !== expected && !actual.startsWith(`${expected}-`)) return false;
        break;
    }
  }
  for (const pseudo of compound.pseudos) {
    const siblings = getElementSiblings(node);
    const index1 = siblings.indexOf(node) + 1;
    if (index1 <= 0) return false;
    if (pseudo.kind === "first-child" && index1 !== 1) return false;
    if (pseudo.kind === "last-child" && index1 !== siblings.length) return false;
    if (pseudo.kind === "nth-child") {
      const { a, b } = pseudo;
      if (a === 0) {
        if (index1 !== b) return false;
      } else {
        const diff = index1 - b;
        if (diff % a !== 0 || diff / a < 0) return false;
      }
    }
  }
  return true;
}

function matchesComplexAt(
  node: HtmlElementNode,
  parts: readonly ComplexSelectorPart[],
  partIndex: number,
  scopeRoot: HtmlElementNode
): boolean {
  const part = parts[partIndex];
  if (!matchesCompound(node, part.compound)) {
    return false;
  }
  if (partIndex === 0) {
    return true;
  }
  const comb = part.combinator;
  if (comb === ">") {
    const parent = node.parent;
    if (!parent || parent === scopeRoot || parent.tag === "#root") return false;
    return matchesComplexAt(parent, parts, partIndex - 1, scopeRoot);
  }
  if (comb === " ") {
    let cur = node.parent;
    while (cur && cur !== scopeRoot && cur.tag !== "#root") {
      if (matchesComplexAt(cur, parts, partIndex - 1, scopeRoot)) return true;
      cur = cur.parent;
    }
    return false;
  }
  if (comb === "+" || comb === "~") {
    const siblings = getElementSiblings(node);
    const idx = siblings.indexOf(node);
    if (idx <= 0) return false;
    if (comb === "+") {
      return matchesComplexAt(siblings[idx - 1], parts, partIndex - 1, scopeRoot);
    }
    for (let s = idx - 1; s >= 0; s--) {
      if (matchesComplexAt(siblings[s], parts, partIndex - 1, scopeRoot)) return true;
    }
    return false;
  }
  return false;
}

function parseSelectorList(selector: string): ComplexSelectorPart[][] {
  const trimmed = selector.trim();
  if (!trimmed) {
    throw new Error("CSS selector must be a non-empty string");
  }
  return splitSelectorList(trimmed).map(parseComplexSelector);
}

/**
 * Returns all descendant element nodes of `root` matching `selector` in document order.
 */
export function querySelectorAllNodes(root: HtmlElementNode, selector: string): HtmlElementNode[] {
  const complexes = parseSelectorList(selector);
  const matches: HtmlElementNode[] = [];

  const visit = (node: HtmlElementNode) => {
    for (const child of node.children) {
      if (child.kind !== "element") continue;
      for (const complex of complexes) {
        if (matchesComplexAt(child, complex, complex.length - 1, root)) {
          matches.push(child);
          break;
        }
      }
      visit(child);
    }
  };

  visit(root);
  return matches;
}

/**
 * Returns the first descendant element node of `root` matching `selector`, or `null`.
 */
export function querySelectorNode(root: HtmlElementNode, selector: string): HtmlElementNode | null {
  const complexes = parseSelectorList(selector);

  const visit = (node: HtmlElementNode): HtmlElementNode | null => {
    for (const child of node.children) {
      if (child.kind !== "element") continue;
      for (const complex of complexes) {
        if (matchesComplexAt(child, complex, complex.length - 1, root)) {
          return child;
        }
      }
      const nested = visit(child);
      if (nested) return nested;
    }
    return null;
  };

  return visit(root);
}

/**
 * Queries the first element matching a CSS selector in an HTML string.
 */
export function querySelector(html: string, selector: string): TestElement | null {
  const node = querySelectorNode(parseHtml(html), selector);
  return node ? wrapElement(node) : null;
}

/**
 * Queries all elements matching a CSS selector in an HTML string.
 */
export function querySelectorAll(html: string, selector: string): TestElement[] {
  return querySelectorAllNodes(parseHtml(html), selector).map(wrapElement);
}
