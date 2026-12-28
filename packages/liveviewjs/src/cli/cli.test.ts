import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { addUiComponents, resolveUiTemplatesDir, runCli } from "./index";
import { resolveRegistryItems, UI_REGISTRY } from "./registry";

describe("liveviewjs CLI (`npx liveviewjs add`)", () => {
  let tempDir: string;

  beforeEach(() => {
    tempDir = mkdtempSync(join(tmpdir(), "liveviewjs-cli-test-"));
  });

  afterEach(() => {
    rmSync(tempDir, { recursive: true, force: true });
  });

  it("lists all registered UI components", () => {
    const out: string[] = [];
    const err: string[] = [];
    const code = runCli(["list"], {
      cwd: tempDir,
      io: { stdout: (m) => out.push(m), stderr: (m) => err.push(m) },
    });
    expect(code).toBe(0);
    expect(err).toEqual([]);
    const output = out.join("\n");
    expect(output).toContain("button");
    expect(output).toContain("dialog");
    expect(output).toContain("sheet");
    expect(output).toContain("tabs");
    expect(output).toContain("accordion");
    expect(output).toContain("dropdown-menu");
    expect(output).toContain("switch");
    expect(output).toContain("checkbox");
    expect(output).toContain("radio-group");
    expect(output).toContain("textarea");
    expect(output).toContain("select");
    expect(output).toContain("table");
    expect(output).toContain("label");
  });

  it("resolves form component dependencies and supports radio alias", () => {
    const out: string[] = [];
    const code = runCli(["add", "checkbox", "radio", "textarea", "select"], {
      cwd: tempDir,
      io: { stdout: (m) => out.push(m), stderr: () => {} },
    });
    expect(code).toBe(0);
    const uiDir = join(tempDir, "app/components/ui");
    expect(existsSync(join(uiDir, "cn.ts"))).toBe(true);
    expect(existsSync(join(uiDir, "label.tsx"))).toBe(true);
    expect(existsSync(join(uiDir, "input.tsx"))).toBe(true);
    expect(existsSync(join(uiDir, "checkbox.tsx"))).toBe(true);
    expect(existsSync(join(uiDir, "radio-group.tsx"))).toBe(true);
    expect(existsSync(join(uiDir, "textarea.tsx"))).toBe(true);
    expect(existsSync(join(uiDir, "select.tsx"))).toBe(true);
  });

  it("resolves dependencies automatically (cn.ts, label.tsx, button.tsx) and copies requested components", () => {
    const out: string[] = [];
    const code = runCli(["add", "dropdown-menu", "switch", "dialog"], {
      cwd: tempDir,
      io: { stdout: (m) => out.push(m), stderr: () => {} },
    });
    expect(code).toBe(0);
    const uiDir = join(tempDir, "app/components/ui");
    expect(existsSync(join(uiDir, "cn.ts"))).toBe(true);
    expect(existsSync(join(uiDir, "label.tsx"))).toBe(true);
    expect(existsSync(join(uiDir, "button.tsx"))).toBe(true);
    expect(existsSync(join(uiDir, "dropdown-menu.tsx"))).toBe(true);
    expect(existsSync(join(uiDir, "switch.tsx"))).toBe(true);
    expect(existsSync(join(uiDir, "dialog.tsx"))).toBe(true);
    expect(existsSync(join(uiDir, "sheet.tsx"))).toBe(false);
    expect(readFileSync(join(uiDir, "dialog.tsx"), "utf8")).toContain("export function showDialog");
  });

  it("supports Phoenix-style aliases (modal -> dialog, drawer -> sheet, dropdown -> dropdown-menu)", () => {
    const out: string[] = [];
    const code = runCli(["add", "modal", "drawer", "dropdown"], {
      cwd: tempDir,
      io: { stdout: (m) => out.push(m), stderr: () => {} },
    });
    expect(code).toBe(0);
    const uiDir = join(tempDir, "app/components/ui");
    expect(existsSync(join(uiDir, "dialog.tsx"))).toBe(true);
    expect(existsSync(join(uiDir, "sheet.tsx"))).toBe(true);
    expect(existsSync(join(uiDir, "dropdown-menu.tsx"))).toBe(true);
    expect(readFileSync(join(uiDir, "dialog.tsx"), "utf8")).toContain("export const Modal = Dialog");
    expect(readFileSync(join(uiDir, "sheet.tsx"), "utf8")).toContain("export const Drawer = Sheet");
  });

  it("defaults to src/components/ui when src/ exists and app/ does not", () => {
    mkdirSync(join(tempDir, "src"));
    const result = addUiComponents({ names: ["badge"], cwd: tempDir });
    expect(result.targetDir).toBe(join(tempDir, "src/components/ui"));
    expect(existsSync(join(tempDir, "src/components/ui/badge.tsx"))).toBe(true);
  });

  it("skips existing files unless --overwrite is passed", () => {
    const uiDir = join(tempDir, "components/ui");
    mkdirSync(uiDir, { recursive: true });
    writeFileSync(join(uiDir, "button.tsx"), "// custom button\n", "utf8");

    const skippedRes = addUiComponents({
      names: ["button"],
      cwd: tempDir,
      dir: "components/ui",
    });
    expect(skippedRes.skipped).toEqual(["button.tsx"]);
    expect(skippedRes.created).toEqual(["cn.ts"]);
    expect(readFileSync(join(uiDir, "button.tsx"), "utf8")).toBe("// custom button\n");

    const overwriteRes = addUiComponents({
      names: ["button"],
      cwd: tempDir,
      dir: "components/ui",
      overwrite: true,
    });
    expect(overwriteRes.overwritten).toEqual(["cn.ts", "button.tsx"]);
    expect(readFileSync(join(uiDir, "button.tsx"), "utf8")).toContain("export function Button");
  });

  it("copies all components, theme.css, and barrel index.ts with --all", () => {
    const out: string[] = [];
    const code = runCli(["add", "--all", "--dir", "ui"], {
      cwd: tempDir,
      io: { stdout: (m) => out.push(m), stderr: () => {} },
    });
    expect(code).toBe(0);
    const uiDir = join(tempDir, "ui");
    for (const item of UI_REGISTRY) {
      expect(existsSync(join(uiDir, item.file))).toBe(true);
    }
    expect(existsSync(join(uiDir, "index.ts"))).toBe(true);
    const barrel = readFileSync(join(uiDir, "index.ts"), "utf8");
    expect(barrel).toContain('export * from "./button";');
    expect(barrel).toContain('export * from "./dialog";');
    expect(barrel).toContain('export * from "./sheet";');
    expect(barrel).toContain('export * from "./dropdown-menu";');
    expect(barrel).not.toContain("theme");
  });

  it("reports unknown component names cleanly with exit code 1", () => {
    const err: string[] = [];
    const code = runCli(["add", "not-a-component"], {
      cwd: tempDir,
      io: { stdout: () => {}, stderr: (m) => err.push(m) },
    });
    expect(code).toBe(1);
    expect(err.join("\n")).toContain("Unknown component(s): not-a-component");
  });

  it("every registry template file exists on disk", () => {
    const templatesDir = resolveUiTemplatesDir();
    const { items, unknown } = resolveRegistryItems(UI_REGISTRY.map((i) => i.name));
    expect(unknown).toEqual([]);
    expect(items.length).toBe(UI_REGISTRY.length);
    for (const item of items) {
      expect(existsSync(join(templatesDir, item.file))).toBe(true);
    }
  });
});
