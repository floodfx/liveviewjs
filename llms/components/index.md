# UI Components

LiveViewJS ships a copy-into-project kit of **19 Core UI components** and **16 AI & Agent components** built on native HTML elements, `JS` commands, and Tailwind CSS v4 semantic tokens (`theme.css`). You own every copied TSX file—there is no runtime UI library dependency and no client-side React layer.

## Installation

```bash
# Install all 19 Core UI components
npx liveviewjs add --core

# Install all 16 AI & Agent components
npx liveviewjs add --ai

# Install individual components (auto-includes dependencies, cn.ts, theme.css, and index.ts)
npx liveviewjs add button input dialog

# Preview what would be written without touching disk
npx liveviewjs add button dialog --dry-run
```

Then import the copied `theme.css` inside your Tailwind v4 stylesheet:

```css
@import "tailwindcss";
@import "./components/ui/theme.css";
```

### Prerequisites

- **`liveviewjs >= 1.3.0`** — ships the `liveviewjs` CLI binary (`list`, `info`, `add`). Earlier releases (including `1.2.0`) have no `bin` entry in `package.json`, so `npx liveviewjs add ...` fails with `npm error could not determine executable to run`.
- **Tailwind CSS v4** — `theme.css` uses `@custom-variant`, `@theme inline`, and `@apply` directives, so it must be processed by Tailwind v4 rather than linked as raw CSS. See [Theme Tokens & Utilities](theming.md) for exact `create-liveviewjs` setup steps.

### Quick Links

