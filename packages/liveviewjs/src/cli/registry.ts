export interface UiRegistryItem {
  name: string;
  file: string;
  description: string;
  aliases?: readonly string[];
  dependencies: string[];
  exports: readonly string[];
  usage: string;
  exportBarrel?: boolean;
}

/**
 * Convenience aliases accepted by `npx liveviewjs add <name>` and `npx liveviewjs info <name>`.
 */
export const UI_REGISTRY_ALIASES: Record<string, string> = {
  modal: "dialog",
  drawer: "sheet",
  dropdown: "dropdown-menu",
  radio: "radio-group",
  code: "code-block",
  thinking: "reasoning",
  approval: "confirmation",
};

export const UI_REGISTRY: readonly UiRegistryItem[] = [
  {
    name: "cn",
    file: "cn.ts",
    description: "Zero-dependency class-name joiner helper",
    dependencies: [],
    exports: ["cn"],
    usage: `import { cn } from "./cn";

const classes = cn("rounded-md border", isActive && "border-primary");`,
    exportBarrel: true,
  },
  {
    name: "theme",
    file: "theme.css",
    description: "Tailwind v4 light/dark CSS custom properties",
    dependencies: [],
    exports: [],
    usage: `/* In your main Tailwind v4 stylesheet */
@import "tailwindcss";
@import "./components/ui/theme.css";`,
    exportBarrel: false,
  },
  {
    name: "button",
    file: "button.tsx",
    description: "Button with variants, sizes, and loading spinner",
    dependencies: ["cn"],
    exports: ["buttonVariants", "Button"],
    usage: `import { Button } from "../components/ui";

<Button phx-click="save">Save</Button>
<Button variant="outline" size="sm">Cancel</Button>
<Button variant="destructive" loading>Deleting</Button>`,
    exportBarrel: true,
  },
  {
    name: "badge",
    file: "badge.tsx",
    description: "Status and tag pill badges",
    dependencies: ["cn"],
    exports: ["badgeVariants", "Badge"],
    usage: `import { Badge } from "../components/ui";

<Badge>Default</Badge>
<Badge variant="secondary">Secondary</Badge>
<Badge variant="outline">Outline</Badge>
<Badge variant="destructive">Error</Badge>`,
    exportBarrel: true,
  },
  {
    name: "card",
    file: "card.tsx",
    description: "Card container with Header, Title, Description, Action, Content, and Footer",
    dependencies: ["cn"],
    exports: [
      "Card",
      "CardHeader",
      "CardTitle",
      "CardDescription",
      "CardAction",
      "CardContent",
      "CardFooter",
    ],
    usage: `import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "../components/ui";

<Card>
  <CardHeader>
    <CardTitle>Deployments</CardTitle>
    <CardDescription>Production status for your active app.</CardDescription>
  </CardHeader>
  <CardContent>All regions healthy.</CardContent>
  <CardFooter class="justify-end gap-2 border-t">
    <Button size="sm" variant="outline">Logs</Button>
    <Button size="sm">Deploy</Button>
  </CardFooter>
</Card>`,
    exportBarrel: true,
  },
  {
    name: "alert",
    file: "alert.tsx",
    description: "Alert banners and FlashGroup with instant JS.hide dismiss",
    dependencies: ["cn"],
    exports: ["alertVariants", "Alert", "AlertTitle", "AlertDescription", "FlashGroup"],
    usage: `import { Alert, AlertDescription, AlertTitle, FlashGroup } from "../components/ui";

<Alert>
  <AlertTitle>Heads up</AlertTitle>
  <AlertDescription><p>Tokens live in theme.css.</p></AlertDescription>
</Alert>
<FlashGroup flash={ctx.flash} />`,
    exportBarrel: true,
  },
  {
    name: "label",
    file: "label.tsx",
    description: "Accessible form Label",
    dependencies: ["cn"],
    exports: ["Label"],
    usage: `import { Label } from "../components/ui";

<Label for="email" required>Email</Label>`,
    exportBarrel: true,
  },
  {
    name: "input",
    file: "input.tsx",
    description: "Text Input plus FieldDescription, FieldError, and TextField helpers",
    dependencies: ["cn", "label"],
    exports: ["Input", "FieldDescription", "FieldError", "TextField"],
    usage: `import { Button, TextField } from "../components/ui";

<form novalidate phx-change="validate" phx-submit="submit" class="grid gap-3">
  <TextField
    id="invite-email"
    name="email"
    type="email"
    label="Invite teammate"
    placeholder="ada@liveviewjs.com"
    value={ctx.email}
    error={ctx.emailError}
  />
  <Button type="submit" size="sm">Send Invite</Button>
</form>`,
    exportBarrel: true,
  },
  {
    name: "checkbox",
    file: "checkbox.tsx",
    description: "Accessible Checkbox backed by native input[type='checkbox']",
    dependencies: ["cn", "label"],
    exports: ["Checkbox"],
    usage: `import { Checkbox } from "../components/ui";

<Checkbox
  id="terms"
  name="terms"
  checked={ctx.acceptedTerms}
  label="Accept terms of service"
  description="Required to create a workspace."
  phx-click="toggle-terms"
/>`,
    exportBarrel: true,
  },
  {
    name: "radio-group",
    file: "radio-group.tsx",
    description: "RadioGroup and RadioGroupItem (alias: radio) for single-choice forms",
    aliases: ["radio"],
    dependencies: ["cn", "label"],
    exports: ["RadioGroup", "RadioGroupItem"],
    usage: `import { RadioGroup, RadioGroupItem } from "../components/ui";

<form phx-change="select-runtime">
  <RadioGroup aria-label="Deployment runtime">
    <RadioGroupItem id="rt-node" name="runtime" value="node" checked={ctx.runtime === "node"} label="Node.js" />
    <RadioGroupItem id="rt-bun" name="runtime" value="bun" checked={ctx.runtime === "bun"} label="Bun" />
  </RadioGroup>
</form>`,
    exportBarrel: true,
  },
  {
    name: "textarea",
    file: "textarea.tsx",
    description: "Multi-line Textarea and TextareaField with optional character count",
    dependencies: ["cn", "label", "input"],
    exports: ["Textarea", "TextareaField"],
    usage: `import { TextareaField } from "../components/ui";

<form novalidate phx-change="update-notes">
  <TextareaField
    id="release-notes"
    name="notes"
    label="Release notes"
    value={ctx.notes}
    maxLength={140}
    showCount
    error={ctx.notesError}
  />
</form>`,
    exportBarrel: true,
  },
  {
    name: "select",
    file: "select.tsx",
    description: "Styled native Select and SelectField with options and optgroup support",
    dependencies: ["cn", "label", "input"],
    exports: ["Select", "SelectField"],
    usage: `import { SelectField } from "../components/ui";

<form phx-change="select-region">
  <SelectField
    id="deploy-region"
    name="region"
    label="Primary region"
    value={ctx.region}
    options={[
      { value: "us-west-2", label: "US West (Oregon)" },
      { value: "eu-central-1", label: "EU Central (Frankfurt)" },
    ]}
  />
</form>`,
    exportBarrel: true,
  },
  {
    name: "dialog",
    file: "dialog.tsx",
    description: "Accessible Dialog (alias: modal) with JS transitions, focus restore, and Escape",
    aliases: ["modal"],
    dependencies: ["cn"],
    exports: [
      "showDialog",
      "hideDialog",
      "DialogHeader",
      "DialogFooter",
      "DialogTitle",
      "DialogDescription",
      "Dialog",
      "Modal",
      "showModal",
      "hideModal",
    ],
    usage: `import { JS } from "liveviewjs";
import { Button, Dialog, hideDialog, showDialog } from "../components/ui";

<Button phx-click={showDialog("confirm-dialog")}>Open Dialog</Button>
<Dialog
  id="confirm-dialog"
  title="Delete snapshot?"
  description="This action cannot be undone."
  footer={
    <>
      <Button variant="outline" phx-click={hideDialog("confirm-dialog")}>Cancel</Button>
      <Button variant="destructive" phx-click={hideDialog("confirm-dialog", new JS().push("delete"))}>
        Delete
      </Button>
    </>
  }
>
  <p>Snapshot data will be removed permanently.</p>
</Dialog>`,
    exportBarrel: true,
  },
  {
    name: "sheet",
    file: "sheet.tsx",
    description: "Slide-over Sheet (alias: drawer) supporting top, right, bottom, and left sides",
    aliases: ["drawer"],
    dependencies: ["cn"],
    exports: [
      "showSheet",
      "hideSheet",
      "SheetHeader",
      "SheetFooter",
      "SheetTitle",
      "SheetDescription",
      "Sheet",
      "Drawer",
      "showDrawer",
      "hideDrawer",
    ],
    usage: `import { Button, Sheet, hideSheet, showSheet } from "../components/ui";

<Button phx-click={showSheet("nav-sheet", "left")}>Open Left</Button>
<Sheet
  id="nav-sheet"
  side="left"
  title="Navigation"
  footer={<Button variant="outline" phx-click={hideSheet("nav-sheet", "left")}>Close</Button>}
>
  <p>Supports top, right, bottom, and left sides.</p>
</Sheet>`,
    exportBarrel: true,
  },
  {
    name: "tabs",
    file: "tabs.tsx",
    description: "Responsive Tabs, TabsList, TabsTrigger, and TabsContent",
    dependencies: ["cn"],
    exports: [
      "Tabs",
      "TabsList",
      "TabsTrigger",
      "TabsContent",
      "TabList",
      "TabTrigger",
      "TabPanel",
    ],
    usage: `import { Tabs, TabsContent, TabsList, TabsTrigger } from "../components/ui";

<Tabs id="settings-tabs">
  <TabsList>
    <TabsTrigger active={ctx.tab === "account"} phx-click="set-tab" phx-value-tab="account">Account</TabsTrigger>
    <TabsTrigger active={ctx.tab === "security"} phx-click="set-tab" phx-value-tab="security">Security</TabsTrigger>
  </TabsList>
  <TabsContent active={ctx.tab === "account"}>Account settings</TabsContent>
  <TabsContent active={ctx.tab === "security"}>Security settings</TabsContent>
</Tabs>`,
    exportBarrel: true,
  },
  {
    name: "accordion",
    file: "accordion.tsx",
    description: "Zero-roundtrip collapsible Accordion powered by JS.toggle",
    dependencies: ["cn"],
    exports: ["Accordion", "AccordionItem"],
    usage: `import { Accordion, AccordionItem } from "../components/ui";

<Accordion id="faq">
  <AccordionItem id="faq-1" title="Why copy components?" defaultOpen>
    You own the TSX and Tailwind classes directly in your app.
  </AccordionItem>
  <AccordionItem id="faq-2" title="Zero client state needed?">
    Yes — powered by LiveViewJS JS commands.
  </AccordionItem>
</Accordion>`,
    exportBarrel: true,
  },
  {
    name: "dropdown-menu",
    file: "dropdown-menu.tsx",
    description: "DropdownMenu (alias: dropdown) with JS.toggle, phx-click-away, and Escape",
    aliases: ["dropdown"],
    dependencies: ["cn", "button"],
    exports: [
      "toggleDropdownMenu",
      "hideDropdownMenu",
      "DropdownMenu",
      "DropdownMenuLabel",
      "DropdownMenuItem",
      "DropdownMenuSeparator",
      "Dropdown",
      "DropdownItem",
      "DropdownSeparator",
      "toggleDropdown",
      "hideDropdown",
    ],
    usage: `import {
  DropdownMenu,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
} from "../components/ui";

<DropdownMenu id="actions-menu" label="Actions">
  <DropdownMenuLabel>Workspace</DropdownMenuLabel>
  <DropdownMenuSeparator />
  <DropdownMenuItem dropdownId="actions-menu" phx-click="duplicate">Duplicate</DropdownMenuItem>
  <DropdownMenuItem dropdownId="actions-menu" variant="destructive" phx-click="archive">Archive</DropdownMenuItem>
</DropdownMenu>`,
    exportBarrel: true,
  },
  {
    name: "switch",
    file: "switch.tsx",
    description: "Accessible Switch toggle with data-state and size variants",
    dependencies: ["cn", "label"],
    exports: ["Switch"],
    usage: `import { Switch } from "../components/ui";

<Switch
  id="notifications"
  checked={ctx.notifications}
  label="Deploy notifications"
  description="Broadcast release alerts to connected tabs"
  phx-click="toggle-notifications"
/>`,
    exportBarrel: true,
  },
  {
    name: "table",
    file: "table.tsx",
    description: "Responsive Table primitives compatible with keyed diffs",
    dependencies: ["cn"],
    exports: [
      "Table",
      "TableHeader",
      "TableBody",
      "TableFooter",
      "TableRow",
      "TableHead",
      "TableCell",
      "TableCaption",
    ],
    usage: `import { Badge, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "../components/ui";

<Table>
  <TableHeader>
    <TableRow>
      <TableHead>Member</TableHead>
      <TableHead>Status</TableHead>
    </TableRow>
  </TableHeader>
  <TableBody>
    {ctx.members.map((m) => (
      <TableRow key={m.id}>
        <TableCell>{m.name}</TableCell>
        <TableCell><Badge>{m.status}</Badge></TableCell>
      </TableRow>
    ))}
  </TableBody>
</Table>`,
    exportBarrel: true,
  },
  {
    name: "avatar",
    file: "avatar.tsx",
    description: "Avatar with AvatarImage, AvatarFallback, and size variants",
    dependencies: ["cn"],
    exports: ["AvatarImage", "AvatarFallback", "Avatar"],
    usage: `import { Avatar } from "../components/ui";

<Avatar src="/avatars/ada.jpg" alt="Ada Lovelace" size="default" />
<Avatar alt="Barbara Liskov" size="default" />
<Avatar alt="Donnie Flood" fallback="DF" size="lg" />`,
    exportBarrel: true,
  },
  {
    name: "skeleton",
    file: "skeleton.tsx",
    description: "Animated pulse loading placeholder",
    dependencies: ["cn"],
    exports: ["Skeleton"],
    usage: `import { Skeleton } from "../components/ui";

<div class="flex items-center gap-3">
  <Skeleton class="size-10 rounded-full" />
  <Skeleton class="h-4 w-40" />
</div>`,
    exportBarrel: true,
  },
  {
    name: "trace",
    file: "trace.tsx",
    description: "Quiet collapsible timeline rows for agent steps and tool activity",
    dependencies: ["cn"],
    exports: [
      "Trace",
      "TraceLine",
      "TraceIcon",
      "TraceTitle",
      "TraceDescription",
      "TraceStatus",
      "TraceCollapsibleTrigger",
      "TraceCollapsibleContent",
      "TraceCollapsible",
    ],
    usage: `import { Trace, TraceDescription, TraceIcon, TraceLine, TraceStatus, TraceTitle } from "../components/ui";

<Trace>
  <TraceLine>
    <TraceStatus status="completed" />
    <TraceTitle>Loaded context</TraceTitle>
    <TraceDescription>3 files</TraceDescription>
  </TraceLine>
</Trace>`,
    exportBarrel: true,
  },
  {
    name: "code-block",
    file: "code-block.tsx",
    description: "Mobile-safe scrollable code and tool output container (alias: code)",
    aliases: ["code"],
    dependencies: ["cn"],
    exports: ["CodeBlockHeader", "CodeBlockContent", "CodeBlock"],
    usage: `import { CodeBlock } from "../components/ui";

<CodeBlock language="sql" size="sm" variant="dark" wrap>
  {"SELECT region, COUNT(*) FROM orders GROUP BY region;"}
</CodeBlock>`,
    exportBarrel: true,
  },
  {
    name: "reasoning",
    file: "reasoning.tsx",
    description: "Collapsible chain-of-thought trace row (alias: thinking)",
    aliases: ["thinking"],
    dependencies: ["cn", "trace"],
    exports: ["Reasoning"],
    usage: `import { Reasoning } from "../components/ui";

<Reasoning id="think-1" steps={msg.thinkingSteps} streaming={msg.status === "streaming"} />`,
    exportBarrel: true,
  },
  {
    name: "tool",
    file: "tool.tsx",
    description: "Collapsible tool-call trace row with status icon, input, and output",
    dependencies: ["cn", "trace", "code-block"],
    exports: ["Tool", "ToolInput", "ToolOutput"],
    usage: `import { CodeBlock, Tool, ToolInput, ToolOutput } from "../components/ui";

<Tool id="tool-1" name="sqlite_query" status="completed" summary="4 rows · 1.8 ms">
  <ToolInput>
    <CodeBlock language="sql" size="sm" variant="dark" wrap>{"SELECT * FROM orders LIMIT 4;"}</CodeBlock>
  </ToolInput>
  <ToolOutput><p class="text-xs text-muted-foreground">4 rows returned.</p></ToolOutput>
</Tool>`,
    exportBarrel: true,
  },
  {
    name: "confirmation",
    file: "confirmation.tsx",
    description: "Inline human-in-the-loop approval prompt (alias: approval)",
    aliases: ["approval"],
    dependencies: ["cn", "button", "trace"],
    exports: [
      "ConfirmationTitle",
      "ConfirmationDescription",
      "ConfirmationActions",
      "Confirmation",
    ],
    usage: `import { CodeBlock, Confirmation } from "../components/ui";

<Confirmation
  id="confirm-sql"
  title="Run sqlite_query?"
  description="Read-only query awaiting approval."
  state="approval-requested"
  approveEvent="approve-tool"
  denyEvent="deny-tool"
>
  <CodeBlock language="sql" size="sm" variant="dark" wrap>{"SELECT * FROM orders LIMIT 5;"}</CodeBlock>
</Confirmation>`,
    exportBarrel: true,
  },
] as const;

