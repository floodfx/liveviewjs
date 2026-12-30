import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { findRegistryItem, resolveRegistryItems, UI_REGISTRY } from "./registry";

export interface CliIo {
  stdout: (msg: string) => void;
  stderr: (msg: string) => void;
}

export interface AddComponentsResult {
  created: string[];
  overwritten: string[];
  skipped: string[];
  targetDir: string;
  dryRun: boolean;
  nextSteps: string[];
}

const DEFAULT_IO: CliIo = {
  stdout: (msg) => process.stdout.write(`${msg}\n`),
  stderr: (msg) => process.stderr.write(`${msg}\n`),
};

function getCurrentDir(): string {
  if (typeof __dirname !== "undefined") {
    return __dirname;
  }
  return dirname(fileURLToPath(import.meta.url));
}

function getPackageRoot(): string {
  const currentDir = getCurrentDir();
  // Bundled binary lives in <pkg>/dist/cli.mjs; source lives in <pkg>/src/cli/index.ts
  const distCandidate = resolve(currentDir, "templates/ui");
  if (existsSync(distCandidate)) {
    return currentDir;
  }
  const pkgFromDist = resolve(currentDir, "..");
  if (existsSync(resolve(pkgFromDist, "templates/ui"))) {
    return pkgFromDist;
  }
  return resolve(currentDir, "../..");
}

export function resolveUiTemplatesDir(): string {
  const currentDir = getCurrentDir();
  const candidates = [
    resolve(currentDir, "templates/ui"),
    resolve(currentDir, "../templates/ui"),
    resolve(currentDir, "../../templates/ui"),
  ];
  for (const dir of candidates) {
    if (existsSync(dir)) return dir;
  }
  throw new Error(`LiveViewJS UI templates directory not found. Checked: ${candidates.join(", ")}`);
}

function readPackageVersion(): string {
  const currentDir = getCurrentDir();
  for (const candidate of [
    resolve(currentDir, "../package.json"),
    resolve(currentDir, "../../package.json"),
  ]) {
    if (existsSync(candidate)) {
      try {
        const parsed = JSON.parse(readFileSync(candidate, "utf8")) as { version?: string };
        if (parsed.version) return parsed.version;
      } catch {
        // ignore parse errors
      }
    }
  }
  return "0.0.0";
}

function detectDefaultTargetDir(cwd: string): string {
  if (existsSync(join(cwd, "app"))) {
    return "app/components/ui";
  }
  if (existsSync(join(cwd, "src"))) {
    return "src/components/ui";
  }
  return "app/components/ui";
}

export function addUiComponents(options: {
  names: string[];
  all?: boolean;
  core?: boolean;
  ai?: boolean;
  cwd?: string;
  dir?: string;
  overwrite?: boolean;
  dryRun?: boolean;
  templatesDir?: string;
}): AddComponentsResult {
  const cwd = options.cwd ?? process.cwd();
  const dryRun = Boolean(options.dryRun);
  const templatesDir = options.templatesDir ?? resolveUiTemplatesDir();
  const requested = options.all
    ? UI_REGISTRY.map((item) => item.name)
    : [
        ...(options.core
          ? UI_REGISTRY.filter((item) => item.category === "core").map((item) => item.name)
          : []),
        ...(options.ai
          ? UI_REGISTRY.filter((item) => item.category === "ai").map((item) => item.name)
          : []),
        ...options.names,
      ];
  const { items, unknown } = resolveRegistryItems(requested);

  if (unknown.length > 0) {
    const validNames = UI_REGISTRY.map((item) => item.name).join(", ");
    throw new Error(`Unknown component(s): ${unknown.join(", ")}\nAvailable components: ${validNames}`);
  }

  if (items.length === 0) {
    throw new Error("Specify one or more component names, or pass --all.");
  }

  const targetDir = resolve(cwd, options.dir ?? detectDefaultTargetDir(cwd));
  if (!dryRun) {
    mkdirSync(targetDir, { recursive: true });
  }

  const created: string[] = [];
  const overwritten: string[] = [];
  const skipped: string[] = [];
  const plannedFiles = new Set<string>();

  for (const item of items) {
    const srcPath = join(templatesDir, item.file);
    const destPath = join(targetDir, item.file);
    if (!existsSync(srcPath)) {
      throw new Error(`Missing template file for "${item.name}": ${srcPath}`);
    }
    plannedFiles.add(item.file);
    const alreadyExists = existsSync(destPath);
    if (alreadyExists && !options.overwrite) {
      skipped.push(item.file);
      continue;
    }
    if (!dryRun) {
      copyFileSync(srcPath, destPath);
    }
    if (alreadyExists) {
      overwritten.push(item.file);
    } else {
      created.push(item.file);
    }
  }

  // Keep barrel index.ts synced for both incremental `add` and `add --all`
  const barrelItems = UI_REGISTRY.filter(
    (item) =>
      item.exportBarrel &&
      (plannedFiles.has(item.file) || existsSync(join(targetDir, item.file)))
  );
  if (barrelItems.length > 0) {
    const barrelPath = join(targetDir, "index.ts");
    const barrelLines = barrelItems.map(
      (item) => `export * from "./${item.file.replace(/\.(tsx|ts)$/, "")}";`
    );
    const barrelContent = `${barrelLines.join("\n")}\n`;
    const barrelExists = existsSync(barrelPath);
    const currentContent = barrelExists ? readFileSync(barrelPath, "utf8") : undefined;

    if (!barrelExists) {
      if (!dryRun) {
        writeFileSync(barrelPath, barrelContent, "utf8");
      }
      created.push("index.ts");
    } else if (currentContent !== barrelContent) {
      if (!dryRun) {
        writeFileSync(barrelPath, barrelContent, "utf8");
      }
      overwritten.push("index.ts");
    } else {
      skipped.push("index.ts");
    }
  }

  const relDir = relative(cwd, targetDir) || ".";
  const normalizedRelDir = relDir.replace(/\\/g, "/");
  const cssImportPath =
    normalizedRelDir === "."
      ? "./theme.css"
      : normalizedRelDir.startsWith(".")
        ? `${normalizedRelDir}/theme.css`
        : `./${normalizedRelDir}/theme.css`;
  const nextSteps: string[] = [];
  if (plannedFiles.has("theme.css") || existsSync(join(targetDir, "theme.css"))) {
    nextSteps.push(
      `Import "${cssImportPath}" in your Tailwind v4 stylesheet (after @import "tailwindcss";). It uses Tailwind v4 directives and must not be linked as raw CSS.`
    );
  }
  if (barrelItems.length > 0) {
    nextSteps.push(
      `Import components from "${relDir}" (e.g. import { Button } from "${relDir}").`
    );
  }

  return { created, overwritten, skipped, targetDir, dryRun, nextSteps };
}

