# UI Components

LiveViewJS includes a copy-into-project kit of **19 Core UI components** and **16 AI & Agent components** built on native HTML elements, `JS` commands, and Tailwind v4 semantic CSS tokens (`theme.css`). You own the copied source files inside your project—there is no runtime UI library dependency or client-side React layer.

Browse the interactive catalogs separately:
- **Core UI Components**: [Open /examples/ui-components/](https://www.liveviewjs.com/examples/ui-components/)
- **AI Agent Components**: [Open /examples/ai-components/](https://www.liveviewjs.com/examples/ai-components/)

## Quick Start

```bash
# List available components (add --json for machine-readable output)
npx liveviewjs list

# Inspect exports, dependencies, and a copy-paste TSX snippet before installing
npx liveviewjs info dialog

# Copy selected components (auto-includes cn.ts, theme.css, and keeps index.ts synced)
npx liveviewjs add button input dialog

# Preview what would be written without touching disk
npx liveviewjs add tabs sheet --dry-run --json

# Install only the 19 Core UI components or the 16 AI & Agent components
npx liveviewjs add --core
npx liveviewjs add --ai

# Copy every component into a custom directory
npx liveviewjs add --all --dir src/components/ui
```

Common aliases are supported in both `info` and `add`: `modal` → `dialog`, `drawer` → `sheet`, `dropdown` → `dropdown-menu`, `radio` → `radio-group`, `code` → `code-block`, `thinking` → `reasoning`, `approval` → `confirmation`, `prompt` → `prompt-input`, `suggestions` → `suggestion`, and `citations` → `sources`.

### Theme Setup

Every `add` command for a TSX component automatically includes `theme.css` (light and dark OKLCH CSS custom properties). Import it alongside Tailwind v4:

```css
@import "tailwindcss";
@import "./components/ui/theme.css";
```

## Available Components

### Inputs & Forms

- **`button`** (`Button`, `buttonVariants`) — variants (`default`, `secondary`, `outline`, `ghost`, `destructive`, `link`), sizes (`xs`, `sm`, `default`, `md`, `lg`, `icon*`), and `loading` spinner.
- **`label`** (`Label`) — accessible `<label>` with optional `required` marker.
- **`input`** (`Input`, `TextField`, `FieldDescription`, `FieldError`) — text input with labeled field wrapper and server-side error display.
- **`checkbox`** (`Checkbox`) — accessible native `<input type="checkbox">` supporting forms and standalone `phx-click`.
- **`radio-group`** (`RadioGroup`, `RadioGroupItem`, alias: `radio`) — accessible single-choice group backed by native `<input type="radio">`.
- **`textarea`** (`Textarea`, `TextareaField`) — multi-line input with optional `maxLength` and `showCount`.
- **`select`** (`Select`, `SelectField`) — styled native `<select>` with flat `options` and grouped `<optgroup>` `groups`.
- **`switch`** (`Switch`) — `role="switch"` toggle with `checked`, `size`, `label`, and `description`.

### Overlays

- **`dialog`** (`Dialog`, `DialogHeader`, `DialogFooter`, `DialogTitle`, `DialogDescription`, `showDialog`, `hideDialog`, alias: `modal`) — modal dialog with `JS` transitions, focus push/pop, Escape key, and backdrop click-away.
- **`sheet`** (`Sheet`, `SheetHeader`, `SheetFooter`, `SheetTitle`, `SheetDescription`, `showSheet`, `hideSheet`, alias: `drawer`) — slide-over panel supporting all four sides (`"top"`, `"right"`, `"bottom"`, `"left"`).
- **`dropdown-menu`** (`DropdownMenu`, `DropdownMenuItem`, `DropdownMenuLabel`, `DropdownMenuSeparator`, `toggleDropdownMenu`, `hideDropdownMenu`, alias: `dropdown`) — menu with `JS.toggle`, `phx-click-away`, and Escape handling.

### Layout, Feedback & Data

- **`card`** (`Card`, `CardHeader`, `CardTitle`, `CardDescription`, `CardAction`, `CardContent`, `CardFooter`) — structured surface container.
- **`tabs`** (`Tabs`, `TabsList`, `TabsTrigger`, `TabsContent`) — responsive tab bar and panels.
- **`accordion`** (`Accordion`, `AccordionItem`) — zero-roundtrip collapsible panels using `JS.toggle`.
- **`alert`** (`Alert`, `AlertTitle`, `AlertDescription`, `FlashGroup`) — callout banners and dismissible flash messages (`lv:clear-flash` or custom `clearEvent`).
- **`badge`** (`Badge`, `badgeVariants`) — status and tag pill badges.
- **`avatar`** (`Avatar`, `AvatarImage`, `AvatarFallback`) — circular image avatar with automatic or explicit initials fallback.
- **`skeleton`** (`Skeleton`) — pulse loading placeholder.
- **`table`** (`Table`, `TableHeader`, `TableBody`, `TableFooter`, `TableRow`, `TableHead`, `TableCell`, `TableCaption`) — horizontally scrollable table primitives compatible with keyed diffs.

### AI & Agent Elements (`npx liveviewjs add --ai`)

- **`conversation`** (`Conversation`, `ConversationContent`, `ConversationEmptyState`, `ConversationScrollButton`) — scrollable multi-turn thread shell.
- **`message`** (`Message`, `MessageContent`, `MessageActions`, `MessageAction`) — role-aware turn wrapper (`user` / `assistant` / `system`) with action toolbar.
- **`prompt-input`** (`PromptInput`, `PromptInputTextarea`, `PromptInputToolbar`, `PromptInputSubmit`, alias: `prompt`) — multi-line composer with Send / Stop button.
- **`suggestion`** (`Suggestions`, `Suggestion`, alias: `suggestions`) — clickable quick-reply and follow-up prompt pills.
- **`trace`** (`Trace`, `TraceLine`, `TraceIcon`, `TraceTitle`, `TraceDescription`, `TraceStatus`, `TraceCollapsible`, `TraceCollapsibleTrigger`, `TraceCollapsibleContent`) — quiet vertical timeline rows for agent execution steps.
- **`code-block`** (`CodeBlock`, `CodeBlockHeader`, `CodeBlockContent`, alias: `code`) — mobile-safe scrollable or wrapped code/output container.
- **`reasoning`** (`Reasoning`, alias: `thinking`) — collapsible chain-of-thought row (`"Thinking..."` while streaming, `"Thought (N steps)"` when done).
- **`tool`** (`Tool`, `ToolInput`, `ToolOutput`) — collapsible tool-call trace row collapsed by default once finished.
- **`confirmation`** (`Confirmation`, `ConfirmationTitle`, `ConfirmationDescription`, `ConfirmationActions`, alias: `approval`) — inline human-in-the-loop approval prompt that collapses into a quiet `TraceLine` once approved or denied.
- **`plan`** (`Plan`, `PlanHeader`, `PlanTitle`, `PlanDescription`, `PlanStep`) — structured multi-step agent plan card.
- **`queue`** (`Queue`, `QueueSection`, `QueueItem`) — collapsible pending and completed background task queue.
- **`sources`** (`Sources`, `SourceItem`, alias: `citations`) — collapsible grounding/citation link list.
- **`context`** (`Context`) — context-window token usage meter with collapsible breakdown.
- **`checkpoint`** (`Checkpoint`) — timeline snapshot divider with optional restore button.
- **`artifact`** (`Artifact`, `ArtifactHeader`, `ArtifactTitle`, `ArtifactDescription`, `ArtifactActions`, `ArtifactContent`) — framed output card for generated code, SQL, or documents.
- **`shimmer`** (`Shimmer`) — zero-JS animated shimmer text for active generation states.

### Utilities

- **`cn`** (`cn`) — zero-dependency class-name joiner helper.
- **`theme`** (`theme.css`) — Tailwind v4 light/dark CSS custom properties.

## LiveViewJS Usage Rules

- **Do not install React/Radix UI packages** (`@radix-ui/*`, `lucide-react`, etc.). Use `npx liveviewjs add` instead.
- **Overlays use `JS` commands**: open and close dialogs and sheets with `showDialog(id)` / `hideDialog(id)` and `showSheet(id, side)` / `hideSheet(id, side)` rather than client-side boolean state.
- **Server-driven form validation**: add `novalidate` on `<form>` elements containing `TextField`, `TextareaField`, or `SelectField` so `phx-change` and `phx-submit` render server-side errors consistently.
- **Dropdown auto-close**: pass `dropdownId={id}` to `DropdownMenuItem` so clicking an item hides the menu and dispatches its event in one step.

```tsx
import { JS } from "liveviewjs";
import { Button, Dialog, TextField, hideDialog, showDialog } from "../components/ui";

<Button phx-click={showDialog("invite-dialog")}>Invite</Button>

<Dialog
  id="invite-dialog"
  title="Invite teammate"
  footer={
    <Button variant="outline" phx-click={hideDialog("invite-dialog")}>
      Cancel
    </Button>
  }
>
  <form novalidate phx-change="validate" phx-submit="invite" class="grid gap-3">
    <TextField
      id="invite-email"
      name="email"
      type="email"
      label="Email"
      value={ctx.email}
      error={ctx.emailError}
    />
    <Button type="submit" phx-click={hideDialog("invite-dialog", new JS().push("invite"))}>
      Send Invite
    </Button>
  </form>
</Dialog>
```
