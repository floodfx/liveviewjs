import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";

const scriptsDir = dirname(fileURLToPath(import.meta.url));
const siteRoot = resolve(scriptsDir, "..");
const repoRoot = resolve(siteRoot, "../..");
const outDir = resolve(siteRoot, "docs/14-components");
const cliPath = resolve(repoRoot, "packages/liveviewjs/dist/cli.mjs");
const templatesDir = resolve(repoRoot, "packages/liveviewjs/templates/ui");
const siteUrl = "https://www.liveviewjs.com";

assert.ok(
  existsSync(cliPath),
  `Missing built CLI at ${cliPath}. Run "npm --prefix packages/liveviewjs run dist" first.`
);

const registryPayload = JSON.parse(
  execFileSync(process.execPath, [cliPath, "list", "--json"], { encoding: "utf8" })
);
const components = registryPayload.components;
assert.ok(Array.isArray(components) && components.length > 0, "Registry must contain components");

const coreComponents = components.filter((c) => c.category === "core");
const aiComponents = components.filter((c) => c.category === "ai");
const utilityComponents = components.filter((c) => c.category === "utility");

// Specimen anchor overrides where the catalog card ID differs from `specimen-<name>`
const SPECIMEN_ANCHOR_OVERRIDES = {
  "dropdown-menu": "specimen-dropdown",
  label: "specimen-input",
};

const TITLE_OVERRIDES = {
  "dropdown-menu": "Dropdown Menu",
  "radio-group": "Radio Group",
  "code-block": "Code Block",
  "prompt-input": "Prompt Input",
  cn: "cn",
  theme: "Theme CSS",
};