function printHelp(io: CliIo): void {
  io.stdout(
    [
      "Usage: liveviewjs <command> [options]",
      "",
      "Commands:",
      "  list [--json]                   List all available UI components",
      "  info <component> [--json]       Show exports, dependencies, and TSX usage snippet",
      "  add <components...> [options]   Copy LiveViewJS TSX UI components into your project",
      "",
      "Options for `add`:",
      "  --core                          Copy all 19 core UI components (+ cn.ts, theme.css, index.ts)",
      "  --ai                            Copy all 16 AI & agent UI components (+ deps, theme.css, index.ts)",
      "  --all                           Copy all components, cn.ts, theme.css, and index.ts",
      "  --dir <path>                    Destination directory (default: app/components/ui or src/components/ui)",
      "  --overwrite                     Overwrite existing files",
      "  --dry-run                       Preview files that would be created/updated without writing",
      "  --json                          Output structured JSON",
      "",
      "Examples:",
      "  npx liveviewjs list --json",
      "  npx liveviewjs info dialog",
      "  npx liveviewjs add --core",
      "  npx liveviewjs add --ai",
      "  npx liveviewjs add button modal tabs",
      "  npx liveviewjs add --all --dir src/components/ui",
    ].join("\n")
  );
}

function emitError(io: CliIo, json: boolean, message: string): number {
  if (json) {
    io.stderr(JSON.stringify({ error: message }, null, 2));
  } else {
    io.stderr(`Error: ${message}`);
  }
  return 1;
}

