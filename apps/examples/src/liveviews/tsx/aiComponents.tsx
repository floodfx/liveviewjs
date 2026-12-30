import { createLiveView, JS, Link, safe } from "liveviewjs";
import type { JSXChild } from "liveviewjs";
import { getBundledTsxSources } from "../../galleryBasePath";
import AI_COMPONENT_SNIPPETS from "./aiComponentSnippets.json";
import {
  Artifact,
  ArtifactActions,
  ArtifactContent,
  ArtifactDescription,
  ArtifactHeader,
  ArtifactTitle,
  Button,
  Checkpoint,
  CodeBlock,
  Confirmation,
  Context,
  Conversation,
  ConversationContent,
  Message,
  MessageAction,
  MessageActions,
  MessageContent,
  Plan,
  PlanDescription,
  PlanHeader,
  PlanStep,
  PromptInput,
  PromptInputSubmit,
  PromptInputTextarea,
  PromptInputToolbar,
  Queue,
  QueueItem,
  QueueSection,
  Reasoning,
  Shimmer,
  SourceItem,
  Sources,
  Suggestion,
  Suggestions,
  Tool,
  ToolInput,
  ToolOutput,
  Trace,
  TraceDescription,
  TraceLine,
  TraceStatus,
  TraceTitle,
} from "../../components/ui";
import type { ConfirmationState, PlanStepStatus, ToolStatus } from "../../components/ui";

type AiCategoryKey = "all" | "chat" | "traces" | "planning" | "artifacts";
type AiSnippetKey = keyof typeof AI_COMPONENT_SNIPPETS;

const AI_CATEGORIES: readonly { key: AiCategoryKey; label: string }[] = [
  { key: "all", label: "All (16)" },
  { key: "chat", label: "Chat & Input" },
  { key: "traces", label: "Traces & Tools" },
  { key: "planning", label: "Planning & Grounding" },
  { key: "artifacts", label: "Artifacts & Status" },
];

const PLAN_LABELS = [
  "Inspect current schema",
  "Generate migration SQL",
  "Run smoke checks",
] as const;

interface AiSpecimenProps {
  id: string;
  name: string;
  command: string;
  description: string;
  snippetKey: AiSnippetKey;
  class?: string;
  children?: JSXChild;
}