function toTitle(name) {
  if (TITLE_OVERRIDES[name]) return TITLE_OVERRIDES[name];
  return name
    .split("-")
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

function escapeMdxText(text) {
  return String(text ?? "")
    .replace(/\r?\n/g, " ")
    .replace(/\{/g, "&#123;")
    .replace(/\}/g, "&#125;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .trim();
}

function escapeTableCode(text) {
  return String(text ?? "")
    .replace(/\r?\n/g, " ")
    .replace(/\s+/g, " ")
    .replace(/\|/g, "\\|")
    .replace(/`/g, "\\`")
    .trim();
}

function getLeadingDoc(node, sourceFile) {
  const ranges = ts.getLeadingCommentRanges(sourceFile.text, node.pos);
  if (!ranges || ranges.length === 0) return "";
  for (let i = ranges.length - 1; i >= 0; i--) {
    const raw = sourceFile.text.slice(ranges[i].pos, ranges[i].end);
    if (!raw.startsWith("/**")) continue;
    const cleaned = raw
      .replace(/^\/\*\*/, "")
      .replace(/\*\/$/, "")
      .split(/\r?\n/)
      .map((line) => line.replace(/^\s*\*\s?/, ""))
      .join("\n")
      .split(/@example\b/)[0]
      .trim();
    return cleaned.replace(/\s+/g, " ");
  }
  return "";
}

function extractTemplateApi(fileName) {
  const filePath = resolve(templatesDir, fileName);
  if (!existsSync(filePath) || !fileName.endsWith(".ts") && !fileName.endsWith(".tsx")) {
    return { interfaces: [], types: [], functions: [] };
  }
  const sourceText = readFileSync(filePath, "utf8");
  const sourceFile = ts.createSourceFile(
    fileName,
    sourceText,
    ts.ScriptTarget.Latest,
    true,
    fileName.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS
  );

  const interfaces = [];
  const types = [];
  const functions = [];

  for (const stmt of sourceFile.statements) {
    const isExported = Boolean(
      stmt.modifiers?.some((mod) => mod.kind === ts.SyntaxKind.ExportKeyword)
    );
    if (!isExported) continue;

    if (ts.isInterfaceDeclaration(stmt)) {
      const heritage =
        stmt.heritageClauses
          ?.flatMap((clause) => clause.types.map((t) => t.getText(sourceFile)))
          .join(", ") ?? "";
      const members = [];
      for (const member of stmt.members) {
        if (ts.isPropertySignature(member) && member.name) {
          const propName = member.name.getText(sourceFile);
          const propType = member.type ? member.type.getText(sourceFile) : "unknown";
          const optional = Boolean(member.questionToken);
          const doc = getLeadingDoc(member, sourceFile);
          members.push({ name: propName, type: propType, optional, doc });
        }
      }
      interfaces.push({
        name: stmt.name.text,
        extends: heritage,
        doc: getLeadingDoc(stmt, sourceFile),
        members,
      });
    } else if (ts.isTypeAliasDeclaration(stmt)) {
      types.push({
        name: stmt.name.text,
        definition: stmt.type.getText(sourceFile),
        doc: getLeadingDoc(stmt, sourceFile),
      });
    } else if (ts.isFunctionDeclaration(stmt) && stmt.name) {
      const doc = getLeadingDoc(stmt, sourceFile);
      functions.push({ name: stmt.name.text, doc });
    }
  }

  return { interfaces, types, functions };
}

function parseThemeTokens() {
  const themeCss = readFileSync(resolve(templatesDir, "theme.css"), "utf8");
  const parseBlock = (selectorRegex) => {
    const match = selectorRegex.exec(themeCss);
    if (!match) return new Map();
    const map = new Map();
    for (const line of match[1].split(/\r?\n/)) {
      const varMatch = /^\s*(--[\w-]+)\s*:\s*([^;]+);/.exec(line);
      if (varMatch) map.set(varMatch[1], varMatch[2].trim());
    }
    return map;
  };
  const light = parseBlock(/:root\s*\{([^}]*)\}/);
  const dark = parseBlock(/\.dark,\s*\[data-theme="dark"\]\s*\{([^}]*)\}/);
  const allKeys = [...new Set([...light.keys(), ...dark.keys()])];
  return allKeys.map((name) => ({
    name,
    light: light.get(name) ?? "—",
    dark: dark.get(name) ?? light.get(name) ?? "—",
  }));
}

function renderComponentPage(item, position) {
  const title = toTitle(item.name);
  const isAi = item.category === "ai";
  const catalogPath = isAi ? "/examples/ai-components/" : "/examples/ui-components/";
  const catalogLabel = isAi ? "AI Agent Components catalog" : "Core UI Components catalog";
  const anchor = SPECIMEN_ANCHOR_OVERRIDES[item.name] ?? `specimen-${item.name}`;
  const groupFlag = isAi ? "--ai" : "--core";
  const groupName = isAi ? "all 16 AI & Agent components" : "all 19 Core UI components";
  const api = extractTemplateApi(item.file);

  const lines = [
    "---",
    `sidebar_position: ${position}`,
    `sidebar_label: "${title}"`,
    `title: "${title}"`,
    `description: "${item.description.replace(/"/g, '\\"')}"`,
    "---",
    "",
    `{/* Generated by apps/liveviewjs.com/scripts/generate-component-docs.mjs from packages/liveviewjs/src/cli/registry.ts and templates/ui/${item.file}. Do not edit manually. */}`,
    "",
    `# ${title}`,
    "",
    escapeMdxText(item.description),
    "",
    "## Installation",
    "",
    "```bash",
    `# Install ${item.name} (auto-includes dependencies, cn.ts, theme.css, and index.ts)`,
    `npx liveviewjs add ${item.name}`,
    "",
    `# Inspect exports and snippet without writing files`,
    `npx liveviewjs info ${item.name}`,
    "",
    `# Or install ${groupName}`,
    `npx liveviewjs add ${groupFlag}`,
    "```",
    "",
    `Requires \`liveviewjs >= 1.3.0\` and Tailwind CSS v4. Import the copied \`theme.css\` inside your Tailwind v4 stylesheet — see [Theme Tokens & Utilities](../theming.md).`,
    "",
    `- **Live preview**: [${catalogLabel}](pathname://${catalogPath}#${anchor})`,
    `- **CLI options**: [CLI Reference](../cli.md)`,
    "",
    "## Summary",
    "",
    "| Field | Value |",
    "| --- | --- |",
    `| **CLI Name** | \`${item.name}\` |`,
    `| **Category** | ${isAi ? "AI & Agent" : "Core UI"} |`,
    `| **Copied File** | \`${item.file}\` |`,
    `| **Aliases** | ${item.aliases?.length ? item.aliases.map((a) => `\`${a}\``).join(", ") : "—"} |`,
    `| **Dependencies** | ${item.dependencies?.length ? item.dependencies.map((d) => `\`${d}\``).join(", ") : "none"} |`,
    `| **Exports** | ${item.exports?.length ? item.exports.map((e) => `\`${e}\``).join(", ") : "—"} |`,
    "",
    "## Usage",
    "",
    "```tsx",
    item.usage.trim(),
    "```",
  ];

  const mainFnDocs = api.functions.filter((f) => f.doc);
  if (mainFnDocs.length > 0) {
    lines.push("", "## Notes", "");
    for (const fn of mainFnDocs) {
      lines.push(`- **\`${fn.name}\`** — ${escapeMdxText(fn.doc)}`);
    }
  }

  if (api.types.length > 0 || api.interfaces.length > 0) {
    lines.push("", "## Props & Types", "");
    for (const t of api.types) {
      lines.push(`### \`${t.name}\``, "", "```ts", `export type ${t.name} = ${t.definition};`, "```", "");
    }
    for (const iface of api.interfaces) {
      lines.push(`### \`${iface.name}\``, "");
      if (iface.extends) {
        lines.push(`Extends \`${iface.extends}\`.`, "");
      }
      if (iface.doc) {
        lines.push(escapeMdxText(iface.doc), "");
      }
      if (iface.members.length === 0) {
        lines.push(`No additional props beyond \`${iface.extends || "base attributes"}\`.`, "");
      } else {
        lines.push("| Prop | Type | Required |", "| --- | --- | --- |");
        for (const m of iface.members) {
          lines.push(
            `| \`${m.name}\` | \`${escapeTableCode(m.type)}\` | ${m.optional ? "No" : "Yes"} |`
          );
        }
        lines.push("");
      }
    }
  }

  return `${lines.join("\n").trimEnd()}\n`;
}

