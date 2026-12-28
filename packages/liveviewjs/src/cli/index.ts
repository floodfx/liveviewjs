import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { resolveRegistryItems, UI_REGISTRY } from "./registry";

export interface CliIo {
  stdout: (msg: string) => void;
  stderr: (msg: string) => void;
}

export interface AddComponentsResult {
  created: string[];
  overwritten: string[];
  skipped: string[];
  targetDir: string;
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
  cwd?: string;
  dir?: string;
  overwrite?: boolean;
  templatesDir?: string;
}): AddComponentsResult {
  const cwd = options.cwd ?? process.cwd();
  const templatesDir = options.templatesDir ?? resolveUiTemplatesDir();
  const requested = options.all ? UI_REGISTRY.map((item) => item.name) : options.names;
  const { items, unknown } = resolveRegistryItems(requested);

  if (unknown.length > 0) {
    const validNames = UI_REGISTRY.map((item) => item.name).join(", ");
    throw new Error(`Unknown component(s): ${unknown.join(", ")}\nAvailable components: ${validNames}`);
  }

  if (items.length === 0) {
    throw new Error("Specify one or more component names, or pass --all.");
  }

  const targetDir = resolve(cwd, options.dir ?? detectDefaultTargetDir(cwd));
  mkdirSync(targetDir, { recursive: true });

  const created: string[] = [];
  const overwritten: string[] = [];
  const skipped: string[] = [];

  for (const item of items) {
    const srcPath = join(templatesDir, item.file);
    const destPath = join(targetDir, item.file);
    if (!existsSync(srcPath)) {
      throw new Error(`Missing template file for "${item.name}": ${srcPath}`);
    }
    const alreadyExists = existsSync(destPath);
    if (alreadyExists && !options.overwrite) {
      skipped.push(item.file);
      continue;
    }
    copyFileSync(srcPath, destPath);
    if (alreadyExists) {
      overwritten.push(item.file);
    } else {
      created.push(item.file);
    }
  }

  if (options.all) {
    const barrelPath = join(targetDir, "index.ts");
    const barrelLines = UI_REGISTRY.filter((item) => item.exportBarrel).map(
      (item) => `export * from "./${item.file.replace(/\.(tsx|ts)$/, "")}";`
    );
    const barrelContent = `${barrelLines.join("\n")}\n`;
    const barrelExists = existsSync(barrelPath);
    if (!barrelExists || options.overwrite) {
      writeFileSync(barrelPath, barrelContent, "utf8");
      if (barrelExists) overwritten.push("index.ts");
      else created.push("index.ts");
    } else {
      skipped.push("index.ts");
    }
  }

  return { created, overwritten, skipped, targetDir };
}

function printHelp(io: CliIo): void {
  io.stdout(
    [
      "Usage: liveviewjs <command> [options]",
      "",
      "Commands:",
      "  add <components...>   Copy LiveViewJS TSX UI components into your project",
      "  list                  List all available UI components",
      "",
      "Options for `add`:",
      "  --all                 Copy all components, cn.ts, theme.css, and index.ts",
      "  --dir <path>          Destination directory (default: app/components/ui or src/components/ui)",
      "  --overwrite           Overwrite existing files",
      "",
      "Examples:",
      "  npx liveviewjs list",
      "  npx liveviewjs add button modal tabs",
      "  npx liveviewjs add --all --dir src/components/ui",
    ].join("\n")
  );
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
    io.stdout("Available LiveViewJS UI components:\n");
    const maxLen = Math.max(...UI_REGISTRY.map((item) => item.name.length));
    for (const item of UI_REGISTRY) {
      const pad = " ".repeat(maxLen - item.name.length + 2);
      io.stdout(`  ${item.name}${pad}${item.description}`);
    }
    io.stdout("\nInstall with: npx liveviewjs add <name...>  or  npx liveviewjs add --all");
    return 0;
  }

  if (command === "add") {
    let all = false;
    let overwrite = false;
    let dir: string | undefined;
    const names: string[] = [];

    for (let i = 0; i < rest.length; i++) {
      const arg = rest[i];
      if (arg === "--all" || arg === "-a") {
        all = true;
      } else if (arg === "--overwrite" || arg === "-f") {
        overwrite = true;
      } else if (arg === "--dir" || arg === "-d") {
        dir = rest[++i];
        if (!dir) {
          io.stderr("Error: --dir requires a path argument.");
          return 1;
        }
      } else if (arg === "-h" || arg === "--help") {
        printHelp(io);
        return 0;
      } else if (arg.startsWith("-")) {
        io.stderr(`Error: Unknown option "${arg}".`);
        return 1;
      } else {
        names.push(arg);
      }
    }

    try {
      const result = addUiComponents({ names, all, cwd, dir, overwrite });
      const relDir = relative(cwd, result.targetDir) || ".";
      if (result.created.length > 0) {
        io.stdout(`Created in ${relDir}/: ${result.created.join(", ")}`);
      }
      if (result.overwritten.length > 0) {
        io.stdout(`Overwritten in ${relDir}/: ${result.overwritten.join(", ")}`);
      }
      if (result.skipped.length > 0) {
        io.stdout(`Skipped existing in ${relDir}/ (pass --overwrite to replace): ${result.skipped.join(", ")}`);
      }
      return 0;
    } catch (err) {
      io.stderr(`Error: ${err instanceof Error ? err.message : String(err)}`);
      return 1;
    }
  }

  io.stderr(`Error: Unknown command "${command}". Run "liveviewjs --help" for usage.`);
  return 1;
}

// Run when invoked directly as a CLI binary
const isDirectExecution =
  typeof process !== "undefined" &&
  Array.isArray(process.argv) &&
  process.argv[1] !== undefined &&
  (process.argv[1].endsWith("cli.mjs") ||
    process.argv[1].endsWith("cli/index.ts") ||
    process.argv[1].endsWith("/liveviewjs"));

if (isDirectExecution) {
  const exitCode = runCli(process.argv.slice(2));
  process.exit(exitCode);
}

export { getPackageRoot };