- **CLI Flags, Aliases & JSON Output**: [CLI Reference](cli.md)
- **Tailwind v4 Setup & CSS Tokens**: [Theme Tokens & Utilities](theming.md)
- **Live Previews**: [Core UI Catalog](https://www.liveviewjs.com/examples/ui-components/) · [AI Agent Catalog](https://www.liveviewjs.com/examples/ai-components/)
- **Machine-Readable Registry**: [`/ui-registry.json`](https://www.liveviewjs.com/ui-registry.json)

## Core UI Components (19)

| Component | Install | Aliases | Description |
| --- | --- | --- | --- |
| [Button](core/button.md) | `npx liveviewjs add button` | — | Button with variants, sizes, and loading spinner |
| [Badge](core/badge.md) | `npx liveviewjs add badge` | — | Status and tag pill badges |
| [Card](core/card.md) | `npx liveviewjs add card` | — | Card container with Header, Title, Description, Action, Content, and Footer |
| [Alert](core/alert.md) | `npx liveviewjs add alert` | — | Alert banners and FlashGroup with instant JS.hide dismiss |
| [Label](core/label.md) | `npx liveviewjs add label` | — | Accessible form Label |
| [Input](core/input.md) | `npx liveviewjs add input` | — | Text Input plus FieldDescription, FieldError, and TextField helpers |
| [Checkbox](core/checkbox.md) | `npx liveviewjs add checkbox` | — | Accessible Checkbox backed by native input[type='checkbox'] |
| [Radio Group](core/radio-group.md) | `npx liveviewjs add radio-group` | `radio` | RadioGroup and RadioGroupItem (alias: radio) for single-choice forms |
| [Textarea](core/textarea.md) | `npx liveviewjs add textarea` | — | Multi-line Textarea and TextareaField with optional character count |
| [Select](core/select.md) | `npx liveviewjs add select` | — | Styled native Select and SelectField with options and optgroup support |
| [Dialog](core/dialog.md) | `npx liveviewjs add dialog` | `modal` | Accessible Dialog (alias: modal) with JS transitions, focus restore, and Escape |
| [Sheet](core/sheet.md) | `npx liveviewjs add sheet` | `drawer` | Slide-over Sheet (alias: drawer) supporting top, right, bottom, and left sides |
| [Tabs](core/tabs.md) | `npx liveviewjs add tabs` | — | Responsive Tabs, TabsList, TabsTrigger, and TabsContent |
| [Accordion](core/accordion.md) | `npx liveviewjs add accordion` | — | Zero-roundtrip collapsible Accordion powered by JS.toggle |
| [Dropdown Menu](core/dropdown-menu.md) | `npx liveviewjs add dropdown-menu` | `dropdown` | DropdownMenu (alias: dropdown) with JS.toggle, phx-click-away, and Escape |
| [Switch](core/switch.md) | `npx liveviewjs add switch` | — | Accessible Switch toggle with data-state and size variants |
| [Table](core/table.md) | `npx liveviewjs add table` | — | Responsive Table primitives compatible with keyed diffs |
| [Avatar](core/avatar.md) | `npx liveviewjs add avatar` | — | Avatar with AvatarImage, AvatarFallback, and size variants |
| [Skeleton](core/skeleton.md) | `npx liveviewjs add skeleton` | — | Animated pulse loading placeholder |

## AI & Agent Components (16)

| Component | Install | Aliases | Description |
| --- | --- | --- | --- |
| [Conversation](ai/conversation.md) | `npx liveviewjs add conversation` | — | Scrollable conversation shell with empty state and scroll button |
| [Message](ai/message.md) | `npx liveviewjs add message` | — | User, assistant, and system turn wrappers with action toolbar |
| [Prompt Input](ai/prompt-input.md) | `npx liveviewjs add prompt-input` | `prompt` | Multi-line prompt composer with toolbar and send/stop button (alias: prompt) |
| [Suggestion](ai/suggestion.md) | `npx liveviewjs add suggestion` | `suggestions` | Quick-reply and follow-up prompt suggestion pills (alias: suggestions) |
| [Trace](ai/trace.md) | `npx liveviewjs add trace` | — | Quiet collapsible timeline rows for agent steps and tool activity |
| [Code Block](ai/code-block.md) | `npx liveviewjs add code-block` | `code` | Mobile-safe scrollable code and tool output container (alias: code) |
| [Reasoning](ai/reasoning.md) | `npx liveviewjs add reasoning` | `thinking` | Collapsible chain-of-thought trace row (alias: thinking) |
| [Tool](ai/tool.md) | `npx liveviewjs add tool` | — | Collapsible tool-call trace row with status icon, input, and output |
| [Confirmation](ai/confirmation.md) | `npx liveviewjs add confirmation` | `approval` | Inline human-in-the-loop approval prompt (alias: approval) |
| [Plan](ai/plan.md) | `npx liveviewjs add plan` | — | Multi-step agent plan card with pending/active/completed/failed steps |
| [Queue](ai/queue.md) | `npx liveviewjs add queue` | — | Collapsible pending and completed background task queue |
| [Sources](ai/sources.md) | `npx liveviewjs add sources` | `citations` | Collapsible citation and grounding source links (alias: citations) |
| [Context](ai/context.md) | `npx liveviewjs add context` | — | Compact context-window token usage meter with collapsible breakdown |
| [Checkpoint](ai/checkpoint.md) | `npx liveviewjs add checkpoint` | — | Timeline divider marking a saved state snapshot with optional restore |
| [Artifact](ai/artifact.md) | `npx liveviewjs add artifact` | — | Framed output card for generated code, SQL, documents, or previews |
| [Shimmer](ai/shimmer.md) | `npx liveviewjs add shimmer` | — | Zero-JS animated shimmer text for active generation states |

## Utilities (2)

| File | Install | Description |
| --- | --- | --- |
| [`cn.ts`](theming.md) | `npx liveviewjs add cn` | Zero-dependency class-name joiner helper |
| [`theme.css`](theming.md) | `npx liveviewjs add theme` | Tailwind v4 light/dark CSS custom properties |

## LiveViewJS Usage Rules

- **Do not install React/Radix UI packages** (`@radix-ui/*`, `lucide-react`, `shadcn`). Use `npx liveviewjs add` instead.
- **Overlays use `JS` commands**: open and close dialogs and sheets with `showDialog(id)` / `hideDialog(id)` and `showSheet(id, side)` / `hideSheet(id, side)` rather than client-side boolean state.
- **Server-driven form validation**: add `novalidate` on `<form>` elements containing `TextField`, `TextareaField`, or `SelectField` so `phx-change` and `phx-submit` render server-side errors consistently.
- **Dropdown auto-close**: pass `dropdownId={id}` to `DropdownMenuItem` so clicking an item hides the menu and dispatches its event in one step.
