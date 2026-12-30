# CLI Reference (`npx liveviewjs`)

The `liveviewjs` CLI ships inside the `liveviewjs` package starting in **`1.3.0`** (`bin.liveviewjs -> ./dist/cli.mjs`).

## Commands

| Command | Description |
| --- | --- |
| `npx liveviewjs list [--json]` | List all available Core UI, AI & Agent, and utility entries (with exports and usage snippets in `--json` mode). |
| `npx liveviewjs info <component> [--json]` | Inspect one component's file, aliases, dependencies, exports, install command, and TSX usage snippet. |
| `npx liveviewjs add <components...> [options]` | Copy the requested components and their transitive dependencies into your project. |
| `npx liveviewjs --help` / `-h` | Print CLI usage and options. |
| `npx liveviewjs --version` / `-v` | Print the installed `liveviewjs` version. |

## Options for `add`

| Flag | Alias | Description |
| --- | --- | --- |
| `--core` | — | Copy all 19 Core UI components (+ `cn.ts`, `theme.css`, `index.ts`). |
| `--ai` | — | Copy all 16 AI & Agent components (+ shared deps, `theme.css`, `index.ts`). |
| `--all` | `-a` | Copy every component, `cn.ts`, `theme.css`, and synced `index.ts`. |
| `--dir <path>` | `-d` | Destination directory (auto-detects `app/components/ui` if `app/` exists, else `src/components/ui` if `src/` exists, else `app/components/ui`). |
| `--overwrite` | `-f` | Overwrite existing files instead of skipping them. |
| `--dry-run` | — | Preview files that would be created, overwritten, or skipped without writing to disk. |
| `--json` | — | Emit structured JSON output (and JSON `{ "error": ... }` on stderr for failures). |
| `--help` | `-h` | Show command help. |

## Component Aliases

Both `info` and `add` accept these aliases:

| Alias | Canonical Name | File |
| --- | --- | --- |
| `radio` | `radio-group` | `radio-group.tsx` |
| `modal` | `dialog` | `dialog.tsx` |
| `drawer` | `sheet` | `sheet.tsx` |
| `dropdown` | `dropdown-menu` | `dropdown-menu.tsx` |
| `prompt` | `prompt-input` | `prompt-input.tsx` |
| `suggestions` | `suggestion` | `suggestion.tsx` |
| `code` | `code-block` | `code-block.tsx` |
| `thinking` | `reasoning` | `reasoning.tsx` |
| `approval` | `confirmation` | `confirmation.tsx` |
| `citations` | `sources` | `sources.tsx` |

## Behavior Notes

- **Transitive dependencies**: adding a component automatically copies required siblings (for example, `add tool` copies `theme.css`, `cn.ts`, `trace.tsx`, `code-block.tsx`, and `tool.tsx`).
- **Automatic theme tokens**: requesting any `.tsx` component automatically includes `theme.css`. Requesting `add theme` alone copies only `theme.css` and does not generate `index.ts`.
- **Barrel `index.ts` sync**: every `add` keeps `index.ts` synced with all installed registry components in the destination directory across incremental calls.
- **Safe re-runs**: existing files are skipped by default so local customizations are preserved. Pass `--overwrite` (`-f`) to replace them.
- **Deduplication**: repeated names or alias+canonical pairs (e.g. `add modal dialog`) are copied once.

## Examples

```bash
# Discover every component as JSON (ideal for coding agents)
npx liveviewjs list --json

# Check exports and usage before installing
npx liveviewjs info dialog --json

# Preview installing core overlays without writing files
npx liveviewjs add modal drawer dropdown --dry-run --json

# Install into a custom directory and replace local copies
npx liveviewjs add --core --dir src/components/ui --overwrite
```

## Troubleshooting

- **`npm error could not determine executable to run`**: Your installed `liveviewjs` version is older than `1.3.0` (such as `1.2.0`), which did not declare a `bin` entry. Check with `npm ls liveviewjs` and upgrade to `liveviewjs >= 1.3.0`.
- **Unstyled components or CSS parse errors on `@custom-variant` / `@theme inline` / `@apply`**: `theme.css` requires Tailwind CSS v4 processing—do not link it directly as raw CSS. Follow [Theme Tokens & Utilities](theming.md).