function renderIndexPage() {
  const coreRows = coreComponents
    .map(
      (c) =>
        `| [${toTitle(c.name)}](core/${c.name}.md) | \`npx liveviewjs add ${c.name}\` | ${c.aliases?.length ? c.aliases.map((a) => `\`${a}\``).join(", ") : "—"} | ${escapeMdxText(c.description)} |`
    )
    .join("\n");

  const aiRows = aiComponents
    .map(
      (c) =>
        `| [${toTitle(c.name)}](ai/${c.name}.md) | \`npx liveviewjs add ${c.name}\` | ${c.aliases?.length ? c.aliases.map((a) => `\`${a}\``).join(", ") : "—"} | ${escapeMdxText(c.description)} |`
    )
    .join("\n");

  const utilRows = utilityComponents
    .map(
      (c) =>
        `| [\`${c.file}\`](theming.md) | \`npx liveviewjs add ${c.name}\` | ${escapeMdxText(c.description)} |`
    )
    .join("\n");

  return `---
sidebar_position: 1
sidebar_label: "Overview & Install"
title: "UI Components"
description: "Install and use 19 Core UI and 16 AI & Agent copy-into-project TSX components for LiveViewJS with Tailwind CSS v4 tokens."
slug: /components
---

{/* Generated by apps/liveviewjs.com/scripts/generate-component-docs.mjs. Do not edit manually. */}

# UI Components

LiveViewJS ships a copy-into-project kit of **${coreComponents.length} Core UI components** and **${aiComponents.length} AI & Agent components** built on native HTML elements, \`JS\` commands, and Tailwind CSS v4 semantic tokens (\`theme.css\`). You own every copied TSX file—there is no runtime UI library dependency and no client-side React layer.

## Installation

\`\`\`bash
# Install all ${coreComponents.length} Core UI components
npx liveviewjs add --core

# Install all ${aiComponents.length} AI & Agent components
npx liveviewjs add --ai

# Install individual components (auto-includes dependencies, cn.ts, theme.css, and index.ts)
npx liveviewjs add button input dialog

# Preview what would be written without touching disk
npx liveviewjs add button dialog --dry-run
\`\`\`

Then import the copied \`theme.css\` inside your Tailwind v4 stylesheet:

\`\`\`css
@import "tailwindcss";
@import "./components/ui/theme.css";
\`\`\`

### Prerequisites

- **\`liveviewjs >= 1.3.0\`** — ships the \`liveviewjs\` CLI binary (\`list\`, \`info\`, \`add\`). Earlier releases (including \`1.2.0\`) have no \`bin\` entry in \`package.json\`, so \`npx liveviewjs add ...\` fails with \`npm error could not determine executable to run\`.
- **Tailwind CSS v4** — \`theme.css\` uses \`@custom-variant\`, \`@theme inline\`, and \`@apply\` directives, so it must be processed by Tailwind v4 rather than linked as raw CSS. See [Theme Tokens & Utilities](theming.md) for exact \`create-liveviewjs\` setup steps.

### Quick Links

- **CLI Flags, Aliases & JSON Output**: [CLI Reference](cli.md)
- **Tailwind v4 Setup & CSS Tokens**: [Theme Tokens & Utilities](theming.md)
- **Live Previews**: [Core UI Catalog](pathname:///examples/ui-components/) · [AI Agent Catalog](pathname:///examples/ai-components/)
- **Machine-Readable Registry**: [\`/ui-registry.json\`](pathname:///ui-registry.json)

## Core UI Components (${coreComponents.length})

| Component | Install | Aliases | Description |
| --- | --- | --- | --- |
${coreRows}

## AI & Agent Components (${aiComponents.length})

| Component | Install | Aliases | Description |
| --- | --- | --- | --- |
${aiRows}

## Utilities (${utilityComponents.length})

| File | Install | Description |
| --- | --- | --- |
${utilRows}

## LiveViewJS Usage Rules

- **Do not install React/Radix UI packages** (\`@radix-ui/*\`, \`lucide-react\`, \`shadcn\`). Use \`npx liveviewjs add\` instead.
- **Overlays use \`JS\` commands**: open and close dialogs and sheets with \`showDialog(id)\` / \`hideDialog(id)\` and \`showSheet(id, side)\` / \`hideSheet(id, side)\` rather than client-side boolean state.
- **Server-driven form validation**: add \`novalidate\` on \`<form>\` elements containing \`TextField\`, \`TextareaField\`, or \`SelectField\` so \`phx-change\` and \`phx-submit\` render server-side errors consistently.
- **Dropdown auto-close**: pass \`dropdownId={id}\` to \`DropdownMenuItem\` so clicking an item hides the menu and dispatches its event in one step.
`;
}

