import { readFile } from "node:fs/promises";
import { parse } from "@babel/parser";
import { normalizeAttrName, VOID_ELEMENTS } from "../jsx/helpers";
import type {
  AnyLiveContext,
  AnyLiveEvent,
  AnyLiveInfo,
  LiveContext,
  LiveEvent,
  LiveInfo,
  LiveView,
} from "../server/live/liveView";

export interface CompileTsxOptions {
  importSource?: string;
}

export interface CompileTsxResult {
  code: string;
  transformed: boolean;
}

type AstNode = {
  type: string;
  start?: number | null;
  end?: number | null;
  [key: string]: unknown;
};

/**
 * Standard JSX whitespace normalization for JSXText nodes:
 * 1. Split on line breaks (`\r\n`, `\n`, `\r`).
 * 2. Replace tabs with spaces; trim leading spaces on lines after the first,
 *    and trailing spaces on lines before the last.
 * 3. Drop empty lines and join remaining lines with a single space `" "`.
 */
export function cleanJsxText(rawText: string): string {
  const lines = rawText.split(/\r\n|\n|\r/);
  const cleaned: string[] = [];
  for (let i = 0; i < lines.length; i++) {
    let line = lines[i].replace(/\t/g, " ");
    if (i > 0) {
      line = line.replace(/^ +/, "");
    }
    if (i < lines.length - 1) {
      line = line.replace(/ +$/, "");
    }
    if (line !== "") {
      cleaned.push(line);
    }
  }
  return cleaned.join(" ");
}