function AiSpecimen(props: AiSpecimenProps) {
  const codePanelId = `${props.id}-code`;
  const componentSlug = props.command.replace(/^npx liveviewjs add\s+/, "").trim();
  const docsUrl = `https://www.liveviewjs.com/docs/components/ai/${componentSlug}`;
  const rawCode = AI_COMPONENT_SNIPPETS[props.snippetKey];
  const highlightedHtml =
    getBundledTsxSources()[`__ai_snippet__:${props.snippetKey}`]?.highlightedHtml;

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
          <a
            href={docsUrl}
            target="_blank"
            rel="noopener noreferrer"
            class="inline-flex h-6 items-center rounded-md border border-border bg-background px-2 text-xs font-medium text-foreground no-underline transition hover:bg-accent"
          >
            Docs ↗
          </a>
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

interface AiComponentsContext {
  category: AiCategoryKey;
  darkPreview: boolean;
  draft: string;
  promptStreaming: boolean;
  lastSent: string | null;
  pickedSuggestion: string | null;
  messageActionNote: string | null;
  reasoningStreaming: boolean;
  toolDemoStatus: Extract<ToolStatus, "running" | "completed" | "error">;
  confirmationDemoState: ConfirmationState;
  planStepIndex: number;
  contextTokens: number;
  checkpointRestored: boolean;
  artifactRuns: number;
}

type AiComponentsEvents =
  | { type: "select-category"; category: AiCategoryKey }
  | { type: "toggle-theme" }
  | { type: "draft-change"; prompt?: string }
  | { type: "send-demo"; prompt?: string }
  | { type: "toggle-prompt-streaming" }
  | { type: "pick-suggestion"; prompt?: string }
  | { type: "message-action"; action: string }
  | { type: "toggle-reasoning-streaming" }
  | { type: "set-tool-status"; status: "running" | "completed" | "error" }
  | { type: "set-confirmation-state"; state: ConfirmationState }
  | { type: "advance-plan" }
  | { type: "reset-plan" }
  | { type: "set-context-tokens"; tokens: string | number }
  | { type: "restore-checkpoint" }
  | { type: "run-artifact" };

export const tsxAiComponentsLiveView = createLiveView<AiComponentsContext, AiComponentsEvents>({
  mount(socket) {
    socket.pageTitle("AI Agent Components");
    socket.assign({
      category: "all",
      darkPreview: false,
      draft: "",
      promptStreaming: false,
      lastSent: null,
      pickedSuggestion: null,
      messageActionNote: null,
      reasoningStreaming: false,
      toolDemoStatus: "completed",
      confirmationDemoState: "approval-requested",
      planStepIndex: 1,
      contextTokens: 82000,
      checkpointRestored: false,
      artifactRuns: 0,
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
      case "draft-change":
        socket.assign({ draft: event.prompt ?? "" });
        break;
      case "send-demo": {
        const text = (event.prompt ?? socket.context.draft).trim();
        if (!text) return;
        socket.assign({ lastSent: text, draft: "", promptStreaming: false });
        break;
      }
      case "toggle-prompt-streaming":
        socket.assign({ promptStreaming: !socket.context.promptStreaming });
        break;
      case "pick-suggestion":
        if (event.prompt) socket.assign({ pickedSuggestion: event.prompt });
        break;
      case "message-action":
        socket.assign({ messageActionNote: `Triggered "${event.action}" action.` });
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
      case "advance-plan":
        socket.assign({
          planStepIndex: Math.min(PLAN_LABELS.length, socket.context.planStepIndex + 1),
        });
        break;
      case "reset-plan":
        socket.assign({ planStepIndex: 0 });
        break;
      case "set-context-tokens": {
        const num = Number(event.tokens);
        if (Number.isFinite(num)) socket.assign({ contextTokens: num });
        break;
      }
      case "restore-checkpoint":
        socket.assign({ checkpointRestored: true });
        break;
      case "run-artifact":
        socket.assign({ artifactRuns: socket.context.artifactRuns + 1 });
        break;
    }
  },

  render(ctx) {
    const show = (cat: Exclude<AiCategoryKey, "all">) =>
      ctx.category === "all" || ctx.category === cat;

    const planStatuses: PlanStepStatus[] = PLAN_LABELS.map((_, idx) => {
      if (idx < ctx.planStepIndex) return "completed";
      if (idx === ctx.planStepIndex) return "in_progress";
      return "pending";
    });

    return (
      <section
        id="tsx-ai-components"
        class={
          ctx.darkPreview
            ? "dark mx-auto flex max-w-5xl flex-col gap-5 rounded-xl border border-border bg-background p-4 text-foreground sm:gap-6 sm:p-6"
            : "mx-auto flex max-w-5xl flex-col gap-5 rounded-xl border border-border bg-background p-4 text-foreground sm:gap-6 sm:p-6"
        }
      >
        <div class="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div class="flex flex-col gap-1">
            <h1 class="m-0 text-2xl font-bold tracking-tight text-foreground">
              AI Agent Components
            </h1>
            <p class="m-0 max-w-2xl text-sm text-muted-foreground">
              16 copy-into-your-app TSX primitives for chat threads, tool traces, approvals, plans,
              and artifacts. Looking for buttons, forms, or dialogs? See{" "}
              <Link navigate="/ui-components" class="text-primary underline underline-offset-4">
                Core UI Components
              </Link>{" "}
              or try the live{" "}
              <Link navigate="/showcase/agent-chat" class="text-primary underline underline-offset-4">
                Agent Chat
              </Link>
              .
            </p>
          </div>
          <Button size="sm" variant="outline" phx-click="toggle-theme" class="w-fit shrink-0">
            {ctx.darkPreview ? "Light theme" : "Dark theme"}
          </Button>
        </div>

        <div
          id="ai-components-install"
          class="flex flex-col gap-3 rounded-xl border border-border bg-muted/40 p-4 text-sm"
        >
          <div class="flex flex-wrap items-center justify-between gap-2">
            <h2 class="m-0 text-xs font-semibold tracking-wider text-muted-foreground uppercase">
              Install
            </h2>
            <div class="flex flex-wrap items-center gap-3">
              <a
                href="https://www.liveviewjs.com/docs/components/cli"
                target="_blank"
                rel="noopener noreferrer"
                class="text-xs font-medium text-primary underline underline-offset-4"
              >
                CLI Reference ↗
              </a>
              <a
                href="https://www.liveviewjs.com/docs/components"
                target="_blank"
                rel="noopener noreferrer"
                class="text-xs font-medium text-primary underline underline-offset-4"
              >
                Full component docs ↗
              </a>
            </div>
          </div>
          <div class="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <div class="flex flex-col gap-1">
              <span class="text-xs text-muted-foreground">All 16 AI &amp; Agent components</span>
              <code class="overflow-x-auto rounded-md border border-border bg-background px-2.5 py-1.5 font-mono text-xs text-foreground">
                npx liveviewjs add --ai
              </code>
            </div>
            <div class="flex flex-col gap-1">
              <span class="text-xs text-muted-foreground">Specific components (resolves deps + theme.css)</span>
              <code class="overflow-x-auto rounded-md border border-border bg-background px-2.5 py-1.5 font-mono text-xs text-foreground">
                npx liveviewjs add tool confirmation
              </code>
            </div>
          </div>
          <div class="flex flex-col gap-1">
            <span class="text-xs text-muted-foreground">
              Import the copied <code class="font-mono text-[11px] text-foreground">theme.css</code> in your Tailwind v4 stylesheet (requires <code class="font-mono text-[11px] text-foreground">liveviewjs &gt;= 1.3.0</code> &amp; Tailwind v4):
            </span>
            <code class="overflow-x-auto rounded-md border border-border bg-background px-2.5 py-1.5 font-mono text-xs text-foreground">
              @import "tailwindcss"; @import "./components/ui/theme.css";
            </code>
          </div>
        </div>

        <nav aria-label="AI component categories" class="flex flex-wrap items-center gap-1.5">
          {AI_CATEGORIES.map((cat) => (
            <Button
              size="xs"
              variant={ctx.category === cat.key ? "default" : "outline"}
              phx-click="select-category"
              phx-value-category={cat.key}
            >
              {cat.label}
            </Button>
          ))}
        </nav>

        <div class="grid grid-cols-1 gap-4 md:grid-cols-2">
          {show("chat") ? (
            <AiSpecimen
              id="specimen-conversation"
              name="Conversation"
              command="npx liveviewjs add conversation"
              description="Scrollable multi-turn thread shell"
              snippetKey="conversation"
            >
              <Conversation class="max-h-56">
                <ConversationContent class="gap-3 p-3.5">
                  <Message role="user">
                    <MessageContent>Summarize Q4 revenue anomalies</MessageContent>
                  </Message>
                  <Message role="assistant">
                    <MessageContent>
                      APAC dipped 6.8% QoQ while North America grew 18.4%.
                    </MessageContent>
                  </Message>
                </ConversationContent>
              </Conversation>
            </AiSpecimen>
          ) : null}

          {show("chat") ? (
            <AiSpecimen
              id="specimen-message"
              name="Message"
              command="npx liveviewjs add message"
              description="Role-aware turn wrapper with action toolbar"
              snippetKey="message"
            >
              <div class="flex flex-col gap-3">
                <Message role="user">
                  <MessageContent>Which queries need indexes?</MessageContent>
                </Message>
                <Message role="assistant">
                  <MessageContent>2 queries are doing full table scans.</MessageContent>
                  <MessageActions>
                    <MessageAction phx-click="message-action" phx-value-action="copy">
                      Copy
                    </MessageAction>
                    <MessageAction phx-click="message-action" phx-value-action="retry">
                      Retry
                    </MessageAction>
                  </MessageActions>
                </Message>
                {ctx.messageActionNote ? (
                  <p class="m-0 font-mono text-[11px] text-muted-foreground">
                    {ctx.messageActionNote}
                  </p>
                ) : null}
              </div>
            </AiSpecimen>
          ) : null}

          {show("chat") ? (
            <AiSpecimen
              id="specimen-prompt-input"
              name="PromptInput"
              command="npx liveviewjs add prompt-input"
              description="Multi-line composer with Send / Stop button"
              snippetKey="promptInput"
            >
              <div class="flex flex-col gap-2.5">
                <PromptInput phx-change="draft-change" phx-submit="send-demo">
                  <PromptInputTextarea
                    name="prompt"
                    value={ctx.draft}
                    placeholder="Ask anything..."
                  />
                  <PromptInputToolbar>
                    <Button
                      size="xs"
                      variant="ghost"
                      phx-click="toggle-prompt-streaming"
                    >
                      {ctx.promptStreaming ? "Mode: Streaming" : "Mode: Ready"}
                    </Button>
                    <PromptInputSubmit
                      status={ctx.promptStreaming ? "streaming" : "ready"}
                      stopEvent="toggle-prompt-streaming"
                    />
                  </PromptInputToolbar>
                </PromptInput>
                {ctx.lastSent ? (
                  <p class="m-0 font-mono text-[11px] text-muted-foreground">
                    Sent: {ctx.lastSent}
                  </p>
                ) : null}
              </div>
            </AiSpecimen>
          ) : null}

          {show("chat") ? (
            <AiSpecimen
              id="specimen-suggestion"
              name="Suggestion"
              command="npx liveviewjs add suggestion"
              description="Clickable quick-reply and follow-up chips"
              snippetKey="suggestion"
            >
              <div class="flex flex-col gap-2.5">
                <Suggestions>
                  <Suggestion prompt="Q4 revenue anomalies" phx-click="pick-suggestion" />
                  <Suggestion prompt="Audit slow SQLite queries" phx-click="pick-suggestion" />
                  <Suggestion prompt="Draft release notes" phx-click="pick-suggestion" />
                </Suggestions>
                <p class="m-0 font-mono text-[11px] text-muted-foreground">
                  Selected: {ctx.pickedSuggestion ?? "none"}
                </p>
              </div>
            </AiSpecimen>
          ) : null}

          {show("traces") ? (
            <AiSpecimen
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
            </AiSpecimen>
          ) : null}

          {show("traces") ? (
            <AiSpecimen
              id="specimen-code-block"
              name="CodeBlock"
              command="npx liveviewjs add code-block"
              description="Mobile-safe wrapped code and tool output container"
              snippetKey="codeBlock"
            >
              <CodeBlock language="sql" size="sm" variant="dark" wrap>
                {"SELECT region, COUNT(*) AS orders,\n       ROUND(SUM(revenue_cents) / 100.0, 2) AS revenue_usd\nFROM quarterly_metrics\nGROUP BY region;"}
              </CodeBlock>
            </AiSpecimen>
          ) : null}

          {show("traces") ? (
            <AiSpecimen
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
                    "Parsed request for Q4 regional anomalies.",
                    "Identified read-only quarterly_metrics table.",
                    "Prepared SQL query for approval gate.",
                  ]}
                  streaming={ctx.reasoningStreaming}
                />
                <Button size="xs" variant="outline" class="w-fit" phx-click="toggle-reasoning-streaming">
                  {ctx.reasoningStreaming ? "Finish Thinking" : "Simulate Streaming"}
                </Button>
              </div>
            </AiSpecimen>
          ) : null}

          {show("traces") ? (
            <AiSpecimen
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
            </AiSpecimen>
          ) : null}

          {show("traces") ? (
            <AiSpecimen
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
            </AiSpecimen>
          ) : null}

          {show("planning") ? (
            <AiSpecimen
              id="specimen-plan"
              name="Plan"
              command="npx liveviewjs add plan"
              description="Structured multi-step agent plan card"
              snippetKey="plan"
            >
              <div class="flex flex-col gap-3">
                <Plan>
                  <PlanHeader>
                    <h3 class="m-0 text-sm font-semibold text-foreground">Rollout plan</h3>
                    <PlanDescription>
                      {ctx.planStepIndex} / {PLAN_LABELS.length} complete
                    </PlanDescription>
                  </PlanHeader>
                  {PLAN_LABELS.map((title, idx) => (
                    <PlanStep status={planStatuses[idx]} title={title} />
                  ))}
                </Plan>
                <div class="flex flex-wrap items-center gap-1.5">
                  <Button size="xs" variant="outline" phx-click="advance-plan">
                    Advance Step
                  </Button>
                  <Button size="xs" variant="ghost" phx-click="reset-plan">
                    Reset
                  </Button>
                </div>
              </div>
            </AiSpecimen>
          ) : null}

          {show("planning") ? (
            <AiSpecimen
              id="specimen-queue"
              name="Queue"
              command="npx liveviewjs add queue"
              description="Collapsible pending and completed background tasks"
              snippetKey="queue"
            >
              <Queue>
                <QueueSection id="demo-queue-active" title="Queued" count={2} defaultOpen>
                  <QueueItem status="running" title="Indexing docs" description="running" />
                  <QueueItem status="pending" title="Checking links" description="next" />
                </QueueSection>
                <QueueSection id="demo-queue-done" title="Completed" count={1}>
                  <QueueItem status="completed" title="Parsed routes" />
                </QueueSection>
              </Queue>
            </AiSpecimen>
          ) : null}

          {show("planning") ? (
            <AiSpecimen
              id="specimen-sources"
              name="Sources"
              command="npx liveviewjs add sources"
              description="Collapsible grounding and citation links"
              snippetKey="sources"
            >
              <Sources id="demo-sources" count={2} defaultOpen>
                <SourceItem
                  title="Routing & Layouts"
                  href="https://www.liveviewjs.com/docs/webserver-integration/routing-and-layouts"
                  domain="liveviewjs.com"
                />
                <SourceItem
                  title="JS Commands"
                  href="https://www.liveviewjs.com/docs/js-commands/overview"
                  domain="liveviewjs.com"
                />
              </Sources>
            </AiSpecimen>
          ) : null}

          {show("planning") ? (
            <AiSpecimen
              id="specimen-context"
              name="Context"
              command="npx liveviewjs add context"
              description="Token usage meter with collapsible breakdown"
              snippetKey="context"
            >
              <div class="flex flex-col gap-3">
                <Context
                  id="demo-context"
                  usedTokens={ctx.contextTokens}
                  maxTokens={128000}
                  inputTokens={Math.round(ctx.contextTokens * 0.8)}
                  outputTokens={Math.round(ctx.contextTokens * 0.2)}
                  cachedTokens={12000}
                />
                <div class="flex flex-wrap items-center gap-1.5">
                  <Button size="xs" variant="outline" phx-click="set-context-tokens" phx-value-tokens="32000">
                    25%
                  </Button>
                  <Button size="xs" variant="outline" phx-click="set-context-tokens" phx-value-tokens="105000">
                    82%
                  </Button>
                  <Button size="xs" variant="outline" phx-click="set-context-tokens" phx-value-tokens="123000">
                    96%
                  </Button>
                </div>
              </div>
            </AiSpecimen>
          ) : null}

          {show("artifacts") ? (
            <AiSpecimen
              id="specimen-checkpoint"
              name="Checkpoint"
              command="npx liveviewjs add checkpoint"
              description="Timeline snapshot divider with restore button"
              snippetKey="checkpoint"
            >
              <div class="flex flex-col gap-2.5">
                <Checkpoint
                  label="Before schema migration"
                  timestamp="14:02"
                  restoreEvent="restore-checkpoint"
                />
                {ctx.checkpointRestored ? (
                  <p class="m-0 font-mono text-[11px] text-emerald-700 dark:text-emerald-400">
                    Checkpoint restored.
                  </p>
                ) : null}
              </div>
            </AiSpecimen>
          ) : null}

          {show("artifacts") ? (
            <AiSpecimen
              id="specimen-shimmer"
              name="Shimmer"
              command="npx liveviewjs add shimmer"
              description="Zero-JS animated shimmer text for active states"
              snippetKey="shimmer"
            >
              <div class="flex flex-col gap-2">
                <Shimmer>Searching documentation...</Shimmer>
                <Shimmer>Synthesizing findings from 4 regions...</Shimmer>
              </div>
            </AiSpecimen>
          ) : null}

          {show("artifacts") ? (
            <AiSpecimen
              id="specimen-artifact"
              name="Artifact"
              command="npx liveviewjs add artifact"
              description="Framed output card with header actions"
              snippetKey="artifact"
              class="md:col-span-2"
            >
              <Artifact>
                <ArtifactHeader>
                  <div class="min-w-0">
                    <ArtifactTitle>revenue_q4.sql</ArtifactTitle>
                    <ArtifactDescription>Read-only aggregation query</ArtifactDescription>
                  </div>
                  <ArtifactActions>
                    <Button size="xs" variant="outline" phx-click="run-artifact">
                      {ctx.artifactRuns > 0 ? `Run (${ctx.artifactRuns})` : "Run"}
                    </Button>
                  </ArtifactActions>
                </ArtifactHeader>
                <ArtifactContent>
                  <CodeBlock language="sql" size="sm" variant="dark" wrap>
                    {"SELECT region, SUM(revenue_cents) / 100.0 AS usd\nFROM quarterly_metrics\nGROUP BY region\nORDER BY usd DESC;"}
                  </CodeBlock>
                </ArtifactContent>
              </Artifact>
            </AiSpecimen>
          ) : null}
        </div>
      </section>
    );
  },
});
