import { createLiveView, JS, safe } from "liveviewjs";
import type { JSXChild } from "liveviewjs";
import { getBundledTsxSources } from "../../galleryBasePath";
import UI_COMPONENT_SNIPPETS from "./uiComponentSnippets.json";
import {
  Accordion,
  AccordionItem,
  Alert,
  AlertDescription,
  AlertTitle,
  Avatar,
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
  Checkbox,
  CodeBlock,
  Confirmation,
  Dialog,
  DropdownMenu,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  FlashGroup,
  hideDialog,
  hideSheet,
  RadioGroup,
  RadioGroupItem,
  Reasoning,
  Select,
  SelectField,
  Sheet,
  showDialog,
  showSheet,
  Skeleton,
  Switch,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  TextareaField,
  TextField,
  Tool,
  ToolInput,
  ToolOutput,
  Trace,
  TraceDescription,
  TraceLine,
  TraceStatus,
  TraceTitle,
} from "../../components/ui";
import type { ConfirmationState, ToolStatus } from "../../components/ui";

type CategoryKey = "all" | "inputs" | "overlays" | "layout" | "feedback" | "data" | "ai";
type DemoTabKey = "account" | "security" | "billing";

interface MemberRow {
  id: string;
  name: string;
  role: string;
  status: "Active" | "Invited" | "Paused";
  commits: number;
}

const INITIAL_MEMBERS: MemberRow[] = [
  { id: "m-1", name: "Ada Lovelace", role: "Maintainer", status: "Active", commits: 142 },
  { id: "m-2", name: "Grace Hopper", role: "Core Runtime", status: "Active", commits: 118 },
  { id: "m-3", name: "Alan Turing", role: "Protocol", status: "Invited", commits: 64 },
  { id: "m-4", name: "Barbara Liskov", role: "Type Systems", status: "Paused", commits: 91 },
];

