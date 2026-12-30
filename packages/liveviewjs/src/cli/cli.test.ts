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

  it("skips existing files unless --overwrite is passed and syncs theme.css + index.ts", () => {
    const uiDir = join(tempDir, "components/ui");
    mkdirSync(uiDir, { recursive: true });
    writeFileSync(join(uiDir, "button.tsx"), "// custom button\n", "utf8");

    const skippedRes = addUiComponents({
      names: ["button"],
      cwd: tempDir,
      dir: "components/ui",
    });
    expect(skippedRes.skipped).toEqual(["button.tsx"]);
    expect(skippedRes.created).toEqual(["theme.css", "cn.ts", "index.ts"]);
    expect(readFileSync(join(uiDir, "button.tsx"), "utf8")).toBe("// custom button\n");
    expect(readFileSync(join(uiDir, "index.ts"), "utf8")).toContain('export * from "./button";');

    const overwriteRes = addUiComponents({
      names: ["button"],
      cwd: tempDir,
      dir: "components/ui",
      overwrite: true,
    });
    expect(overwriteRes.overwritten).toEqual(["theme.css", "cn.ts", "button.tsx"]);
    expect(overwriteRes.skipped).toEqual(["index.ts"]);
    expect(readFileSync(join(uiDir, "button.tsx"), "utf8")).toContain("export function Button");
  });

  it("supports list --json with exports and usage snippets", () => {
    const out: string[] = [];
    const code = runCli(["list", "--json"], {
      cwd: tempDir,
      io: { stdout: (m) => out.push(m), stderr: () => {} },
    });
    expect(code).toBe(0);
    const parsed = JSON.parse(out.join("\n")) as {
      components: Array<{ name: string; exports: string[]; usage: string }>;
    };
    expect(parsed.components.length).toBe(UI_REGISTRY.length);
    const dialog = parsed.components.find((c) => c.name === "dialog");
    expect(dialog?.exports).toContain("showDialog");
    expect(dialog?.usage).toContain("showDialog(");
  });

  it("supports info <name> (text, alias --json, and unknown error)", () => {
    const textOut: string[] = [];
    expect(
      runCli(["info", "dialog"], {
        cwd: tempDir,
        io: { stdout: (m) => textOut.push(m), stderr: () => {} },
      })
    ).toBe(0);
    expect(textOut.join("\n")).toContain("npx liveviewjs add dialog");
    expect(textOut.join("\n")).toContain("showDialog");

    const jsonOut: string[] = [];
    expect(
      runCli(["info", "modal", "--json"], {
        cwd: tempDir,
        io: { stdout: (m) => jsonOut.push(m), stderr: () => {} },
      })
    ).toBe(0);
    const parsed = JSON.parse(jsonOut.join("\n")) as { name: string; installCommand: string };
    expect(parsed.name).toBe("dialog");
    expect(parsed.installCommand).toBe("npx liveviewjs add dialog");

    const errOut: string[] = [];
    expect(
      runCli(["info", "does-not-exist", "--json"], {
        cwd: tempDir,
        io: { stdout: () => {}, stderr: (m) => errOut.push(m) },
      })
    ).toBe(1);
    expect(JSON.parse(errOut.join("\n"))).toHaveProperty("error");
  });

  it("supports add --dry-run --json without writing any files", () => {
    const out: string[] = [];
    const code = runCli(["add", "button", "--dry-run", "--json"], {
      cwd: tempDir,
      io: { stdout: (m) => out.push(m), stderr: () => {} },
    });
    expect(code).toBe(0);
    const parsed = JSON.parse(out.join("\n")) as {
      dryRun: boolean;
      created: string[];
      targetDir: string;
      nextSteps: string[];
    };
    expect(parsed.dryRun).toBe(true);
    expect(parsed.created).toEqual(["theme.css", "cn.ts", "button.tsx", "index.ts"]);
    expect(parsed.targetDir).toBe("app/components/ui");
    expect(parsed.nextSteps.length).toBeGreaterThan(0);
    expect(existsSync(join(tempDir, "app/components/ui"))).toBe(false);
  });

  it("keeps barrel index.ts synced across incremental add commands", () => {
    expect(
      runCli(["add", "button"], {
        cwd: tempDir,
        io: { stdout: () => {}, stderr: () => {} },
      })
    ).toBe(0);
    const uiDir = join(tempDir, "app/components/ui");
    expect(existsSync(join(uiDir, "theme.css"))).toBe(true);
    expect(readFileSync(join(uiDir, "index.ts"), "utf8")).toBe(
      'export * from "./cn";\nexport * from "./button";\n'
    );

    const out: string[] = [];
    expect(
      runCli(["add", "dialog"], {
        cwd: tempDir,
        io: { stdout: (m) => out.push(m), stderr: () => {} },
      })
    ).toBe(0);
    const barrel = readFileSync(join(uiDir, "index.ts"), "utf8");
    expect(barrel).toContain('export * from "./cn";');
    expect(barrel).toContain('export * from "./button";');
    expect(barrel).toContain('export * from "./dialog";');
  });

  it("every registry template exports its declared runtime symbols", () => {
    const templatesDir = resolveUiTemplatesDir();
    for (const item of UI_REGISTRY) {
      const source = readFileSync(join(templatesDir, item.file), "utf8");
      for (const sym of item.exports) {
        const pattern = new RegExp(`export\\s+(?:function|const|class)\\s+${sym}\\b`);
        expect(pattern.test(source)).toBe(true);
      }
    }
  });

  it("supports AI Elements components, aliases, and transitive dependencies", () => {
    const infoOut: string[] = [];
    expect(
      runCli(["info", "approval", "--json"], {
        cwd: tempDir,
        io: { stdout: (m) => infoOut.push(m), stderr: () => {} },
      })
    ).toBe(0);
    const info = JSON.parse(infoOut.join("\n")) as { name: string; exports: string[] };
    expect(info.name).toBe("confirmation");
    expect(info.exports).toContain("Confirmation");

    expect(
      runCli(["add", "tool", "confirmation"], {
        cwd: tempDir,
        io: { stdout: () => {}, stderr: () => {} },
      })
    ).toBe(0);
    const uiDir = join(tempDir, "app/components/ui");
    for (const file of [
      "theme.css",
      "cn.ts",
      "button.tsx",
      "trace.tsx",
      "code-block.tsx",
      "tool.tsx",
      "confirmation.tsx",
      "index.ts",
    ]) {
      expect(existsSync(join(uiDir, file))).toBe(true);
    }
    const barrel = readFileSync(join(uiDir, "index.ts"), "utf8");
    expect(barrel).toContain('export * from "./trace";');
    expect(barrel).toContain('export * from "./code-block";');
    expect(barrel).toContain('export * from "./tool";');
    expect(barrel).toContain('export * from "./confirmation";');
  });

  it("groups list output and installs all 16 AI components via add --ai", () => {
    const listOut: string[] = [];
    expect(
      runCli(["list"], {
        cwd: tempDir,
        io: { stdout: (m) => listOut.push(m), stderr: () => {} },
      })
    ).toBe(0);
    const listText = listOut.join("\n");
    expect(listText).toContain("Core UI Components");
    expect(listText).toContain("AI & Agent Components");

    expect(
      runCli(["add", "--ai", "--dir", "ai-ui"], {
        cwd: tempDir,
        io: { stdout: () => {}, stderr: () => {} },
      })
    ).toBe(0);
    const aiItems = UI_REGISTRY.filter((item) => item.category === "ai");
    expect(aiItems.length).toBe(16);
    const aiDir = join(tempDir, "ai-ui");
    for (const item of aiItems) {
      expect(existsSync(join(aiDir, item.file))).toBe(true);
    }
    expect(existsSync(join(aiDir, "button.tsx"))).toBe(true);
    expect(existsSync(join(aiDir, "theme.css"))).toBe(true);
    expect(existsSync(join(aiDir, "index.ts"))).toBe(true);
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

  it("installs all 19 core components via add --core without AI components", () => {
    const code = runCli(["add", "--core", "--dir", "core-ui/"], {
      cwd: tempDir,
      io: { stdout: () => {}, stderr: () => {} },
    });
    expect(code).toBe(0);
    const coreDir = join(tempDir, "core-ui");
    const coreItems = UI_REGISTRY.filter((item) => item.category === "core");
    expect(coreItems.length).toBe(19);
    for (const item of coreItems) {
      expect(existsSync(join(coreDir, item.file))).toBe(true);
    }
    expect(existsSync(join(coreDir, "cn.ts"))).toBe(true);
    expect(existsSync(join(coreDir, "theme.css"))).toBe(true);
    expect(existsSync(join(coreDir, "index.ts"))).toBe(true);
    expect(existsSync(join(coreDir, "conversation.tsx"))).toBe(false);
    expect(existsSync(join(coreDir, "tool.tsx"))).toBe(false);
  });

  it("copies only theme.css when requested alone and points nextSteps to Tailwind v4", () => {
    const out: string[] = [];
    const code = runCli(["add", "theme", "--dir", "styles/tokens", "--json"], {
      cwd: tempDir,
      io: { stdout: (m) => out.push(m), stderr: () => {} },
    });
    expect(code).toBe(0);
    const parsed = JSON.parse(out.join("\n")) as {
      created: string[];
      targetDir: string;
      nextSteps: string[];
    };
    expect(parsed.targetDir).toBe("styles/tokens");
    expect(parsed.created).toEqual(["theme.css"]);
    expect(existsSync(join(tempDir, "styles/tokens/theme.css"))).toBe(true);
    expect(existsSync(join(tempDir, "styles/tokens/index.ts"))).toBe(false);
    expect(parsed.nextSteps[0]).toContain("./styles/tokens/theme.css");
    expect(parsed.nextSteps[0]).toContain("Tailwind v4");
  });

  it("deduplicates repeated component names and supports nested target dirs", () => {
    const res = addUiComponents({
      names: ["button", "button", "modal", "dialog"],
      cwd: tempDir,
      dir: "app/ui/nested/",
    });
    expect(res.created).toEqual(["theme.css", "cn.ts", "button.tsx", "dialog.tsx", "index.ts"]);
    expect(res.targetDir).toBe(join(tempDir, "app/ui/nested"));
    expect(existsSync(join(tempDir, "app/ui/nested/button.tsx"))).toBe(true);
    expect(existsSync(join(tempDir, "app/ui/nested/dialog.tsx"))).toBe(true);
  });

  it("handles invalid CLI flags, missing arguments, and JSON errors cleanly", () => {
    const runErr = (args: string[]) => {
      const err: string[] = [];
      const code = runCli(args, {
        cwd: tempDir,
        io: { stdout: () => {}, stderr: (m) => err.push(m) },
      });
      return { code, err: err.join("\n") };
    };

    expect(runErr(["add"]).code).toBe(1);
    expect(runErr(["add", "--dir"]).err).toContain("--dir requires a path argument");
    expect(runErr(["add", "--bogus", "--json"]).code).toBe(1);
    expect(JSON.parse(runErr(["add", "--bogus", "--json"]).err)).toHaveProperty("error");
    expect(JSON.parse(runErr(["add", "nope", "--json"]).err).error).toContain(
      "Unknown component(s): nope"
    );
    expect(runErr(["unknown-cmd"]).err).toContain('Unknown command "unknown-cmd"');

    const helpOut: string[] = [];
    const versionOut: string[] = [];
    expect(
      runCli(["--help"], {
        cwd: tempDir,
        io: { stdout: (m) => helpOut.push(m), stderr: () => {} },
      })
    ).toBe(0);
    expect(helpOut.join("\n")).toContain("Usage: liveviewjs <command>");
    expect(
      runCli(["--version"], {
        cwd: tempDir,
        io: { stdout: (m) => versionOut.push(m), stderr: () => {} },
      })
    ).toBe(0);
    expect(versionOut[0]).toMatch(/^\d+\.\d+\.\d+/);
  });
});