function renderCliPage() {
  const aliasRows = [];
  for (const item of components) {
    for (const alias of item.aliases ?? []) {
      aliasRows.push(`| \`${alias}\` | \`${item.name}\` | \`${item.file}\` |`);
    }
  }

  return `---
sidebar_position: 2
sidebar_label: "CLI Reference"
title: "CLI Reference"
description: "Complete reference for npx liveviewjs list, info, and add commands, options, component aliases, and troubleshooting."
---

{/* Generated by apps/liveviewjs.com/scripts/generate-component-docs.mjs. Do not edit manually. */}

# CLI Reference (\`npx liveviewjs\`)

The \`liveviewjs\` CLI ships inside the \`liveviewjs\` package starting in **\`1.3.0\`** (\`bin.liveviewjs -> ./dist/cli.mjs\`).

## Commands

| Command | Description |
| --- | --- |
| \`npx liveviewjs list [--json]\` | List all available Core UI, AI & Agent, and utility entries (with exports and usage snippets in \`--json\` mode). |
| \`npx liveviewjs info <component> [--json]\` | Inspect one component's file, aliases, dependencies, exports, install command, and TSX usage snippet. |
| \`npx liveviewjs add <components...> [options]\` | Copy the requested components and their transitive dependencies into your project. |
| \`npx liveviewjs --help\` / \`-h\` | Print CLI usage and options. |
| \`npx liveviewjs --version\` / \`-v\` | Print the installed \`liveviewjs\` version. |

## Options for \`add\`

| Flag | Alias | Description |
| --- | --- | --- |
| \`--core\` | — | Copy all ${coreComponents.length} Core UI components (+ \`cn.ts\`, \`theme.css\`, \`index.ts\`). |
| \`--ai\` | — | Copy all ${aiComponents.length} AI & Agent components (+ shared deps, \`theme.css\`, \`index.ts\`). |
| \`--all\` | \`-a\` | Copy every component, \`cn.ts\`, \`theme.css\`, and synced \`index.ts\`. |
| \`--dir <path>\` | \`-d\` | Destination directory (auto-detects \`app/components/ui\` if \`app/\` exists, else \`src/components/ui\` if \`src/\` exists, else \`app/components/ui\`). |
| \`--overwrite\` | \`-f\` | Overwrite existing files instead of skipping them. |
| \`--dry-run\` | — | Preview files that would be created, overwritten, or skipped without writing to disk. |
| \`--json\` | — | Emit structured JSON output (and JSON \`{ "error": ... }\` on stderr for failures). |
| \`--help\` | \`-h\` | Show command help. |

## Component Aliases

Both \`info\` and \`add\` accept these aliases:

| Alias | Canonical Name | File |
| --- | --- | --- |
${aliasRows.join("\n")}

## Behavior Notes

- **Transitive dependencies**: adding a component automatically copies required siblings (for example, \`add tool\` copies \`theme.css\`, \`cn.ts\`, \`trace.tsx\`, \`code-block.tsx\`, and \`tool.tsx\`).
- **Automatic theme tokens**: requesting any \`.tsx\` component automatically includes \`theme.css\`. Requesting \`add theme\` alone copies only \`theme.css\` and does not generate \`index.ts\`.
- **Barrel \`index.ts\` sync**: every \`add\` keeps \`index.ts\` synced with all installed registry components in the destination directory across incremental calls.
- **Safe re-runs**: existing files are skipped by default so local customizations are preserved. Pass \`--overwrite\` (\`-f\`) to replace them.
- **Deduplication**: repeated names or alias+canonical pairs (e.g. \`add modal dialog\`) are copied once.

## Examples

\`\`\`bash
# Discover every component as JSON (ideal for coding agents)
npx liveviewjs list --json

# Check exports and usage before installing
npx liveviewjs info dialog --json

# Preview installing core overlays without writing files
npx liveviewjs add modal drawer dropdown --dry-run --json

# Install into a custom directory and replace local copies
npx liveviewjs add --core --dir src/components/ui --overwrite
\`\`\`

## Troubleshooting

- **\`npm error could not determine executable to run\`**: Your installed \`liveviewjs\` version is older than \`1.3.0\` (such as \`1.2.0\`), which did not declare a \`bin\` entry. Check with \`npm ls liveviewjs\` and upgrade to \`liveviewjs >= 1.3.0\`.
- **Unstyled components or CSS parse errors on \`@custom-variant\` / \`@theme inline\` / \`@apply\`**: \`theme.css\` requires Tailwind CSS v4 processing—do not link it directly as raw CSS. Follow [Theme Tokens & Utilities](theming.md).
`;
}