// Self-contained inline SVG portrait data URIs (zero external CDN requests)
function makeAvatarSvg(bgStart: string, bgEnd: string, accent: string): string {
  const svg = [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 80 80">`,
    `<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">`,
    `<stop offset="0%" stop-color="${bgStart}"/><stop offset="100%" stop-color="${bgEnd}"/>`,
    `</linearGradient></defs>`,
    `<rect width="80" height="80" fill="url(#g)"/>`,
    `<circle cx="40" cy="31" r="14" fill="${accent}" fill-opacity="0.92"/>`,
    `<path d="M16 74c3-15 13-24 24-24s21 9 24 24" fill="${accent}" fill-opacity="0.92"/>`,
    `</svg>`,
  ].join("");
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

const AVATAR_IMAGES = {
  ada: makeAvatarSvg("#0891b2", "#0f172a", "#ecfeff"),
  grace: makeAvatarSvg("#0d9488", "#1e293b", "#f0fdfa"),
  alan: makeAvatarSvg("#4f46e5", "#0f172a", "#eef2ff"),
};

const CATEGORIES: readonly { key: CategoryKey; label: string }[] = [
  { key: "all", label: "All (24)" },
  { key: "inputs", label: "Inputs" },
  { key: "overlays", label: "Overlays" },
  { key: "layout", label: "Layout" },
  { key: "feedback", label: "Feedback" },
  { key: "data", label: "Data" },
  { key: "ai", label: "AI / Agent" },
];

const RUNTIME_OPTIONS = [
  { value: "node", label: "Node.js", description: "Full server runtime with Express/HTTP + Redis PubSub" },
  { value: "bun", label: "Bun", description: "Native Bun.serve HTTP and WebSocket adaptor" },
  { value: "workerd", label: "Cloudflare Workers", description: "Zero-Node edge runtime with Durable Objects" },
  { value: "wasm", label: "Browser WASM", description: "In-browser Web Worker host with zero backend" },
] as const;

const REGION_GROUPS = [
  {
    label: "Americas",
    options: [
      { value: "us-west-2", label: "US West (Oregon)" },
      { value: "us-east-1", label: "US East (Virginia)" },
    ],
  },
  {
    label: "Europe & Asia",
    options: [
      { value: "eu-central-1", label: "EU Central (Frankfurt)" },
      { value: "ap-northeast-1", label: "Asia Pacific (Tokyo)" },
    ],
  },
] as const;

const RELEASE_OPTIONS = [
  { value: "stable", label: "Stable" },
  { value: "canary", label: "Canary" },
  { value: "nightly", label: "Nightly" },
] as const;

type UiSnippetKey = keyof typeof UI_COMPONENT_SNIPPETS;

interface ComponentSpecimenProps {
  id: string;
  name: string;
  command: string;
  description: string;
  snippetKey: UiSnippetKey;
  class?: string;
  children?: JSXChild;
}

/**
 * Distinct showcase frame separating page chrome from each component preview,
 * with a collapsible TSX usage snippet toggle.
 */
function ComponentSpecimen(props: ComponentSpecimenProps) {
  const codePanelId = `${props.id}-code`;
  const rawCode = UI_COMPONENT_SNIPPETS[props.snippetKey];
  const highlightedHtml =
    getBundledTsxSources()[`__ui_snippet__:${props.snippetKey}`]?.highlightedHtml;
  return (
    <article
      id={props.id}
      class={
        props.class
          ? `flex min-w-0 flex-col rounded-xl border border-border bg-card text-card-foreground shadow-2xs ${props.class}`
          : "flex min-w-0 flex-col rounded-xl border border-border bg-card text-card-foreground shadow-2xs"
      }
    >
      <div class="flex flex-wrap items-center justify-between gap-2 rounded-t-xl border-b border-border bg-muted/40 px-4 py-3">
        <div class="flex min-w-0 flex-col gap-0.5">
          <h2 class="m-0 text-sm font-semibold tracking-tight text-foreground">{props.name}</h2>
          <p class="m-0 text-xs text-muted-foreground">{props.description}</p>
        </div>
        <div class="flex flex-wrap items-center gap-1.5">
          <code class="max-w-full break-all rounded-md border border-border bg-background px-2 py-0.5 font-mono text-[11px] text-muted-foreground">
            {props.command}
          </code>
          <Button
            size="xs"
            variant="outline"
            aria-controls={codePanelId}
            phx-click={new JS().toggle({ to: `#${codePanelId}` })}
          >
            Code
          </Button>
        </div>
      </div>
      <div class="flex min-w-0 flex-1 flex-col justify-center p-4 sm:p-5">{props.children}</div>
      <div
        id={codePanelId}
        style="display: none"
        class="min-w-0 rounded-b-xl border-t border-border bg-muted/30 p-3 sm:p-4"
      >
        {highlightedHtml ? (
          <div
            id={`${codePanelId}-shiki`}
            phx-update="ignore"
            class="ui-snippet-code min-w-0 overflow-hidden rounded-lg border border-border bg-[#0d1117]"
          >
            {safe(highlightedHtml)}
          </div>
        ) : (
          <pre class="m-0 overflow-x-auto rounded-lg border border-border bg-[#0d1117] p-3 font-mono text-xs leading-relaxed text-slate-100">
            <code>{rawCode}</code>
          </pre>
        )}
      </div>
    </article>
  );
}

interface UiComponentsContext {
  category: CategoryKey;
  darkPreview: boolean;
  demoTab: DemoTabKey;
  buttonClicks: number;
  notifications: boolean;
  compactMode: boolean;
  sortDir: "asc" | "desc";
  members: MemberRow[];
  dropdownSelection: string;
  dialogStatus: string;
  flash: Record<string, string | undefined>;
  inviteEmail: string;
  inviteError: string | null;
  inviteSuccess: string | null;
  acceptedTerms: boolean;
  weeklyChangelog: boolean;
  runtime: string;
  notes: string;
  notesError: string | null;
  region: string;
  channel: string;
  reasoningStreaming: boolean;
  toolDemoStatus: Extract<ToolStatus, "running" | "completed" | "error">;
  confirmationDemoState: ConfirmationState;
}

type UiComponentsEvents =
  | { type: "select-category"; category: CategoryKey }
  | { type: "toggle-theme" }
  | { type: "select-demo-tab"; tab: DemoTabKey }
  | { type: "button-click" }
  | { type: "toggle-notifications" }
  | { type: "toggle-compact" }
  | { type: "toggle-sort" }
  | { type: "trigger-flash"; kind: "info" | "error" }
  | { type: "clear-flash"; key: string }
  | { type: "menu-action"; action: string }
  | { type: "confirm-delete" }
  | { type: "invite-validate"; email?: string }
  | { type: "invite-submit"; email?: string }
  | { type: "toggle-terms" }
  | { type: "toggle-changelog" }
  | { type: "select-runtime"; runtime?: string }
  | { type: "update-notes"; notes?: string }
  | { type: "select-region"; region?: string; channel?: string }
  | { type: "toggle-reasoning-streaming" }
  | { type: "set-tool-status"; status: "running" | "completed" | "error" }
  | { type: "set-confirmation-state"; state: ConfirmationState };

function validateEmail(raw: string): string | null {
  const email = raw.trim();
  if (!email) return "Email address is required.";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return "Enter a valid email address.";
  return null;
}

export const tsxUiComponentsLiveView = createLiveView<UiComponentsContext, UiComponentsEvents>({
  mount(socket) {
    socket.assign({
      category: "all",
      darkPreview: false,
      demoTab: "account",
      buttonClicks: 0,
      notifications: true,
      compactMode: false,
      sortDir: "desc",
      members: [...INITIAL_MEMBERS].sort((a, b) => b.commits - a.commits),
      dropdownSelection: "None selected yet",
      dialogStatus: "Not confirmed yet",
      flash: {
        info: "Changes saved — dismiss with the × button.",
      },
      inviteEmail: "",
      inviteError: null,
      inviteSuccess: null,
      acceptedTerms: true,
      weeklyChangelog: false,
      runtime: "node",
      notes: "Shipped Checkbox, RadioGroup, Textarea, and Select components.",
      notesError: null,
      region: "us-west-2",
      channel: "stable",
      reasoningStreaming: false,
      toolDemoStatus: "completed",
      confirmationDemoState: "approval-requested",
    });
  },

  handleEvent(event, socket) {
    switch (event.type) {
      case "select-category":
        socket.assign({ category: event.category });
        break;
      case "toggle-theme":
        socket.assign({ darkPreview: !socket.context.darkPreview });
        break;
      case "select-demo-tab":
        socket.assign({ demoTab: event.tab });
        break;
      case "button-click":
        socket.assign({ buttonClicks: socket.context.buttonClicks + 1 });
        break;
      case "toggle-notifications":
        socket.assign({ notifications: !socket.context.notifications });
        break;
      case "toggle-compact":
        socket.assign({ compactMode: !socket.context.compactMode });
        break;
      case "toggle-sort": {
        const nextDir = socket.context.sortDir === "desc" ? "asc" : "desc";
        const sorted = [...socket.context.members].sort((a, b) =>
          nextDir === "desc" ? b.commits - a.commits : a.commits - b.commits
        );
        socket.assign({ sortDir: nextDir, members: sorted });
        break;
      }
      case "trigger-flash":
        socket.assign({
          flash: {
            ...socket.context.flash,
            [event.kind]:
              event.kind === "error"
                ? "Something went wrong — dismiss with ×."
                : "Changes saved — dismiss with ×.",
          },
        });
        break;
      case "clear-flash": {
        const next = { ...socket.context.flash };
        delete next[event.key];
        socket.assign({ flash: next });
        break;
      }
      case "menu-action":
        socket.assign({ dropdownSelection: event.action });
        break;
      case "confirm-delete":
        socket.assign({
          dialogStatus: "Confirmed delete",
          flash: { ...socket.context.flash, info: "Confirmed action from Dialog." },
        });
        break;
      case "invite-validate": {
        const email = event.email ?? "";
        socket.assign({
          inviteEmail: email,
          inviteError: email.trim().length > 0 ? validateEmail(email) : null,
          inviteSuccess: null,
        });
        break;
      }
      case "invite-submit": {
        const email = (event.email ?? "").trim();
        const err = validateEmail(email);
        if (err) {
          socket.assign({
            inviteEmail: email,
            inviteError: err,
            inviteSuccess: null,
          });
          return;
        }
        socket.assign({
          inviteEmail: "",
          inviteError: null,
          inviteSuccess: `Invitation sent to ${email}.`,
        });
        break;
      }
      case "toggle-terms":
        socket.assign({ acceptedTerms: !socket.context.acceptedTerms });
        break;
      case "toggle-changelog":
        socket.assign({ weeklyChangelog: !socket.context.weeklyChangelog });
        break;
      case "select-runtime":
        if (event.runtime) socket.assign({ runtime: event.runtime });
        break;
      case "update-notes": {
        const notes = event.notes ?? "";
        socket.assign({
          notes,
          notesError:
            notes.length > 140 ? `Keep release notes under 140 characters (${notes.length}/140).` : null,
        });
        break;
      }
      case "select-region":
        socket.assign({
          ...(event.region ? { region: event.region } : {}),
          ...(event.channel ? { channel: event.channel } : {}),
        });
        break;
      case "toggle-reasoning-streaming":
        socket.assign({ reasoningStreaming: !socket.context.reasoningStreaming });
        break;
      case "set-tool-status":
        socket.assign({ toolDemoStatus: event.status });
        break;
      case "set-confirmation-state":
        socket.assign({ confirmationDemoState: event.state });
        break;
    }
  },

  render(ctx) {
    const show = (cat: Exclude<CategoryKey, "all">) =>
      ctx.category === "all" || ctx.category === cat;

    return (
      <section
        id="tsx-ui-components"
        class={
          ctx.darkPreview
            ? "dark mx-auto flex max-w-5xl flex-col gap-5 rounded-xl border border-border bg-background p-4 text-foreground sm:gap-6 sm:p-6"
            : "mx-auto flex max-w-5xl flex-col gap-5 rounded-xl border border-border bg-background p-4 text-foreground sm:gap-6 sm:p-6"
        }
      >
        <div class="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div class="flex flex-col gap-1">
            <h1 class="m-0 font-display text-xl font-bold tracking-tight text-foreground sm:text-2xl">
              Core UI Components
            </h1>
            <p class="m-0 text-sm text-muted-foreground">
              Copy-into-your-app TSX components installed via{" "}
              <code class="rounded bg-muted px-1.5 py-0.5 font-mono text-xs text-foreground">
                npx liveviewjs add
              </code>
              . Each card previews one component — click <strong>Code</strong> to inspect usage.
            </p>
          </div>
          <Button size="sm" variant="outline" phx-click="toggle-theme" class="w-fit shrink-0">
            {ctx.darkPreview ? "Light theme" : "Dark theme"}
          </Button>
        </div>

        <nav aria-label="Component categories" class="flex flex-wrap gap-1.5">
          {CATEGORIES.map((cat) => (
            <Button
              key={cat.key}
              size="sm"
              variant={ctx.category === cat.key ? "default" : "outline"}
              phx-click="select-category"
              phx-value-category={cat.key}
            >
              {cat.label}
            </Button>
          ))}
        </nav>

        <div class="grid grid-cols-1 gap-4 md:grid-cols-2">
          {show("inputs") ? (
            <ComponentSpecimen
              id="specimen-button"
              name="Button"
              command="npx liveviewjs add button"
              description="Variants, sizes, and loading spinner"
              snippetKey="button"
            >
              <div class="flex flex-col gap-3">
                <div class="flex flex-wrap items-center gap-2">
                  <Button phx-click="button-click">Default</Button>
                  <Button variant="secondary" phx-click="button-click">
                    Secondary
                  </Button>
                  <Button variant="outline" phx-click="button-click">
                    Outline
                  </Button>
                  <Button variant="ghost" phx-click="button-click">
                    Ghost
                  </Button>
                  <Button variant="destructive" phx-click="button-click">
                    Destructive
                  </Button>
                  <Button variant="link" phx-click="button-click">
                    Link
                  </Button>
                  <Button loading size="sm">
                    Saving
                  </Button>
                </div>
                <p class="m-0 text-xs text-muted-foreground">
                  Clicks:{" "}
                  <span id="button-click-count" class="font-mono font-medium text-foreground">
                    {ctx.buttonClicks}
                  </span>
                </p>
              </div>
            </ComponentSpecimen>
          ) : null}

          {show("inputs") ? (
            <ComponentSpecimen
              id="specimen-switch"
              name="Switch"
              command="npx liveviewjs add switch"
              description="Accessible role='switch' toggle"
              snippetKey="switch"
            >
              <div class="flex flex-col gap-4">
                <Switch
                  id="sw-notifications"
                  checked={ctx.notifications}
                  label="Deploy notifications"
                  description="Broadcast release alerts to connected tabs"
                  phx-click="toggle-notifications"
                />
                <Switch
                  id="sw-compact-preview"
                  size="sm"
                  checked={ctx.compactMode}
                  label="Compact density"
                  description="Small switch size variant"
                  phx-click="toggle-compact"
                />
              </div>
            </ComponentSpecimen>
          ) : null}

          {show("inputs") ? (
            <ComponentSpecimen
              id="specimen-input"
              name="Input & Label"
              command="npx liveviewjs add input"
              description="Server-validated via novalidate + phx-change / phx-submit"
              snippetKey="input"
            >
              <form
                novalidate
                phx-change="invite-validate"
                phx-submit="invite-submit"
                class="grid gap-3"
              >
                <TextField
                  id="invite-email"
                  name="email"
                  type="email"
                  label="Invite teammate"
                  placeholder="ada@liveviewjs.com"
                  value={ctx.inviteEmail}
                  error={ctx.inviteError}
                  description="Uses server validation (try submitting blank or invalid text)."
                />
                <div class="flex flex-wrap items-center gap-3">
                  <Button type="submit" size="sm">
                    Send Invite
                  </Button>
                  {ctx.inviteSuccess ? (
                    <span class="text-xs font-medium text-primary">{ctx.inviteSuccess}</span>
                  ) : null}
                </div>
              </form>
            </ComponentSpecimen>
          ) : null}

          {show("inputs") ? (
            <ComponentSpecimen
              id="specimen-checkbox"
              name="Checkbox"
              command="npx liveviewjs add checkbox"
              description="Native checkbox input with accessible labels"
              snippetKey="checkbox"
            >
              <div class="flex flex-col gap-3.5">
                <Checkbox
                  id="cb-terms"
                  name="terms"
                  checked={ctx.acceptedTerms}
                  label="Accept terms of service"
                  description="Required before creating a new workspace."
                  phx-click="toggle-terms"
                />
                <Checkbox
                  id="cb-changelog"
                  name="changelog"
                  checked={ctx.weeklyChangelog}
                  label="Weekly changelog"
                  description="Receive release summaries by email."
                  phx-click="toggle-changelog"
                />
                <Checkbox id="cb-locked" disabled label="Audit logs (enterprise)" />
                <p class="m-0 text-xs text-muted-foreground">
                  Selected:{" "}
                  <span id="checkbox-status" class="font-mono font-medium text-foreground">
                    {[
                      ctx.acceptedTerms ? "terms" : null,
                      ctx.weeklyChangelog ? "changelog" : null,
                    ]
                      .filter(Boolean)
                      .join(", ") || "none"}
                  </span>
                </p>
              </div>
            </ComponentSpecimen>
          ) : null}

          {show("inputs") ? (
            <ComponentSpecimen
              id="specimen-radio-group"
              name="Radio Group"
              command="npx liveviewjs add radio-group"
              description="Single-choice options backed by native radio inputs"
              snippetKey="radioGroup"
            >
              <form phx-change="select-runtime" class="flex flex-col gap-3.5">
                <RadioGroup aria-label="Deployment runtime">
                  {RUNTIME_OPTIONS.map((opt) => (
                    <RadioGroupItem
                      key={opt.value}
                      id={`rt-${opt.value}`}
                      name="runtime"
                      value={opt.value}
                      checked={ctx.runtime === opt.value}
                      label={opt.label}
                      description={opt.description}
                    />
                  ))}
                </RadioGroup>
                <p class="m-0 text-xs text-muted-foreground">
                  Runtime:{" "}
                  <span id="radio-selected" class="font-mono font-medium text-foreground">
                    {ctx.runtime}
                  </span>
                </p>
              </form>
            </ComponentSpecimen>
          ) : null}

          {show("inputs") ? (
            <ComponentSpecimen
              id="specimen-textarea"
              name="Textarea"
              command="npx liveviewjs add textarea"
              description="Multi-line text input with live character counter"
              snippetKey="textarea"
            >
              <form phx-change="update-notes" class="grid gap-2">
                <TextareaField
                  id="release-notes"
                  name="notes"
                  label="Release notes"
                  placeholder="Summarize what shipped in this deploy..."
                  value={ctx.notes}
                  maxLength={140}
                  showCount
                  error={ctx.notesError}
                  description="Updates live over WebSockets on change."
                />
              </form>
            </ComponentSpecimen>
          ) : null}

          {show("inputs") ? (
            <ComponentSpecimen
              id="specimen-select"
              name="Select"
              command="npx liveviewjs add select"
              description="Styled native select with grouped options and sizes"
              snippetKey="select"
            >
              <form phx-change="select-region" class="grid gap-3.5">
                <SelectField
                  id="deploy-region"
                  name="region"
                  label="Primary region"
                  value={ctx.region}
                  groups={REGION_GROUPS}
                  description="Supports grouped options via optgroup."
                />
                <div class="flex flex-wrap items-center justify-between gap-2">
                  <div class="w-40">
                    <Select
                      id="release-channel"
                      name="channel"
                      size="sm"
                      aria-label="Release channel"
                      value={ctx.channel}
                      options={RELEASE_OPTIONS}
                    />
                  </div>
                  <span id="select-summary" class="font-mono text-xs text-muted-foreground">
                    {ctx.region} · {ctx.channel}
                  </span>
                </div>
              </form>
            </ComponentSpecimen>
          ) : null}

          {show("feedback") ? (
            <ComponentSpecimen
              id="specimen-badge"
              name="Badge"
              command="npx liveviewjs add badge"
              description="Compact status and category pills"
              snippetKey="badge"
            >
              <div class="flex flex-wrap items-center gap-2">
                <Badge>Default</Badge>
                <Badge variant="secondary">Secondary</Badge>
                <Badge variant="outline">Outline</Badge>
                <Badge variant="destructive">Destructive</Badge>
                <Badge variant="ghost">Ghost</Badge>
              </div>
            </ComponentSpecimen>
          ) : null}

          {show("overlays") ? (
            <ComponentSpecimen
              id="specimen-dialog"
              name="Dialog"
              command="npx liveviewjs add dialog"
              description="Modal dialog with focus restore and Escape"
              snippetKey="dialog"
            >
              <div class="flex flex-wrap items-center justify-between gap-3">
                <Button id="open-modal-btn" phx-click={showDialog("demo-dialog")}>
                  Open Dialog
                </Button>
                <span id="dialog-status" class="text-xs text-muted-foreground">
                  {ctx.dialogStatus}
                </span>
              </div>
            </ComponentSpecimen>
          ) : null}

          {show("overlays") ? (
            <ComponentSpecimen
              id="specimen-sheet"
              name="Sheet"
              command="npx liveviewjs add sheet"
              description="Supports right, left, top, and bottom sides"
              snippetKey="sheet"
            >
              <div class="flex flex-wrap items-center gap-2">
                <Button
                  id="open-drawer-btn"
                  variant="secondary"
                  phx-click={showSheet("demo-sheet-right", "right")}
                >
                  Right
                </Button>
                <Button
                  id="open-sheet-left-btn"
                  variant="outline"
                  phx-click={showSheet("demo-sheet-left", "left")}
                >
                  Left
                </Button>
                <Button
                  id="open-sheet-top-btn"
                  variant="outline"
                  phx-click={showSheet("demo-sheet-top", "top")}
                >
                  Top
                </Button>
                <Button
                  id="open-sheet-bottom-btn"
                  variant="outline"
                  phx-click={showSheet("demo-sheet-bottom", "bottom")}
                >
                  Bottom
                </Button>
              </div>
            </ComponentSpecimen>
          ) : null}

          {show("overlays") ? (
            <ComponentSpecimen
              id="specimen-dropdown"
              name="Dropdown Menu"
              command="npx liveviewjs add dropdown-menu"
              description="Popover menu with click-away and Escape"
              snippetKey="dropdown"
            >
              <div class="flex flex-wrap items-center justify-between gap-3">
                <DropdownMenu id="demo-dropdown" label="Actions">
                  <DropdownMenuLabel>Workspace</DropdownMenuLabel>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem
                    dropdownId="demo-dropdown"
                    phx-click="menu-action"
                    phx-value-action="Duplicate workspace"
                  >
                    Duplicate workspace
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    dropdownId="demo-dropdown"
                    phx-click="menu-action"
                    phx-value-action="Export JSON"
                  >
                    Export JSON
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem
                    dropdownId="demo-dropdown"
                    variant="destructive"
                    phx-click="menu-action"
                    phx-value-action="Archive project"
                  >
                    Archive project
                  </DropdownMenuItem>
                </DropdownMenu>
                <span id="ui-last-action" class="text-xs text-muted-foreground">
                  {ctx.dropdownSelection}
                </span>
              </div>
            </ComponentSpecimen>
          ) : null}

          {show("layout") ? (
            <ComponentSpecimen
              id="specimen-tabs"
              name="Tabs"
              command="npx liveviewjs add tabs"
              description="Segmented Tabs, TabsList, TabsTrigger, TabsContent"
              snippetKey="tabs"
            >
              <Tabs id="demo-tabs">
                <TabsList>
                  <TabsTrigger
                    active={ctx.demoTab === "account"}
                    phx-click="select-demo-tab"
                    phx-value-tab="account"
                  >
                    Account
                  </TabsTrigger>
                  <TabsTrigger
                    active={ctx.demoTab === "security"}
                    phx-click="select-demo-tab"
                    phx-value-tab="security"
                  >
                    Security
                  </TabsTrigger>
                  <TabsTrigger
                    active={ctx.demoTab === "billing"}
                    phx-click="select-demo-tab"
                    phx-value-tab="billing"
                  >
                    Billing
                  </TabsTrigger>
                </TabsList>
                <TabsContent
                  active={ctx.demoTab === "account"}
                  class="rounded-lg border border-border p-3 text-sm text-muted-foreground"
                >
                  Manage your display name, avatar, and default workspace.
                </TabsContent>
                <TabsContent
                  active={ctx.demoTab === "security"}
                  class="rounded-lg border border-border p-3 text-sm text-muted-foreground"
                >
                  Configure passkeys, API tokens, and active LiveView sessions.
                </TabsContent>
                <TabsContent
                  active={ctx.demoTab === "billing"}
                  class="rounded-lg border border-border p-3 text-sm text-muted-foreground"
                >
                  Review usage metrics, invoices, and plan limits.
                </TabsContent>
              </Tabs>
            </ComponentSpecimen>
          ) : null}

          {show("layout") ? (
            <ComponentSpecimen
              id="specimen-accordion"
              name="Accordion"
              command="npx liveviewjs add accordion"
              description="Zero-roundtrip collapsible sections via JS.toggle"
              snippetKey="accordion"
            >
              <Accordion id="demo-accordion">
                <AccordionItem
                  id="acc-1"
                  title="Why copy components into my project?"
                  defaultOpen
                >
                  You own the TSX and Tailwind markup in{" "}
                  <code class="text-xs">app/components/ui/</code> so you can customize styles and
                  behavior directly.
                </AccordionItem>
                <AccordionItem id="acc-2" title="Does this require React on the client?">
                  No. Interactive states use LiveViewJS <code class="text-xs">JS</code> commands
                  over the standard client runtime.
                </AccordionItem>
                <AccordionItem id="acc-3" title="How are CSS tokens customized?">
                  Edit the variables in <code class="text-xs">theme.css</code> (such as{" "}
                  <code class="text-xs">--primary</code> or <code class="text-xs">--radius</code>)
                  to re-theme all components at once.
                </AccordionItem>
              </Accordion>
            </ComponentSpecimen>
          ) : null}

          {show("layout") ? (
            <ComponentSpecimen
              id="specimen-card"
              name="Card"
              command="npx liveviewjs add card"
              description="Composable Header, Content, and Footer container"
              snippetKey="card"
            >
              <Card>
                <CardHeader>
                  <CardTitle>Deployments</CardTitle>
                  <CardDescription>Production edge status for your active app.</CardDescription>
                </CardHeader>
                <CardContent class="text-sm text-muted-foreground">
                  All 4 regions healthy · p50 diff latency 7.3 µs.
                </CardContent>
                <CardFooter class="justify-end gap-2 border-t">
                  <Button size="sm" variant="outline">
                    Logs
                  </Button>
                  <Button size="sm">Deploy</Button>
                </CardFooter>
              </Card>
            </ComponentSpecimen>
          ) : null}

          {show("feedback") ? (
            <ComponentSpecimen
              id="specimen-alert"
              name="Alert"
              command="npx liveviewjs add alert"
              description="Inline default and destructive callout banners"
              snippetKey="alert"
            >
              <div class="flex flex-col gap-3">
                <Alert>
                  <AlertTitle>Heads up</AlertTitle>
                  <AlertDescription>
                    <p>Components use CSS variables from theme.css for light and dark mode.</p>
                  </AlertDescription>
                </Alert>
                <Alert variant="destructive">
                  <AlertTitle>Connection interrupted</AlertTitle>
                  <AlertDescription>
                    <p>Reconnecting WebSocket automatically in the background.</p>
                  </AlertDescription>
                </Alert>
              </div>
            </ComponentSpecimen>
          ) : null}

          {show("feedback") ? (
            <ComponentSpecimen
              id="specimen-flash"
              name="FlashGroup"
              command="npx liveviewjs add alert"
              description="Dismissible LiveView flash banner group"
              snippetKey="flash"
            >
              <div class="flex flex-col gap-3">
                <div class="flex flex-wrap gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    phx-click="trigger-flash"
                    phx-value-kind="info"
                  >
                    Show Info
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    phx-click="trigger-flash"
                    phx-value-kind="error"
                  >
                    Show Error
                  </Button>
                </div>
                <FlashGroup flash={ctx.flash} clearEvent="clear-flash" />
              </div>
            </ComponentSpecimen>
          ) : null}

          {show("data") ? (
            <ComponentSpecimen
              id="specimen-avatar"
              name="Avatar"
              command="npx liveviewjs add avatar"
              description="Supports image src and initials fallback in sm, default, and lg"
              snippetKey="avatar"
            >
              <div class="flex flex-col gap-4">
                <div class="flex flex-wrap items-center gap-3">
                  <span class="w-16 text-xs font-medium text-muted-foreground">Image</span>
                  <Avatar src={AVATAR_IMAGES.ada} alt="Ada Lovelace" size="sm" />
                  <Avatar src={AVATAR_IMAGES.grace} alt="Grace Hopper" size="default" />
                  <Avatar src={AVATAR_IMAGES.alan} alt="Alan Turing" size="lg" />
                </div>
                <div class="flex flex-wrap items-center gap-3">
                  <span class="w-16 text-xs font-medium text-muted-foreground">Fallback</span>
                  <Avatar alt="Barbara Liskov" size="sm" />
                  <Avatar alt="Barbara Liskov" size="default" />
                  <Avatar alt="Donnie Flood" fallback="DF" size="lg" />
                </div>
              </div>
            </ComponentSpecimen>
          ) : null}

          {show("feedback") ? (
            <ComponentSpecimen
              id="specimen-skeleton"
              name="Skeleton"
              command="npx liveviewjs add skeleton"
              description="Animated loading placeholders"
              snippetKey="skeleton"
            >
              <div class="flex items-center gap-3">
                <Skeleton class="size-10 rounded-full" />
                <div class="flex flex-1 flex-col gap-2">
                  <Skeleton class="h-3.5 w-36 max-w-full" />
                  <Skeleton class="h-3 w-52 max-w-full" />
                </div>
              </div>
            </ComponentSpecimen>
          ) : null}

          {show("data") ? (
            <ComponentSpecimen
              id="specimen-table"
              name="Table"
              command="npx liveviewjs add table"
              description="Responsive table with keyed row reordering"
              snippetKey="table"
              class="md:col-span-2"
            >
              <div class="flex flex-col gap-3">
                <div class="flex flex-wrap items-center justify-between gap-2">
                  <Switch
                    id="sw-compact"
                    size="sm"
                    checked={ctx.compactMode}
                    label="Compact rows"
                    phx-click="toggle-compact"
                  />
                  <Button size="sm" variant="outline" phx-click="toggle-sort">
                    Sort Commits ({ctx.sortDir === "desc" ? "↓" : "↑"})
                  </Button>
                </div>
                <div class="rounded-lg border border-border">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Member</TableHead>
                        <TableHead>Role</TableHead>
                        <TableHead>Status</TableHead>
                        <TableHead class="text-right">Commits</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {ctx.members.map((member) => (
                        <TableRow key={member.id}>
                          <TableCell class={ctx.compactMode ? "py-1.5" : ""}>
                            <div class="flex items-center gap-2.5">
                              <Avatar alt={member.name} size="sm" />
                              <span class="font-medium text-foreground">{member.name}</span>
                            </div>
                          </TableCell>
                          <TableCell
                            class={
                              ctx.compactMode
                                ? "py-1.5 text-muted-foreground"
                                : "text-muted-foreground"
                            }
                          >
                            {member.role}
                          </TableCell>
                          <TableCell class={ctx.compactMode ? "py-1.5" : ""}>
                            <Badge
                              variant={
                                member.status === "Active"
                                  ? "default"
                                  : member.status === "Invited"
                                    ? "secondary"
                                    : "outline"
                              }
                            >
                              {member.status}
                            </Badge>
                          </TableCell>
                          <TableCell
                            class={
                              ctx.compactMode
                                ? "py-1.5 text-right font-mono tabular-nums"
                                : "text-right font-mono tabular-nums"
                            }
                          >
                            {member.commits}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              </div>
            </ComponentSpecimen>
          ) : null}

          {show("ai") ? (
            <ComponentSpecimen
              id="specimen-trace"
              name="Trace"
              command="npx liveviewjs add trace"
              description="Quiet timeline rows for agent execution steps"
              snippetKey="trace"
            >
              <Trace>
                <TraceLine>
                  <TraceStatus status="completed" />
                  <TraceTitle>Loaded workspace context</TraceTitle>
                  <TraceDescription>3 files</TraceDescription>
                </TraceLine>
                <TraceLine>
                  <TraceStatus status="running" />
                  <TraceTitle>Inspecting telemetry_queries</TraceTitle>
                </TraceLine>
                <TraceLine>
                  <TraceStatus status="error" />
                  <TraceTitle>Webhook check timed out</TraceTitle>
                </TraceLine>
              </Trace>
            </ComponentSpecimen>
          ) : null}

          {show("ai") ? (
            <ComponentSpecimen
              id="specimen-code-block"
              name="CodeBlock"
              command="npx liveviewjs add code-block"
              description="Mobile-safe wrapped code and tool output container"
              snippetKey="codeBlock"
            >
              <CodeBlock language="sql" size="sm" variant="dark" wrap>
                {"SELECT region, COUNT(*) AS orders,\n       ROUND(SUM(revenue_cents) / 100.0, 2) AS revenue_usd\nFROM quarterly_metrics\nGROUP BY region;"}
              </CodeBlock>
            </ComponentSpecimen>
          ) : null}

          {show("ai") ? (
            <ComponentSpecimen
              id="specimen-reasoning"
              name="Reasoning"
              command="npx liveviewjs add reasoning"
              description="Collapsible chain-of-thought trace row"
              snippetKey="reasoning"
            >
              <div class="flex flex-col gap-3">
                <Reasoning
                  id="demo-reasoning"
                  steps={[
                    "Parsed user request for Q4 regional anomalies.",
                    "Identified read-only quarterly_metrics table.",
                    "Prepared SQL query for approval gate.",
                  ]}
                  streaming={ctx.reasoningStreaming}
                />
                <div class="flex items-center gap-2">
                  <Button size="xs" variant="outline" phx-click="toggle-reasoning-streaming">
                    {ctx.reasoningStreaming ? "Finish Thinking" : "Simulate Streaming"}
                  </Button>
                </div>
              </div>
            </ComponentSpecimen>
          ) : null}

          {show("ai") ? (
            <ComponentSpecimen
              id="specimen-tool"
              name="Tool"
              command="npx liveviewjs add tool"
              description="Collapsible tool-call row with status, input, and output"
              snippetKey="tool"
            >
              <div class="flex flex-col gap-3">
                <Tool
                  id="demo-tool"
                  name="sqlite_query"
                  status={ctx.toolDemoStatus}
                  summary={
                    ctx.toolDemoStatus === "completed"
                      ? "4 rows · 1.8 ms"
                      : ctx.toolDemoStatus === "error"
                        ? "timeout"
                        : undefined
                  }
                >
                  <ToolInput>
                    <CodeBlock language="sql" size="sm" variant="dark" wrap>
                      {"SELECT region, revenue_usd FROM quarterly_metrics;"}
                    </CodeBlock>
                  </ToolInput>
                  <ToolOutput>
                    <p class="m-0 text-xs text-muted-foreground">
                      {ctx.toolDemoStatus === "error"
                        ? "Query exceeded 5,000 ms timeout."
                        : "Returned 4 regional rows."}
                    </p>
                  </ToolOutput>
                </Tool>
                <div class="flex flex-wrap items-center gap-1.5">
                  <Button
                    size="xs"
                    variant={ctx.toolDemoStatus === "running" ? "default" : "outline"}
                    phx-click="set-tool-status"
                    phx-value-status="running"
                  >
                    Running
                  </Button>
                  <Button
                    size="xs"
                    variant={ctx.toolDemoStatus === "completed" ? "default" : "outline"}
                    phx-click="set-tool-status"
                    phx-value-status="completed"
                  >
                    Completed
                  </Button>
                  <Button
                    size="xs"
                    variant={ctx.toolDemoStatus === "error" ? "destructive" : "outline"}
                    phx-click="set-tool-status"
                    phx-value-status="error"
                  >
                    Error
                  </Button>
                </div>
              </div>
            </ComponentSpecimen>
          ) : null}

          {show("ai") ? (
            <ComponentSpecimen
              id="specimen-confirmation"
              name="Confirmation"
              command="npx liveviewjs add confirmation"
              description="Inline approval gate collapsing into a quiet trace line"
              snippetKey="confirmation"
              class="md:col-span-2"
            >
              <div class="flex flex-col gap-3">
                <Confirmation
                  id="demo-confirmation"
                  title="Run sqlite_query?"
                  description="Read-only query awaiting approval before execution."
                  state={ctx.confirmationDemoState}
                  approveEvent={new JS().push("set-confirmation-state", { value: { state: "approved" } })}
                  denyEvent={new JS().push("set-confirmation-state", { value: { state: "denied" } })}
                  approveId="demo-confirm-approve"
                  denyId="demo-confirm-deny"
                >
                  <CodeBlock language="sql" size="sm" variant="dark" wrap>
                    {"SELECT region, SUM(revenue_cents) / 100.0 AS revenue_usd FROM quarterly_metrics GROUP BY region;"}
                  </CodeBlock>
                </Confirmation>
                {ctx.confirmationDemoState !== "approval-requested" ? (
                  <div>
                    <Button
                      size="xs"
                      variant="outline"
                      phx-click="set-confirmation-state"
                      phx-value-state="approval-requested"
                    >
                      Reset Approval
                    </Button>
                  </div>
                ) : null}
              </div>
            </ComponentSpecimen>
          ) : null}
        </div>

        <Dialog
          id="demo-dialog"
          title="Delete deployment snapshot?"
          description="Opened immediately on the client with showDialog()."
          footer={
            <>
              <Button variant="outline" phx-click={hideDialog("demo-dialog")}>
                Cancel
              </Button>
              <Button
                variant="destructive"
                phx-click={hideDialog("demo-dialog", new JS().push("confirm-delete"))}
              >
                Confirm Delete
              </Button>
            </>
          }
        >
          <p class="text-sm text-muted-foreground">
            Clicking Confirm closes the dialog immediately and pushes{" "}
            <code class="rounded bg-muted px-1 py-0.5 font-mono text-xs text-foreground">
              confirm-delete
            </code>{" "}
            in one chained <code class="text-xs">JS</code> command.
          </p>
        </Dialog>

        <Sheet
          id="demo-sheet-right"
          side="right"
          title="Right Sheet"
          description="Slides in from the right edge."
          footer={
            <Button variant="outline" phx-click={hideSheet("demo-sheet-right", "right")}>
              Close
            </Button>
          }
        >
          <div class="flex flex-col gap-3 text-sm text-muted-foreground">
            <p class="leading-relaxed">
              Use <code class="rounded bg-muted px-1 py-0.5 font-mono text-xs text-foreground">side=&quot;right&quot;</code>{" "}
              for inspectors, detail drawers, and carts.
            </p>
          </div>
        </Sheet>

        <Sheet
          id="demo-sheet-left"
          side="left"
          title="Left Sheet"
          description="Slides in from the left edge."
          footer={
            <Button variant="outline" phx-click={hideSheet("demo-sheet-left", "left")}>
              Close
            </Button>
          }
        >
          <div class="flex flex-col gap-3 text-sm text-muted-foreground">
            <p class="leading-relaxed">
              Use <code class="rounded bg-muted px-1 py-0.5 font-mono text-xs text-foreground">side=&quot;left&quot;</code>{" "}
              for mobile navigation sidebars and filters.
            </p>
          </div>
        </Sheet>

        <Sheet
          id="demo-sheet-top"
          side="top"
          title="Top Sheet"
          description="Slides down from the top edge."
          footer={
            <Button variant="outline" phx-click={hideSheet("demo-sheet-top", "top")}>
              Close
            </Button>
          }
        >
          <p class="text-sm text-muted-foreground">
            Use <code class="rounded bg-muted px-1 py-0.5 font-mono text-xs text-foreground">side=&quot;top&quot;</code>{" "}
            for command palettes, announcements, or quick search panels.
          </p>
        </Sheet>

        <Sheet
          id="demo-sheet-bottom"
          side="bottom"
          title="Bottom Sheet"
          description="Slides up from the bottom edge."
          footer={
            <Button variant="outline" phx-click={hideSheet("demo-sheet-bottom", "bottom")}>
              Close
            </Button>
          }
        >
          <p class="text-sm text-muted-foreground">
            Use <code class="rounded bg-muted px-1 py-0.5 font-mono text-xs text-foreground">side=&quot;bottom&quot;</code>{" "}
            for mobile action menus and confirmation trays.
          </p>
        </Sheet>
      </section>
    );
  },
});