export function runCli(argv: string[], options?: { cwd?: string; io?: CliIo }): number {
  const io = options?.io ?? DEFAULT_IO;
  const cwd = options?.cwd ?? process.cwd();
  const [command, ...rest] = argv;

  if (!command || command === "-h" || command === "--help" || command === "help") {
    printHelp(io);
    return 0;
  }

  if (command === "-v" || command === "--version") {
    io.stdout(readPackageVersion());
    return 0;
  }

  if (command === "list") {
    const json = rest.includes("--json");
    for (const arg of rest) {
      if (arg === "--json") {
        continue;
      } else if (arg === "-h" || arg === "--help") {
        printHelp(io);
        return 0;
      } else {
        return emitError(io, json, `Unknown option "${arg}".`);
      }
    }

    if (json) {
      io.stdout(JSON.stringify({ components: UI_REGISTRY }, null, 2));
      return 0;
    }

    io.stdout("Available LiveViewJS UI components:\n");
    const maxLen = Math.max(...UI_REGISTRY.map((item) => item.name.length));
    const sections = [
      { category: "core", heading: "Core UI Components (npx liveviewjs add --core):" },
      { category: "ai", heading: "AI & Agent Components (npx liveviewjs add --ai):" },
      { category: "utility", heading: "Utilities:" },
    ] as const;
    for (const section of sections) {
      io.stdout(section.heading);
      for (const item of UI_REGISTRY.filter((entry) => entry.category === section.category)) {
        const pad = " ".repeat(maxLen - item.name.length + 2);
        io.stdout(`  ${item.name}${pad}${item.description}`);
      }
      io.stdout("");
    }
    io.stdout(
      "Inspect with: npx liveviewjs info <name>  |  Install with: npx liveviewjs add <name...>, --core, --ai, or --all"
    );
    return 0;
  }

  if (command === "info") {
    const json = rest.includes("--json");
    const names: string[] = [];
    for (const arg of rest) {
      if (arg === "--json") {
        continue;
      } else if (arg === "-h" || arg === "--help") {
        printHelp(io);
        return 0;
      } else if (arg.startsWith("-")) {
        return emitError(io, json, `Unknown option "${arg}".`);
      } else {
        names.push(arg);
      }
    }

    if (names.length !== 1) {
      return emitError(io, json, 'Usage: liveviewjs info <component> [--json]');
    }

    const item = findRegistryItem(names[0]);
    if (!item) {
      const validNames = UI_REGISTRY.map((entry) => entry.name).join(", ");
      return emitError(
        io,
        json,
        `Unknown component "${names[0]}". Available components: ${validNames}`
      );
    }

    const installCommand = `npx liveviewjs add ${item.name}`;
    if (json) {
      io.stdout(JSON.stringify({ ...item, installCommand }, null, 2));
      return 0;
    }

    const lines = [
      `${item.name} (${item.file})`,
      item.description,
      "",
      ...(item.aliases?.length ? [`Aliases:      ${item.aliases.join(", ")}`] : []),
      `Install:      ${installCommand}`,
      `Dependencies: ${item.dependencies.length > 0 ? item.dependencies.join(", ") : "none"}`,
      `Exports:      ${item.exports.length > 0 ? item.exports.join(", ") : "none (CSS tokens)"}`,
      "",
      "Usage:",
      item.usage,
    ];
    io.stdout(lines.join("\n"));
    return 0;
  }

  if (command === "add") {
    let all = false;
    let core = false;
    let ai = false;
    let overwrite = false;
    let dryRun = false;
    const json = rest.includes("--json");
    let dir: string | undefined;
    const names: string[] = [];

    for (let i = 0; i < rest.length; i++) {
      const arg = rest[i];
      if (arg === "--all" || arg === "-a") {
        all = true;
      } else if (arg === "--core") {
        core = true;
      } else if (arg === "--ai") {
        ai = true;
      } else if (arg === "--overwrite" || arg === "-f") {
        overwrite = true;
      } else if (arg === "--dry-run") {
        dryRun = true;
      } else if (arg === "--json") {
        continue;
      } else if (arg === "--dir" || arg === "-d") {
        dir = rest[++i];
        if (!dir) {
          return emitError(io, json, "--dir requires a path argument.");
        }
      } else if (arg === "-h" || arg === "--help") {
        printHelp(io);
        return 0;
      } else if (arg.startsWith("-")) {
        return emitError(io, json, `Unknown option "${arg}".`);
      } else {
        names.push(arg);
      }
    }

    try {
      const result = addUiComponents({ names, all, core, ai, cwd, dir, overwrite, dryRun });
      const relDir = relative(cwd, result.targetDir) || ".";
      if (json) {
        io.stdout(
          JSON.stringify(
            {
              targetDir: relDir,
              dryRun: result.dryRun,
              created: result.created,
              overwritten: result.overwritten,
              skipped: result.skipped,
              nextSteps: result.nextSteps,
            },
            null,
            2
          )
        );
        return 0;
      }

      const prefix = result.dryRun ? "[dry-run] " : "";
      if (result.created.length > 0) {
        io.stdout(`${prefix}Created in ${relDir}/: ${result.created.join(", ")}`);
      }
      if (result.overwritten.length > 0) {
        io.stdout(`${prefix}Overwritten in ${relDir}/: ${result.overwritten.join(", ")}`);
      }
      if (result.skipped.length > 0) {
        io.stdout(
          `${prefix}Skipped existing in ${relDir}/ (pass --overwrite to replace): ${result.skipped.join(", ")}`
        );
      }
      if (result.created.length > 0 && result.nextSteps.length > 0) {
        io.stdout("\nNext steps:");
        for (const step of result.nextSteps) {
          io.stdout(`  - ${step}`);
        }
      }
      return 0;
    } catch (err) {
      return emitError(io, json, err instanceof Error ? err.message : String(err));
    }
  }

  return emitError(io, false, `Unknown command "${command}". Run "liveviewjs --help" for usage.`);
}

// Run when invoked directly as a CLI binary
const normalizedArgv1 =
  typeof process !== "undefined" && Array.isArray(process.argv) && process.argv[1] !== undefined
    ? process.argv[1].replace(/\\/g, "/")
    : undefined;

const isDirectExecution =
  normalizedArgv1 !== undefined &&
  (normalizedArgv1.endsWith("cli.mjs") ||
    normalizedArgv1.endsWith("cli/index.ts") ||
    normalizedArgv1.endsWith("/liveviewjs"));

if (isDirectExecution) {
  const exitCode = runCli(process.argv.slice(2));
  process.exit(exitCode);
}

export { getPackageRoot };