function escapeTemplateChunk(text: string): string {
  return text.replace(/\\/g, "\\\\").replace(/`/g, "\\`").replace(/\$\{/g, "\\${");
}

function escapeStaticAttrValue(value: string): string {
  return value.replace(/"/g, "&quot;");
}

function getJsxTagNameText(nameNode: AstNode, source: string): string {
  if (nameNode.type === "JSXIdentifier") {
    return String(nameNode.name);
  }
  if (nameNode.type === "JSXMemberExpression") {
    return `${getJsxTagNameText(nameNode.object as AstNode, source)}.${getJsxTagNameText(nameNode.property as AstNode, source)}`;
  }
  if (nameNode.type === "JSXNamespacedName") {
    return `${getJsxTagNameText(nameNode.namespace as AstNode, source)}:${getJsxTagNameText(nameNode.name as AstNode, source)}`;
  }
  return source.slice(nameNode.start!, nameNode.end!);
}

function isComponentTagName(nameNode: AstNode): boolean {
  if (nameNode.type === "JSXIdentifier") {
    const text = String(nameNode.name);
    const first = text[0];
    return first !== undefined && first === first.toUpperCase() && first !== first.toLowerCase();
  }
  if (nameNode.type === "JSXMemberExpression") {
    return true;
  }
  return false;
}

function collectExistingBindings(programBody: AstNode[]): Set<string> {
  const names = new Set<string>();
  for (const stmt of programBody) {
    if (stmt.type === "ImportDeclaration" && Array.isArray(stmt.specifiers)) {
      for (const spec of stmt.specifiers as AstNode[]) {
        if (spec.type === "ImportSpecifier" && spec.local && typeof spec.local === "object") {
          names.add(String((spec.local as AstNode).name));
        }
      }
    }
  }
  return names;
}

const SKIP_KEYS = new Set(["type", "start", "end", "loc", "extra", "tokens", "comments", "leadingComments", "trailingComments", "innerComments"]);

function walkForJsx(node: unknown, onJsx: (jsxNode: AstNode) => void): void {
  if (!node || typeof node !== "object") return;
  if (Array.isArray(node)) {
    for (const item of node) {
      walkForJsx(item, onJsx);
    }
    return;
  }
  const astNode = node as AstNode;
  if (astNode.type === "JSXElement" || astNode.type === "JSXFragment") {
    onJsx(astNode);
    return;
  }
  for (const [key, val] of Object.entries(astNode)) {
    if (SKIP_KEYS.has(key)) continue;
    if (val && typeof val === "object") {
      walkForJsx(val, onJsx);
    }
  }
}

/**
 * Compiles TypeScript JSX (`.tsx` / `.jsx`) into flat `html\`...\`` tagged
 * template literals with compile-time static hoisting matching Phoenix `~H`
 * template statics. Uses `@babel/parser` so it runs synchronously in-process
 * alongside Go-native TypeScript 7 (`tsc`).
 */
export function compileTsxToLiveView(
  source: string,
  filename: string = "template.tsx",
  options: CompileTsxOptions = {}
): CompileTsxResult {
  const isJsx = /\.(jsx|mjs|cjs|js)$/i.test(filename);
  let ast: { program: { body: AstNode[] } };
  try {
    ast = parse(source, {
      sourceType: "module",
      plugins: isJsx ? ["jsx", "decorators"] : ["typescript", "jsx", "decorators"],
    }) as unknown as { program: { body: AstNode[] } };
  } catch (err: any) {
    const line = err?.loc?.line ?? 1;
    const col = (err?.loc?.column ?? 0) + 1;
    const detail = typeof err?.message === "string" ? err.message : String(err);
    const formatted = new SyntaxError(
      `[liveviewjs/vite] Syntax error in ${filename}:${line}:${col}: ${detail}`
    ) as SyntaxError & { filename?: string; line?: number; column?: number; cause?: unknown };
    formatted.filename = filename;
    formatted.line = line;
    formatted.column = col;
    formatted.cause = err;
    throw formatted;
  }

  const usedHelpers = new Set<string>();
  const replacements: Array<{ start: number; end: number; text: string }> = [];

  function transformExpressionText(expr: AstNode): string {
    const start = expr.start!;
    const end = expr.end!;
    const nested: Array<{ start: number; end: number; text: string }> = [];

    walkForJsx(expr, (jsxNode) => {
      nested.push({
        start: jsxNode.start!,
        end: jsxNode.end!,
        text: compileJsxRoot(jsxNode),
      });
    });

    if (nested.length === 0) {
      return source.slice(start, end);
    }
    nested.sort((a, b) => a.start - b.start);
    let out = "";
    let cursor = start;
    for (const rep of nested) {
      out += source.slice(cursor, rep.start) + rep.text;
      cursor = rep.end;
    }
    out += source.slice(cursor, end);
    return out;
  }

  function compileComponentProps(attributes: AstNode[], children: AstNode[] | undefined): string {
    const entries: string[] = [];

    for (const attr of attributes) {
      if (attr.type === "JSXSpreadAttribute") {
        entries.push(`...(${transformExpressionText(attr.argument as AstNode)})`);
      } else if (attr.type === "JSXAttribute") {
        const rawName = getJsxTagNameText(attr.name as AstNode, source);
        const keyLiteral = /^[A-Za-z_$][A-Za-z0-9_$]*$/.test(rawName) ? rawName : JSON.stringify(rawName);
        const value = attr.value as AstNode | null;
        if (value === null) {
          entries.push(`${keyLiteral}: true`);
        } else if (value.type === "StringLiteral") {
          entries.push(`${keyLiteral}: ${JSON.stringify(String(value.value))}`);
        } else if (value.type === "JSXExpressionContainer") {
          const expr = value.expression as AstNode;
          if (expr.type !== "JSXEmptyExpression") {
            entries.push(`${keyLiteral}: ${transformExpressionText(expr)}`);
          }
        } else if (value.type === "JSXElement" || value.type === "JSXFragment") {
          entries.push(`${keyLiteral}: ${compileJsxRoot(value)}`);
        }
      }
    }

    if (children && children.length > 0) {
      const meaningfulChildren = children.filter((child) => {
        if (child.type === "JSXText") {
          return cleanJsxText(source.slice(child.start!, child.end!)).length > 0;
        }
        if (child.type === "JSXExpressionContainer") {
          return (child.expression as AstNode).type !== "JSXEmptyExpression";
        }
        return true;
      });
      if (meaningfulChildren.length === 1 && meaningfulChildren[0].type === "JSXExpressionContainer") {
        const expr = meaningfulChildren[0].expression as AstNode;
        entries.push(`children: ${transformExpressionText(expr)}`);
      } else if (meaningfulChildren.length > 0) {
        usedHelpers.add("html");
        let childBody = "";
        for (const child of children) {
          childBody += compileNodeIntoTemplate(child);
        }
        entries.push(`children: html\`${childBody}\``);
      }
    }

    return `{ ${entries.join(", ")} }`;
  }

  function compileComponentCall(
    nameNode: AstNode,
    attributes: AstNode[],
    children: AstNode[] | undefined
  ): string {
    usedHelpers.add("__jsxComponent");
    const nameText = getJsxTagNameText(nameNode, source);
    const propsText = compileComponentProps(attributes, children);
    return `__jsxComponent(${nameText}, ${propsText})`;
  }

  function compileAttributesIntoTemplate(attributes: AstNode[]): string {
    let out = "";
    for (const attr of attributes) {
      if (attr.type === "JSXSpreadAttribute") {
        usedHelpers.add("__jsxSpread");
        out += `\${__jsxSpread(${transformExpressionText(attr.argument as AstNode)})}`;
        continue;
      }
      if (attr.type !== "JSXAttribute") continue;
      const rawName = getJsxTagNameText(attr.name as AstNode, source);
      if (rawName === "key") {
        continue;
      }
      const attrName = normalizeAttrName(rawName);
      const value = attr.value as AstNode | null;
      if (value === null) {
        out += ` ${attrName}`;
      } else if (value.type === "StringLiteral") {
        out += ` ${attrName}="${escapeTemplateChunk(escapeStaticAttrValue(String(value.value)))}"`;
      } else if (value.type === "JSXExpressionContainer") {
        const expr = value.expression as AstNode;
        if (expr.type !== "JSXEmptyExpression") {
          usedHelpers.add("__jsxAttr");
          const exprText = transformExpressionText(expr);
          out += `\${__jsxAttr(${JSON.stringify(attrName)}, ${exprText})}`;
        }
      } else if (value.type === "JSXElement" || value.type === "JSXFragment") {
        usedHelpers.add("__jsxAttr");
        out += `\${__jsxAttr(${JSON.stringify(attrName)}, ${compileJsxRoot(value)})}`;
      }
    }
    return out;
  }

  function compileNodeIntoTemplate(node: AstNode): string {
    if (node.type === "JSXText") {
      const raw = source.slice(node.start!, node.end!);
      return escapeTemplateChunk(cleanJsxText(raw));
    }

    if (node.type === "JSXExpressionContainer") {
      const expr = node.expression as AstNode;
      if (expr.type === "JSXEmptyExpression") return "";
      usedHelpers.add("__jsxChild");
      return `\${__jsxChild(${transformExpressionText(expr)})}`;
    }

    if (node.type === "JSXFragment") {
      let out = "";
      for (const child of (node.children as AstNode[]) ?? []) {
        out += compileNodeIntoTemplate(child);
      }
      return out;
    }

    if (node.type === "JSXElement") {
      const opening = node.openingElement as AstNode;
      const nameNode = opening.name as AstNode;
      const attributes = (opening.attributes as AstNode[]) ?? [];
      const children = (node.children as AstNode[]) ?? [];
      const selfClosing = Boolean(opening.selfClosing);

      if (isComponentTagName(nameNode)) {
        return `\${${compileComponentCall(nameNode, attributes, selfClosing ? undefined : children)}}`;
      }

      const tag = getJsxTagNameText(nameNode, source);
      const attrs = compileAttributesIntoTemplate(attributes);
      if (VOID_ELEMENTS.has(tag)) {
        return `<${tag}${attrs}>`;
      }
      if (selfClosing) {
        return `<${tag}${attrs}></${tag}>`;
      }
      let inner = "";
      for (const child of children) {
        inner += compileNodeIntoTemplate(child);
      }
      return `<${tag}${attrs}>${inner}</${tag}>`;
    }

    return "";
  }

  function extractKeyExpression(attributes: AstNode[]): string | undefined {
    for (const attr of attributes) {
      if (attr.type !== "JSXAttribute") continue;
      if (getJsxTagNameText(attr.name as AstNode, source) !== "key") continue;
      const value = attr.value as AstNode | null;
      if (value === null) return undefined;
      if (value.type === "StringLiteral") {
        return JSON.stringify(String(value.value));
      }
      if (value.type === "JSXExpressionContainer") {
        const expr = value.expression as AstNode;
        if (expr.type !== "JSXEmptyExpression") {
          return transformExpressionText(expr);
        }
      }
    }
    return undefined;
  }

  function compileJsxRoot(node: AstNode): string {
    let keyExpr: string | undefined;
    if (node.type === "JSXElement") {
      const opening = node.openingElement as AstNode;
      const nameNode = opening.name as AstNode;
      const attributes = (opening.attributes as AstNode[]) ?? [];
      if (isComponentTagName(nameNode)) {
        const children = opening.selfClosing ? undefined : ((node.children as AstNode[]) ?? []);
        return compileComponentCall(nameNode, attributes, children);
      }
      keyExpr = extractKeyExpression(attributes);
    }

    usedHelpers.add("html");
    const body = compileNodeIntoTemplate(node);
    return keyExpr !== undefined ? `html\`${body}\`.withKey(${keyExpr})` : `html\`${body}\``;
  }

  walkForJsx(ast.program, (jsxNode) => {
    replacements.push({
      start: jsxNode.start!,
      end: jsxNode.end!,
      text: compileJsxRoot(jsxNode),
    });
  });

  if (replacements.length === 0) {
    return { code: source, transformed: false };
  }

  replacements.sort((a, b) => a.start - b.start);
  let output = "";
  let cursor = 0;
  for (const rep of replacements) {
    output += source.slice(cursor, rep.start) + rep.text;
    cursor = rep.end;
  }
  output += source.slice(cursor);

  const existingBindings = collectExistingBindings(ast.program.body);
  const missingImports = [...usedHelpers].filter((helper) => !existingBindings.has(helper)).sort();
  if (missingImports.length > 0) {
    const importSource = options.importSource ?? "liveviewjs";
    const importLine = `import { ${missingImports.join(", ")} } from ${JSON.stringify(importSource)};\n`;
    if (output.startsWith("#!")) {
      const nl = output.indexOf("\n");
      output = nl === -1 ? `${output}\n${importLine}` : `${output.slice(0, nl + 1)}${importLine}${output.slice(nl + 1)}`;
    } else {
      output = importLine + output;
    }
  }

  return { code: output, transformed: true };
}

export interface ViteHotUpdateContext {
  file: string;
  server?: {
    ws?: {
      send(payload: { type: string; event?: string; data?: unknown; path?: string }): void;
    };
  };
}

export interface LiveViewPluginOptions {
  importSource?: string;
  include?: RegExp;
  /** Send a browser `full-reload` after notifying LiveView HMR listeners (default: `true`). */
  hmrReload?: boolean;
  /** Optional server-side callback invoked when a matching LiveView TSX/JSX file changes in Vite dev mode. */
  onLiveViewHotUpdate?: (file: string) => void | Promise<void>;
}

const DEFAULT_TSX_FILTER = /\.[jt]sx$/;

export function liveViewVitePlugin(options: LiveViewPluginOptions = {}) {
  const filter = options.include ?? DEFAULT_TSX_FILTER;
  return {
    name: "liveviewjs-tsx",
    enforce: "pre" as const,
    transform(code: string, id: string) {
      const cleanId = id.split("?", 1)[0];
      if (!filter.test(cleanId)) return null;
      const result = compileTsxToLiveView(code, cleanId, { importSource: options.importSource });
      if (!result.transformed) return null;
      return {
        code: result.code,
        map: null,
      };
    },
    async handleHotUpdate(ctx: ViteHotUpdateContext) {
      const cleanFile = ctx.file.split("?", 1)[0];
      if (!filter.test(cleanFile)) return undefined;
      await options.onLiveViewHotUpdate?.(cleanFile);
      ctx.server?.ws?.send({
        type: "custom",
        event: "liveviewjs:update",
        data: { file: cleanFile },
      });
      if (options.hmrReload !== false) {
        ctx.server?.ws?.send({
          type: "full-reload",
          path: "*",
        });
      }
      return [];
    },
  };
}

export const liveViewPlugin = liveViewVitePlugin;
export default liveViewVitePlugin;

/**
 * Wraps an async LiveView module loader (such as `() => viteServer.ssrLoadModule(file).then(m => m.default)`)
 * in a `LiveView` proxy so edits take effect on the next mount, event, or render without restarting the server.
 */
export function createHotReloadLiveViewProxy<
  TContext extends LiveContext = AnyLiveContext,
  TEvents extends LiveEvent = AnyLiveEvent,
  TInfos extends LiveInfo = AnyLiveInfo,
  TParams extends Record<string, string | number | undefined> = Record<string, string | number | undefined>
>(
  loader: () =>
    | LiveView<TContext, TEvents, TInfos, TParams>
    | Promise<LiveView<TContext, TEvents, TInfos, TParams>>
): LiveView<TContext, TEvents, TInfos, TParams> {
  return {
    async mount(socket, session, params) {
      const view = await loader();
      return view.mount(socket, session, params);
    },
    async handleParams(url, socket, params) {
      const view = await loader();
      return view.handleParams(url, socket, params);
    },
    async handleEvent(event, socket) {
      const view = await loader();
      return view.handleEvent(event, socket);
    },
    async handleInfo(info, socket) {
      const view = await loader();
      return view.handleInfo(info, socket);
    },
    async handleAsync(name, outcome, socket) {
      const view = await loader();
      if (view.handleAsync) {
        return view.handleAsync(name, outcome, socket);
      }
    },
    async render(context, meta) {
      const view = await loader();
      return view.render(context, meta);
    },
    async shutdown(id, context) {
      const view = await loader();
      return view.shutdown(id, context);
    },
  };
}

export interface EsbuildPluginBuild {
  onLoad(
    options: { filter: RegExp; namespace?: string },
    callback: (args: { path: string }) => Promise<{ contents: string; loader: "ts" | "js" } | null | undefined>
  ): void;
}

export function liveViewEsbuildPlugin(options: LiveViewPluginOptions = {}) {
  const filter = options.include ?? DEFAULT_TSX_FILTER;
  return {
    name: "liveviewjs-tsx",
    setup(build: EsbuildPluginBuild) {
      build.onLoad({ filter }, async (args) => {
        const source = await readFile(args.path, "utf8");
        const result = compileTsxToLiveView(source, args.path, { importSource: options.importSource });
        const loader = /\.tsx$/i.test(args.path) ? "ts" : "js";
        return {
          contents: result.code,
          loader,
        };
      });
    },
  };
}