export const UI_REGISTRY_MAP = new Map<string, UiRegistryItem>(
  UI_REGISTRY.map((item) => [item.name, item])
);

/**
 * Look up a single registry item by canonical name or alias.
 */
export function findRegistryItem(name: string): UiRegistryItem | undefined {
  const raw = name.trim().toLowerCase();
  if (!raw) return undefined;
  const normalized = UI_REGISTRY_ALIASES[raw] ?? raw;
  return UI_REGISTRY_MAP.get(normalized);
}

/**
 * Resolves requested component names (including aliases) plus transitive
 * dependencies in stable order. Automatically includes `theme` whenever any
 * `.tsx` UI component is requested so CSS tokens are always present.
 */
export function resolveRegistryItems(requestedNames: string[]): {
  items: UiRegistryItem[];
  unknown: string[];
} {
  const unknown: string[] = [];
  const visited = new Set<string>();
  const ordered: UiRegistryItem[] = [];

  function visit(name: string) {
    const raw = name.trim().toLowerCase();
    if (!raw) return;
    const normalized = UI_REGISTRY_ALIASES[raw] ?? raw;
    if (visited.has(normalized)) return;
    const item = UI_REGISTRY_MAP.get(normalized);
    if (!item) {
      unknown.push(name);
      return;
    }
    visited.add(normalized);
    if (item.file.endsWith(".tsx")) {
      visit("theme");
    }
    for (const dep of item.dependencies) {
      visit(dep);
    }
    ordered.push(item);
  }

  for (const name of requestedNames) {
    visit(name);
  }

  return { items: ordered, unknown };
}