function renderThemingPage() {
  const tokens = parseThemeTokens();
  const tokenRows = tokens
    .map((t) => `| \`${t.name}\` | \`${t.light}\` | \`${t.dark}\` |`)
    .join("\n");

  return `---
sidebar_position: 3
sidebar_label: "Theme Tokens & Utilities"
title: "Theme Tokens & Utilities"
description: "Tailwind CSS v4 setup guide, light and dark OKLCH CSS custom property tokens, and the cn() helper for LiveViewJS UI components."
---

{/* Generated by apps/liveviewjs.com/scripts/generate-component-docs.mjs from packages/liveviewjs/templates/ui/theme.css. Do not edit manually. */}

# Theme Tokens & Utilities

Every TSX component copied by \`npx liveviewjs add\` automatically includes two utility files:

- **\`theme.css\`** — Tailwind CSS v4 light and dark OKLCH CSS custom properties.
- **\`cn.ts\`** — zero-dependency class-name joiner helper.

## Tailwind CSS v4 Setup

Fresh \`create-liveviewjs\` projects do not include Tailwind CSS by default. Wire it up in three steps:

1. Install Tailwind CSS v4 and create \`app/styles.css\`:

\`\`\`bash
npm install -D tailwindcss @tailwindcss/cli
\`\`\`

\`\`\`css
/* app/styles.css */
@import "tailwindcss";
@import "./components/ui/theme.css";
\`\`\`

2. Compile \`app/styles.css\` during your build:

\`\`\`bash
# Static WASM project (served directly from dist/assets/ by serve.mjs)
npx @tailwindcss/cli -i app/styles.css -o dist/assets/app.css --minify

# Node.js / Bun / Workerd project (emit to public/assets/)
npx @tailwindcss/cli -i app/styles.css -o public/assets/app.css --minify
\`\`\`

3. Link \`/assets/app.css\` in \`htmlPageTemplate\` inside \`app/handler.ts\`:

\`\`\`html
<link rel="stylesheet" phx-track-static href="/assets/app.css" />
\`\`\`

On Node.js, Bun, and Cloudflare Workers, also add an \`/assets/app.css\` route to \`handleStaticAssets\` in \`app/handler.ts\` (for example, inlining \`public/assets/app.css\` with esbuild \`define\` alongside \`__CLIENT_JS__\`, or serving it from disk). On WASM projects, \`serve.mjs\` already serves everything under \`dist/\`.

> **Zero-build prototyping:** For quick demos without a CSS build step, you can load \`@tailwindcss/browser\` and place the contents of \`theme.css\` inside a \`<style type="text/tailwindcss">\` block in \`htmlPageTemplate\`.

## Dark Mode

\`theme.css\` activates dark tokens whenever an ancestor element has either the \`.dark\` class or \`data-theme="dark"\`:

\`\`\`css
@custom-variant dark (&:is(.dark *, [data-theme="dark"] *));
\`\`\`

## CSS Custom Properties

| Token | Light (\`:root\`) | Dark (\`.dark\`, \`[data-theme="dark"]\`) |
| --- | --- | --- |
${tokenRows}

## Class-Name Helper (\`cn.ts\`)

\`\`\`ts
import { cn } from "./cn";

const classes = cn("rounded-md border", isActive && "border-primary");
\`\`\`

\`cn.ts\` has zero dependencies. If you want Tailwind class-conflict resolution, you can swap the body for \`clsx\` + \`tailwind-merge\` in your copied file at any time.
`;
}

