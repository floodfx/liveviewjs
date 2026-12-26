import { readFile } from "node:fs/promises";
import ts from "typescript";
import { normalizeAttrName, VOID_ELEMENTS } from "../jsx/helpers";

export interface CompileTsxOptions {
  importSource?: string;
}

export interface CompileTsxResult {
  code: string;
  transformed: boolean;
}

function escapeTemplateChunk(text: string): string {
  return text.replace(/\\/g, "\\\\").replace(/`/g, "\\`").replace(/\$\{/g, "\\${");
}

function escapeStaticAttrValue(value: string): string {
  return value.replace(/"/g, "&quot;");
}

function isComponentTagName(tagName: ts.JsxTagNameExpression): boolean {
  if (ts.isIdentifier(tagName)) {
    const first = tagName.text[0];
    return first !== undefined && first === first.toUpperCase() && first !== first.toLowerCase();
  }
  // PropertyAccessExpression like UI.Card or JsxNamespacedName
  return true;
}

function getLineIndentAt(sourceFile: ts.SourceFile, pos: number): number {
  const { line } = sourceFile.getLineAndCharacterOfPosition(pos);
  const lineStart = sourceFile.getPositionOfLineAndCharacter(line, 0);
  const lineText = sourceFile.text.slice(lineStart, pos);
  const match = lineText.match(/^[ \t]*/);
  return match ? match[0].length : 0;
}

function stripIndentMargin(rawText: string, margin: number): string {
  if (margin <= 0 || !rawText.includes("\n")) {
    return rawText;
  }
  const re = new RegExp(`\\n[ \\t]{0,${margin}}`, "g");
  return rawText.replace(re, "\n");
}

function collectExistingBindings(sourceFile: ts.SourceFile): Set<string> {
  const names = new Set<string>();
  for (const stmt of sourceFile.statements) {
    if (ts.isImportDeclaration(stmt) && stmt.importClause?.namedBindings && ts.isNamedImports(stmt.importClause.namedBindings)) {
      for (const spec of stmt.importClause.namedBindings.elements) {
        names.add(spec.name.text);
      }
    }
  }
  return names;
}

/**
 * Compiles TypeScript JSX (`.tsx` / `.jsx`) into flat `html\`...\`` tagged
 * template literals with compile-time static hoisting matching Phoenix `~H`
 * template statics.
 */
export function compileTsxToLiveView(
  source: string,
  filename: string = "template.tsx",
  options: CompileTsxOptions = {}
): CompileTsxResult {
  const isJsx = /\.(jsx|mjs|cjs|js)$/i.test(filename);
  const scriptKind = isJsx ? ts.ScriptKind.JSX : ts.ScriptKind.TSX;
  const sourceFile = ts.createSourceFile(filename, source, ts.ScriptTarget.Latest, true, scriptKind);

  const usedHelpers = new Set<string>();
  const replacements: Array<{ start: number; end: number; text: string }> = [];

  function transformExpressionText(expr: ts.Node): string {
    const start = expr.getStart(sourceFile);
    const end = expr.getEnd();
    const nested: Array<{ start: number; end: number; text: string }> = [];

    function visitNested(node: ts.Node): void {
      if (ts.isJsxElement(node) || ts.isJsxSelfClosingElement(node) || ts.isJsxFragment(node)) {
        nested.push({
          start: node.getStart(sourceFile),
          end: node.getEnd(),
          text: compileJsxRoot(node),
        });
        return;
      }
      ts.forEachChild(node, visitNested);
    }

    visitNested(expr);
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

  function compileComponentProps(
    attributes: ts.JsxAttributes,
    children: readonly ts.JsxChild[] | undefined,
    margin: number
  ): string {
    const entries: string[] = [];

    for (const attr of attributes.properties) {
      if (ts.isJsxSpreadAttribute(attr)) {
        entries.push(`...(${transformExpressionText(attr.expression)})`);
      } else if (ts.isJsxAttribute(attr)) {
        const rawName = attr.name.getText(sourceFile);
        const keyLiteral = /^[A-Za-z_$][A-Za-z0-9_$]*$/.test(rawName) ? rawName : JSON.stringify(rawName);
        if (!attr.initializer) {
          entries.push(`${keyLiteral}: true`);
        } else if (ts.isStringLiteral(attr.initializer)) {
          entries.push(`${keyLiteral}: ${JSON.stringify(attr.initializer.text)}`);
        } else if (ts.isJsxExpression(attr.initializer) && attr.initializer.expression) {
          entries.push(`${keyLiteral}: ${transformExpressionText(attr.initializer.expression)}`);
        }
      }
    }

    if (children && children.length > 0) {
      const hasMeaningfulChildren = children.some((child) => {
        if (ts.isJsxText(child)) {
          return child.getText(sourceFile).trim().length > 0;
        }
        if (ts.isJsxExpression(child)) {
          return child.expression !== undefined;
        }
        return true;
      });
      if (hasMeaningfulChildren) {
        usedHelpers.add("html");
        let childBody = "";
        for (const child of children) {
          childBody += compileNodeIntoTemplate(child, margin);
        }
        entries.push(`children: html\`${childBody}\``);
      }
    }

    return `{ ${entries.join(", ")} }`;
  }

  function compileComponentCall(
    tagName: ts.JsxTagNameExpression,
    attributes: ts.JsxAttributes,
    children: readonly ts.JsxChild[] | undefined,
    margin: number
  ): string {
    usedHelpers.add("__jsxComponent");
    const nameText = tagName.getText(sourceFile);
    const propsText = compileComponentProps(attributes, children, margin);
    return `__jsxComponent(${nameText}, ${propsText})`;
  }

  function compileAttributesIntoTemplate(attributes: ts.JsxAttributes): string {
    let out = "";
    for (const attr of attributes.properties) {
      if (ts.isJsxSpreadAttribute(attr)) {
        usedHelpers.add("__jsxSpread");
        out += `\${__jsxSpread(${transformExpressionText(attr.expression)})}`;
        continue;
      }
      const rawName = attr.name.getText(sourceFile);
      if (rawName === "key") {
        continue;
      }
      const attrName = normalizeAttrName(rawName);
      if (!attr.initializer) {
        out += ` ${attrName}`;
      } else if (ts.isStringLiteral(attr.initializer)) {
        out += ` ${attrName}="${escapeTemplateChunk(escapeStaticAttrValue(attr.initializer.text))}"`;
      } else if (ts.isJsxExpression(attr.initializer) && attr.initializer.expression) {
        usedHelpers.add("__jsxAttr");
        const exprText = transformExpressionText(attr.initializer.expression);
        out += `\${__jsxAttr(${JSON.stringify(attrName)}, ${exprText})}`;
      }
    }
    return out;
  }

  function compileNodeIntoTemplate(node: ts.JsxChild, margin: number): string {
    if (ts.isJsxText(node)) {
      const raw = source.slice(node.pos, node.end);
      return escapeTemplateChunk(stripIndentMargin(raw, margin));
    }

    if (ts.isJsxExpression(node)) {
      if (!node.expression) return "";
      usedHelpers.add("__jsxChild");
      return `\${__jsxChild(${transformExpressionText(node.expression)})}`;
    }

    if (ts.isJsxFragment(node)) {
      let out = "";
      for (const child of node.children) {
        out += compileNodeIntoTemplate(child, margin);
      }
      return out;
    }

    if (ts.isJsxSelfClosingElement(node)) {
      if (isComponentTagName(node.tagName)) {
        return `\${${compileComponentCall(node.tagName, node.attributes, undefined, margin)}}`;
      }
      const tag = node.tagName.getText(sourceFile);
      const attrs = compileAttributesIntoTemplate(node.attributes);
      if (VOID_ELEMENTS.has(tag)) {
        return `<${tag}${attrs}>`;
      }
      return `<${tag}${attrs}></${tag}>`;
    }

    if (ts.isJsxElement(node)) {
      const opening = node.openingElement;
      if (isComponentTagName(opening.tagName)) {
        return `\${${compileComponentCall(opening.tagName, opening.attributes, node.children, margin)}}`;
      }
      const tag = opening.tagName.getText(sourceFile);
      const attrs = compileAttributesIntoTemplate(opening.attributes);
      if (VOID_ELEMENTS.has(tag)) {
        return `<${tag}${attrs}>`;
      }
      let inner = "";
      for (const child of node.children) {
        inner += compileNodeIntoTemplate(child, margin);
      }
      return `<${tag}${attrs}>${inner}</${tag}>`;
    }

    return "";
  }

  function compileJsxRoot(
    node: ts.JsxElement | ts.JsxSelfClosingElement | ts.JsxFragment
  ): string {
    const margin = getLineIndentAt(sourceFile, node.getStart(sourceFile));

    if (ts.isJsxSelfClosingElement(node) && isComponentTagName(node.tagName)) {
      return compileComponentCall(node.tagName, node.attributes, undefined, margin);
    }
    if (ts.isJsxElement(node) && isComponentTagName(node.openingElement.tagName)) {
      return compileComponentCall(node.openingElement.tagName, node.openingElement.attributes, node.children, margin);
    }

    usedHelpers.add("html");
    const body = compileNodeIntoTemplate(node, margin);
    return `html\`${body}\``;
  }

  function visitTopLevel(node: ts.Node): void {
    if (ts.isJsxElement(node) || ts.isJsxSelfClosingElement(node) || ts.isJsxFragment(node)) {
      replacements.push({
        start: node.getStart(sourceFile),
        end: node.getEnd(),
        text: compileJsxRoot(node),
      });
      return;
    }
    ts.forEachChild(node, visitTopLevel);
  }

  visitTopLevel(sourceFile);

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

  const existingBindings = collectExistingBindings(sourceFile);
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

export interface LiveViewPluginOptions {
  importSource?: string;
  include?: RegExp;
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