// Recreate generated docs folder cleanly so removed components never linger
if (existsSync(outDir)) {
  rmSync(outDir, { recursive: true, force: true });
}
mkdirSync(resolve(outDir, "core"), { recursive: true });
mkdirSync(resolve(outDir, "ai"), { recursive: true });

writeFileSync(
  resolve(outDir, "_category_.json"),
  `${JSON.stringify(
    {
      label: "Components",
      position: 14,
      link: { type: "doc", id: "components/index" },
    },
    null,
    2
  )}\n`,
  "utf8"
);
writeFileSync(
  resolve(outDir, "core/_category_.json"),
  `${JSON.stringify(
    {
      label: `Core UI (${coreComponents.length})`,
      position: 4,
      collapsible: true,
      collapsed: true,
    },
    null,
    2
  )}\n`,
  "utf8"
);
writeFileSync(
  resolve(outDir, "ai/_category_.json"),
  `${JSON.stringify(
    {
      label: `AI & Agent (${aiComponents.length})`,
      position: 5,
      collapsible: true,
      collapsed: true,
    },
    null,
    2
  )}\n`,
  "utf8"
);

writeFileSync(resolve(outDir, "index.md"), renderIndexPage(), "utf8");
writeFileSync(resolve(outDir, "cli.md"), renderCliPage(), "utf8");
writeFileSync(resolve(outDir, "theming.md"), renderThemingPage(), "utf8");

coreComponents.forEach((item, idx) => {
  writeFileSync(resolve(outDir, `core/${item.name}.md`), renderComponentPage(item, idx + 1), "utf8");
});
aiComponents.forEach((item, idx) => {
  writeFileSync(resolve(outDir, `ai/${item.name}.md`), renderComponentPage(item, idx + 1), "utf8");
});

console.log(
  `Generated component docs -> ${outDir} (index, cli, theming, ${coreComponents.length} core, ${aiComponents.length} AI pages; ${siteUrl}/docs/components)`
);
