import {
  AnyLiveContext,
  AnyLiveEvent,
  AnyLiveInfo,
  FileSystemAdaptor,
  Info,
  LayoutComponent,
  LiveContext,
  LiveEvent,
  LiveInfo,
  LiveView,
  LiveViewModuleRouter,
  LiveViewRouterInput,
  matchRoute,
  MemoryFileSystemAdaptor,
  MODULE_ROUTER_SYMBOL,
  Parts,
  Phx,
  PubSub,
  resolveCascadingLayout,
  SessionData,
  SessionFlashAdaptor,
  SingleProcessPubSub,
  StaticAssetManifest,
  WsAdaptor,
  WsCloseListener,
  WsHandler,
  WsMsgListener,
} from "../server";
import { WebHmacSerDe } from "../web";
import { PhoenixClientTree } from "./clientTree";
import {
  extractText,
  HtmlElementNode,
  parseHtml,
  querySelectorAllNodes,
  querySelectorNode,
  TestElement,
  wrapElement,
} from "./selector";

const DEFAULT_BASE_URL = "http://localhost";
const DEFAULT_SIGNING_SECRET = "liveviewjs-test-signing-secret-0123456789abcdef";
const DEFAULT_CSRF_TOKEN = "liveviewjs-test-csrf-token";
const textEncoder = new TextEncoder();

function utf8ByteLength(value: string): number {
  return textEncoder.encode(value).byteLength;
}

/**
 * Configuration options for {@link mountTestLiveView}.
 */
export interface MountTestLiveViewOptions {
  /** Initial URL or pathname (e.g. `"/counter?step=2"` or `"http://localhost:3000/counter"`). Defaults to `"http://localhost/"`. */
  url?: string | URL;
  /** Initial session data merged with `_csrf_token` and optional `flash`. */
  session?: SessionData;
  /** Additional connect params sent in `phx_join`'s `payload.params` (accessible via `getConnectParams(socket)`). */
  params?: Record<string, unknown>;
  /** Custom PubSub instance (defaults to an isolated `SingleProcessPubSub`). */
  pubSub?: PubSub;
  /** HMAC signing secret used by `WebHmacSerDe` for session & flash tokens. */
  signingSecret?: string;
  /** CSRF token embedded in session and join params. */
  csrfToken?: string;
  /** Static asset manifest for testing `staticChanged(socket)`. */
  staticManifest?: StaticAssetManifest;
  /** Initial flash messages (e.g. `{ info: "Welcome" }`). */
  flash?: Record<string, string>;
  /** Custom `FileSystemAdaptor` (defaults to `MemoryFileSystemAdaptor`). */
  fileSystemAdaptor?: FileSystemAdaptor;
  /** Optional cascading layout components wrapping the mounted LiveView. */
  layouts?: LayoutComponent[];
  /** Optional router enabling multi-route `followRedirect()` and route parameter extraction. */
  router?: LiveViewRouterInput;
}

/**
 * Recorded incremental wire diff emitted by `WsHandler` since mount.
 */
export interface WireDiffRecord {
  /** Raw Phoenix LiveView 1.2.x incremental diff object (`Parts`). */
  readonly diff: Parts;
  /** UTF-8 byte length of `JSON.stringify(diff)`. */
  readonly bytes: number;
  /** UTF-8 byte length of the full serialized Phoenix WebSocket tuple frame. */
  readonly frameBytes: number;
  /** Whether the diff arrived via a client-triggered `"phx_reply"` or a server-pushed `"diff"` frame. */
  readonly source: "phx_reply" | "diff";
}

/**
 * Recorded server-to-client `socket.pushEvent(...)` event.
 */
export interface PushedClientEvent {
  readonly event: string;
  readonly payload: Record<string, unknown>;
}

/**
 * Pending navigation produced by `socket.pushRedirect` / `socket.pushNavigate` / `redirect`.
 */
export interface PendingRedirect {
  readonly kind: "live_redirect" | "redirect";
  readonly to: string;
  readonly replace: boolean;
  readonly flashToken?: string;
}

/**
 * Result returned by {@link TestLiveViewHandle.followRedirect}.
 */
export interface FollowRedirectResult {
  readonly kind: "live_redirect" | "redirect";
  readonly to: string;
  readonly url: URL;
  readonly replace: boolean;
  /** Mounted target handle when a `router` option was supplied and matched `url.pathname`. */
  readonly view?: TestLiveViewHandle;
}

/**
 * Options for {@link TestLiveViewHandle.flush}.
 */
export interface FlushOptions {
  /** Wait an explicit number of milliseconds before draining pending frames. */
  waitMs?: number;
  /** Poll until predicate returns `true` (default timeout: `2000` ms). */
  until?: () => boolean;
  /** Maximum milliseconds to wait when `until` is provided. */
  timeoutMs?: number;
}

/**
 * In-memory handle for interacting with and inspecting a LiveView mounted through `WsHandler`.
 */
export interface TestLiveViewHandle {
  /**
   * Simulates clicking an element matching `selector`. Reads `phx-click` (including encoded `JS` commands),
   * `phx-target` (`cid` or CSS selector), and `phx-value-*` attributes, merging optional `value` overrides.
   */
  click(selector: string, value?: Record<string, unknown>): Promise<void>;

  /**
   * Simulates a `phx-change` form/input update on `selector` (either the `<form>` or an input inside it).
   * Encodes nested objects to Plug/Phoenix bracket notation and tracks untouched `_unused_*` fields.
   */
  change(selector: string, formData: Record<string, unknown> | string): Promise<void>;

  /**
   * Simulates a `phx-submit` form submission on `selector` (either the `<form>` or an element inside it).
   * Omits `_unused_*` markers so all validation errors become visible, matching Phoenix 1.2.x.
   */
  submit(selector: string, formData?: Record<string, unknown>): Promise<void>;

  /**
   * Simulates a client-initiated `live_patch` navigation to `url` (relative or absolute).
   */
  patch(url: string | URL): Promise<void>;

  /**
   * Simulates a client hook calling `this.pushEvent` or `this.pushEventTo` (when `target` is a numeric
   * `cid` or a CSS selector inside a stateful `LiveComponent`). Returns any `socket.reply(...)` payload (`diff.r`).
   */
  pushHook(
    event: string,
    payload?: Record<string, unknown>,
    target?: string | number
  ): Promise<Record<string, unknown> | undefined>;

  /**
   * Dispatches an internal info message directly to the mounted LiveView's `handleInfo` callback.
   */
  sendInfo(info: Info<AnyLiveInfo>): Promise<void>;

  /**
   * Drains pending asynchronous work (`assignAsync`, `startAsync`, PubSub broadcasts, queued `sendInfo`).
   */
  flush(options?: number | FlushOptions): Promise<void>;

  /**
   * Follows a pending `live_redirect` or `redirect` emitted by the last action.
   * Returns destination metadata and, when a `router` matched the destination, closes the old
   * view and mounts the target view (preserving transferred flash tokens).
   */
  followRedirect(): Promise<FollowRedirectResult>;

  /**
   * Cleanly sends `phx_leave` and shuts down heartbeat timers, async tasks, and PubSub subscriptions.
   * Safe to call multiple times.
   */
  close(): Promise<void>;

  /** Returns the current full client HTML reconstructed from real `WsHandler` wire diffs. */
  html(): string;

  /** Returns decoded text content of the first element matching `selector`, or the entire view if omitted. */
  text(selector?: string): string;

  /** Returns `true` if at least one element matches `selector`. */
  hasElement(selector: string): boolean;

  /** Returns the first element matching `selector` (throws a descriptive error if not found). */
  element(selector: string): TestElement;

  /** Returns all elements matching `selector` in document order. */
  elements(selector: string): TestElement[];

  /** Returns all incremental wire diffs emitted since mount (excluding initial join `rendered`). */
  diffs(): readonly WireDiffRecord[];

  /** Returns the most recent incremental wire diff emitted since mount, if any. */
  lastDiff(): WireDiffRecord | undefined;

  /** Returns the current active URL of the LiveView. */
  location(): URL;

  /** Returns the latest page title set via `socket.pageTitle(...)`, or `undefined`. */
  title(): string | undefined;

  /** Returns all server-to-client push events (`socket.pushEvent(...)`) received since mount. */
  pushEvents(): readonly PushedClientEvent[];

  /** Returns pending redirect metadata if the last action triggered a redirect, or `undefined`. */
  pendingRedirect(): PendingRedirect | undefined;
}

// ============================================================================
// Internal helpers
// ============================================================================

class InMemoryWsAdaptor implements WsAdaptor {
  private closed = false;
  private msgListeners: WsMsgListener[] = [];
  private closeListeners: WsCloseListener[] = [];

  constructor(private readonly onServerFrame: (raw: string) => void) {}

  send(message: string, errorHandler?: (err: unknown) => void): void {
    if (this.closed) return;
    try {
      this.onServerFrame(message);
    } catch (err) {
      errorHandler?.(err);
    }
  }

  subscribeToMessages(msgListener: WsMsgListener): void {
    this.msgListeners.push(msgListener);
  }

  subscribeToClose(closeListener: WsCloseListener): void {
    this.closeListeners.push(closeListener);
  }

  isClosed(): boolean {
    return this.closed;
  }

  markClosedSilently(): void {
    this.closed = true;
  }
}

interface InternalMountExtras {
  joinAsRedirect?: boolean;
  flashToken?: string;
}

function resolveUrl(input: string | URL | undefined, base: string | URL = DEFAULT_BASE_URL): URL {
  if (input === undefined) return new URL("/", base);
  if (input instanceof URL) return new URL(input.toString());
  return new URL(input, base);
}

function buildTestRouter(
  view: LiveView<any, any, any, any>,
  initialPathname: string,
  options?: MountTestLiveViewOptions
): LiveViewModuleRouter {
  const extraLayouts = options?.layouts ?? [];
  const providedRouter = options?.router;

  return {
    [MODULE_ROUTER_SYMBOL]: true,
    routes: [],
    match(pathname: string) {
      if (providedRouter) {
        const matched = matchRoute(providedRouter, pathname);
        if (matched) {
          const [matchedView, matchResult] = matched;
          if (extraLayouts.length > 0) {
            return [
              matchedView,
              {
                ...matchResult,
                layouts: [...extraLayouts, ...(matchResult.layouts ?? [])],
              },
            ];
          }
          return matched;
        }
        if (pathname !== initialPathname) {
          return undefined;
        }
      }
      return [
        view,
        {
          path: pathname,
          index: 0,
          params: {},
          pattern: initialPathname,
          layouts: resolveCascadingLayout(extraLayouts, view.layout),
        },
      ];
    },
  };
}

type ParsedPhxAction =
  | { kind: "push"; event: string; value?: Record<string, unknown>; target?: string | number }
  | { kind: "patch"; href: string; replace?: boolean }
  | { kind: "navigate"; href: string; replace?: boolean };

function parsePhxActions(raw: string): ParsedPhxAction[] {
  const trimmed = raw.trim();
  if (trimmed.startsWith("[")) {
    try {
      const parsed = JSON.parse(trimmed);
      if (Array.isArray(parsed)) {
        const actions: ParsedPhxAction[] = [];
        for (const op of parsed) {
          if (!Array.isArray(op) || typeof op[0] !== "string") continue;
          const [kind, args] = op as [string, Record<string, unknown> | undefined];
          if (kind === "push" && args && typeof args.event === "string") {
            actions.push({
              kind: "push",
              event: args.event,
              value:
                args.value && typeof args.value === "object" && !Array.isArray(args.value)
                  ? (args.value as Record<string, unknown>)
                  : undefined,
              target:
                typeof args.target === "string" || typeof args.target === "number"
                  ? args.target
                  : undefined,
            });
          } else if (kind === "patch" && args && typeof args.href === "string") {
            actions.push({ kind: "patch", href: args.href, replace: Boolean(args.replace) });
          } else if (kind === "navigate" && args && typeof args.href === "string") {
            actions.push({ kind: "navigate", href: args.href, replace: Boolean(args.replace) });
          }
        }
        if (actions.length > 0) return actions;
      }
    } catch {
      // Fall through and treat as plain event name
    }
  }
  return [{ kind: "push", event: raw }];
}

function resolveTargetCid(
  root: HtmlElementNode,
  target: string | number | undefined
): number | undefined {
  if (target === undefined || target === "") return undefined;
  if (typeof target === "number") return target;
  const trimmed = target.trim();
  if (/^\d+$/.test(trimmed)) {
    return Number.parseInt(trimmed, 10);
  }
  const matched = querySelectorNode(root, trimmed);
  if (!matched) {
    throw new Error(`Could not resolve phx-target "${target}": no element matched selector`);
  }
  let cur: HtmlElementNode | null = matched;
  while (cur) {
    if (Object.prototype.hasOwnProperty.call(cur.attrs, "data-phx-component")) {
      const cid = Number.parseInt(cur.attrs["data-phx-component"], 10);
      if (Number.isFinite(cid)) return cid;
    }
    cur = cur.parent;
  }
  throw new Error(
    `Element matching phx-target "${target}" is not inside a stateful LiveComponent (missing data-phx-component)`
  );
}

function findEnclosingForm(node: HtmlElementNode): HtmlElementNode | null {
  let cur: HtmlElementNode | null = node;
  while (cur && cur.tag !== "#root") {
    if (cur.tag === "form") return cur;
    cur = cur.parent;
  }
  return null;
}

interface DomFormField {
  name: string;
  value: string;
  userEditable: boolean;
}

function collectFormFields(formNode: HtmlElementNode): DomFormField[] {
  const fields: DomFormField[] = [];
  const visit = (node: HtmlElementNode) => {
    for (const child of node.children) {
      if (child.kind !== "element") continue;
      if (child.tag === "input") {
        const name = child.attrs.name;
        if (name && !Object.prototype.hasOwnProperty.call(child.attrs, "disabled")) {
          const type = (child.attrs.type ?? "text").toLowerCase();
          if (type === "submit" || type === "button" || type === "reset" || type === "image") {
            // Skip non-submitting button inputs
          } else if (type === "checkbox" || type === "radio") {
            const checked = Object.prototype.hasOwnProperty.call(child.attrs, "checked");
            if (checked) {
              fields.push({ name, value: child.attrs.value ?? "on", userEditable: true });
            } else if (type === "checkbox") {
              // Track unchecked checkbox presence for unused detection only if no prior hidden input
            }
          } else {
            const userEditable = type !== "hidden" && !name.startsWith("_");
            fields.push({ name, value: child.attrs.value ?? "", userEditable });
          }
        }
      } else if (child.tag === "textarea") {
        const name = child.attrs.name;
        if (name && !Object.prototype.hasOwnProperty.call(child.attrs, "disabled")) {
          fields.push({ name, value: extractText(child), userEditable: !name.startsWith("_") });
        }
      } else if (child.tag === "select") {
        const name = child.attrs.name;
        if (name && !Object.prototype.hasOwnProperty.call(child.attrs, "disabled")) {
          const options = querySelectorAllNodes(child, "option");
          const selected = options.find((opt) =>
            Object.prototype.hasOwnProperty.call(opt.attrs, "selected")
          );
          const chosen = selected ?? options[0];
          const val = chosen ? (chosen.attrs.value ?? extractText(chosen)) : "";
          fields.push({ name, value: val, userEditable: !name.startsWith("_") });
        }
      }
      visit(child);
    }
  };
  visit(formNode);
  return fields;
}

function flattenFormData(
  value: unknown,
  prefix: string = "",
  out: Array<[string, string]> = []
): Array<[string, string]> {
  if (value === undefined) return out;
  if (value === null) {
    if (prefix) out.push([prefix, ""]);
    return out;
  }
  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i++) {
      const item = value[i];
      if (item !== null && typeof item === "object") {
        flattenFormData(item, `${prefix}[${i}]`, out);
      } else if (item !== undefined) {
        out.push([`${prefix}[]`, item === null ? "" : String(item)]);
      }
    }
    return out;
  }
  if (typeof value === "object") {
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      const nextKey = prefix ? `${prefix}[${k}]` : k;
      flattenFormData(v, nextKey, out);
    }
    return out;
  }
  if (prefix) {
    out.push([prefix, String(value)]);
  }
  return out;
}

function toUnusedFieldKey(fieldName: string): string | null {
  if (fieldName.endsWith("[]")) return null;
  const lastOpen = fieldName.lastIndexOf("[");
  const lastClose = fieldName.lastIndexOf("]");
  if (lastOpen !== -1 && lastClose === fieldName.length - 1 && lastClose > lastOpen + 1) {
    const leaf = fieldName.slice(lastOpen + 1, lastClose);
    if (leaf.startsWith("_unused_")) return fieldName;
    return `${fieldName.slice(0, lastOpen)}[_unused_${leaf}]`;
  }
  return fieldName.startsWith("_unused_") ? fieldName : `_unused_${fieldName}`;
}

function isInternalFormKey(key: string): boolean {
  if (key === "_target" || key === "_csrf_token" || key.startsWith("_unused_")) {
    return true;
  }
  const lastOpen = key.lastIndexOf("[");
  const lastClose = key.lastIndexOf("]");
  if (lastOpen !== -1 && lastClose === key.length - 1) {
    const leaf = key.slice(lastOpen + 1, lastClose);
    if (leaf.startsWith("_unused_")) return true;
  }
  return false;
}

function formTrackingKey(formNode: HtmlElementNode): string {
  return (
    formNode.attrs.id ??
    `${formNode.attrs["phx-change"] ?? ""}|${formNode.attrs["phx-submit"] ?? ""}|${formNode.attrs["phx-target"] ?? ""}`
  );
}

function snippetOf(html: string): string {
  return html.length > 240 ? `${html.slice(0, 240)}...` : html;
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function mountInternal<
  TContext extends LiveContext = AnyLiveContext,
  TEvents extends LiveEvent = AnyLiveEvent,
  TInfos extends LiveInfo = AnyLiveInfo
>(
  view: LiveView<TContext, TEvents, TInfos, any>,
  options: MountTestLiveViewOptions = {},
  extras: InternalMountExtras = {}
): Promise<TestLiveViewHandle> {
  const signingSecret = options.signingSecret ?? DEFAULT_SIGNING_SECRET;
  const csrfToken = options.csrfToken ?? DEFAULT_CSRF_TOKEN;
  const serDe = new WebHmacSerDe(signingSecret);
  const pubSub = options.pubSub ?? new SingleProcessPubSub({ isolated: true });
  const fileSysAdaptor = options.fileSystemAdaptor ?? new MemoryFileSystemAdaptor();
  const flashAdaptor = new SessionFlashAdaptor();

  let currentUrl = resolveUrl(options.url);
  const router = buildTestRouter(view, currentUrl.pathname, options);

  const tree = new PhoenixClientTree();
  const diffLog: WireDiffRecord[] = [];
  const pushedEvents: PushedClientEvent[] = [];
  const touchedFieldsByForm = new Map<string, Set<string>>();

  let currentTitle: string | undefined;
  let currentRedirect: PendingRedirect | undefined;
  let frameCounter = 0;
  let closed = false;
  let nextRef = 1;
  const joinRef = "1";
  const topic = `lv:phx-test-${Math.random().toString(36).slice(2, 10)}`;

  interface PendingReplyWaiter {
    resolve: (reply: { status: string; response: Record<string, unknown> }) => void;
    reject: (err: Error) => void;
  }
  const pendingReplies = new Map<string, PendingReplyWaiter>();
  let lastProtocolError: Error | undefined;

  const extractMetaFromParts = (parts: Parts) => {
    if (typeof parts.t === "string") {
      currentTitle = parts.t;
    }
    if (Array.isArray(parts.e)) {
      for (const entry of parts.e) {
        if (Array.isArray(entry) && typeof entry[0] === "string") {
          const payload =
            entry[1] && typeof entry[1] === "object" && !Array.isArray(entry[1])
              ? (entry[1] as Record<string, unknown>)
              : {};
          pushedEvents.push({ event: entry[0], payload });
        }
      }
    }
  };

  const onServerFrame = (raw: string) => {
    frameCounter++;
    const frameBytes = utf8ByteLength(raw);
    const parsed = JSON.parse(raw) as [
      string | null,
      string | null,
      string,
      string,
      Record<string, unknown>,
    ];
    const [, msgRef, , event, payload] = parsed;

    if (event === "phx_reply") {
      const status = String(payload?.status ?? "ok");
      const response =
        payload?.response && typeof payload.response === "object"
          ? (payload.response as Record<string, unknown>)
          : {};

      if (status === "ok") {
        if (response.rendered && typeof response.rendered === "object") {
          const rendered = response.rendered as Parts;
          tree.applyInitial(rendered);
          extractMetaFromParts(rendered);
        }
        if (response.diff && typeof response.diff === "object") {
          const diff = response.diff as Parts;
          tree.applyDiff(diff);
          extractMetaFromParts(diff);
          diffLog.push({
            diff,
            bytes: utf8ByteLength(JSON.stringify(diff)),
            frameBytes,
            source: "phx_reply",
          });
        }
        if (response.live_redirect && typeof response.live_redirect === "object") {
          const lr = response.live_redirect as { to: string; kind?: string; flash?: string };
          currentRedirect = {
            kind: "live_redirect",
            to: lr.to,
            replace: lr.kind === "replace",
            ...(lr.flash ? { flashToken: lr.flash } : {}),
          };
        }
        if (response.redirect && typeof response.redirect === "object") {
          const red = response.redirect as { to: string; flash?: string };
          currentRedirect = {
            kind: "redirect",
            to: red.to,
            replace: false,
            ...(red.flash ? { flashToken: red.flash } : {}),
          };
        }
      }

      if (msgRef !== null) {
        const waiter = pendingReplies.get(msgRef);
        if (waiter) {
          pendingReplies.delete(msgRef);
          if (status === "error") {
            const reason =
              typeof response.reason === "string" ? response.reason : JSON.stringify(response);
            waiter.reject(new Error(`LiveView server returned error reply: ${reason}`));
          } else {
            waiter.resolve({ status, response });
          }
        }
      }
      return;
    }

    if (event === "diff") {
      const diff = (payload ?? {}) as Parts;
      tree.applyDiff(diff);
      extractMetaFromParts(diff);
      diffLog.push({
        diff,
        bytes: utf8ByteLength(JSON.stringify(diff)),
        frameBytes,
        source: "diff",
      });
      return;
    }

    if (event === "live_patch") {
      const to = typeof payload?.to === "string" ? payload.to : "";
      if (to) {
        currentUrl = new URL(to, currentUrl);
      }
      return;
    }

    if (event === "live_redirect") {
      const to = typeof payload?.to === "string" ? payload.to : "";
      currentRedirect = {
        kind: "live_redirect",
        to,
        replace: payload?.kind === "replace",
        ...(typeof payload?.flash === "string" ? { flashToken: payload.flash } : {}),
      };
      return;
    }

    if (event === "redirect") {
      const to = typeof payload?.to === "string" ? payload.to : "";
      currentRedirect = {
        kind: "redirect",
        to,
        replace: false,
        ...(typeof payload?.flash === "string" ? { flashToken: payload.flash } : {}),
      };
      return;
    }

    if (event === "phx_error") {
      lastProtocolError = new Error(`LiveView emitted phx_error on topic "${topic}"`);
    }
  };

  const ws = new InMemoryWsAdaptor(onServerFrame);
  const handler = new WsHandler(ws, {
    router,
    fileSysAdaptor,
    serDe,
    flashAdaptor,
    pubSub,
    staticManifest: options.staticManifest,
    onError: (err) => {
      lastProtocolError = err instanceof Error ? err : new Error(String(err));
    },
  });

  const assertOpen = () => {
    if (closed) {
      throw new Error("Cannot perform action on a closed TestLiveViewHandle");
    }
  };

  const sendAndAwaitReply = async (
    event: string,
    payload: unknown
  ): Promise<{ status: string; response: Record<string, unknown> }> => {
    const ref = String(nextRef++);
    let resolveFn!: (res: { status: string; response: Record<string, unknown> }) => void;
    let rejectFn!: (err: Error) => void;
    const replyPromise = new Promise<{ status: string; response: Record<string, unknown> }>(
      (resolve, reject) => {
        resolveFn = resolve;
        rejectFn = reject;
      }
    );
    pendingReplies.set(ref, { resolve: resolveFn, reject: rejectFn });

    lastProtocolError = undefined;
    await handler.handleMsg([joinRef, ref, topic, event, payload] as Phx.Msg);

    if (pendingReplies.has(ref)) {
      pendingReplies.delete(ref);
      if (lastProtocolError) {
        const err = lastProtocolError;
        lastProtocolError = undefined;
        throw err;
      }
      throw new Error(`No phx_reply received for "${event}" (ref=${ref})`);
    }
    return await replyPromise;
  };

  const drainMicrotasksAndTicks = async () => {
    let safety = 0;
    while (safety < 20) {
      const before = frameCounter;
      await Promise.resolve();
      await Promise.resolve();
      await delay(0);
      if (frameCounter === before) {
        break;
      }
      safety++;
    }
  };

  // Perform initial phx_join
  const initialSession: SessionData = {
    ...(options.session ?? {}),
    _csrf_token: csrfToken,
    ...(options.flash ? { __flash: { ...options.flash } } : {}),
  };
  const sessionToken = await serDe.serialize(initialSession);
  const joinPayload: Record<string, unknown> = {
    ...(extras.joinAsRedirect
      ? { redirect: currentUrl.toString() }
      : { url: currentUrl.toString() }),
    params: {
      _csrf_token: csrfToken,
      _mounts: 0,
      ...(options.params ?? {}),
    },
    session: sessionToken,
    static: "",
    ...(extras.flashToken ? { flash: extras.flashToken } : {}),
  };

  await sendAndAwaitReply("phx_join", joinPayload);

  const getRoot = (): HtmlElementNode => parseHtml(tree.toHtml());

  const findRequiredNode = (selector: string): HtmlElementNode => {
    const root = getRoot();
    const node = querySelectorNode(root, selector);
    if (!node) {
      throw new Error(
        `No element matched selector "${selector}" in current HTML:\n${snippetOf(tree.toHtml())}`
      );
    }
    return node;
  };

  const handle: TestLiveViewHandle = {
    async click(selector: string, value?: Record<string, unknown>): Promise<void> {
      assertOpen();
      const root = getRoot();
      const node = querySelectorNode(root, selector);
      if (!node) {
        throw new Error(
          `click("${selector}") failed: no matching element in current HTML:\n${snippetOf(tree.toHtml())}`
        );
      }
      const rawClick = node.attrs["phx-click"];
      if (!rawClick) {
        throw new Error(`Element matching "${selector}" (<${node.tag}>) has no phx-click attribute`);
      }

      const phxValues: Record<string, unknown> = {};
      if (Object.prototype.hasOwnProperty.call(node.attrs, "value")) {
        phxValues.value = node.attrs.value;
      }
      for (const [attrName, attrVal] of Object.entries(node.attrs)) {
        if (attrName.startsWith("phx-value-")) {
          phxValues[attrName.slice("phx-value-".length)] = attrVal;
        }
      }

      currentRedirect = undefined;
      const actions = parsePhxActions(rawClick);
      for (const action of actions) {
        if (action.kind === "push") {
          const mergedValue: Record<string, unknown> = {
            ...phxValues,
            ...(action.value ?? {}),
            ...(value ?? {}),
          };
          const targetAttr = action.target ?? node.attrs["phx-target"];
          const cid = resolveTargetCid(root, targetAttr);
          await sendAndAwaitReply("event", {
            type: "click",
            event: action.event,
            value: mergedValue,
            ...(cid !== undefined ? { cid } : {}),
          });
        } else if (action.kind === "patch") {
          await handle.patch(action.href);
        } else if (action.kind === "navigate") {
          currentRedirect = {
            kind: "live_redirect",
            to: action.href,
            replace: Boolean(action.replace),
          };
        }
      }
    },

    async change(selector: string, formData: Record<string, unknown> | string): Promise<void> {
      assertOpen();
      const root = getRoot();
      const matched = querySelectorNode(root, selector);
      if (!matched) {
        throw new Error(
          `change("${selector}") failed: no matching element in current HTML:\n${snippetOf(tree.toHtml())}`
        );
      }

      const formNode = findEnclosingForm(matched);
      const eventSource = matched.attrs["phx-change"]
        ? matched
        : formNode && formNode.attrs["phx-change"]
          ? formNode
          : null;

      if (!eventSource) {
        throw new Error(
          `Element matching "${selector}" and its enclosing <form> have no phx-change attribute`
        );
      }

      const actions = parsePhxActions(eventSource.attrs["phx-change"]);
      const pushAction = actions.find((a) => a.kind === "push");
      if (!pushAction || pushAction.kind !== "push") {
        throw new Error(`phx-change on "${selector}" does not contain a push event`);
      }

      let normalizedInput: Record<string, unknown>;
      if (typeof formData === "string") {
        const inputName = matched.attrs.name;
        if (!inputName) {
          throw new Error(
            `change("${selector}", string) requires the matched element to have a "name" attribute`
          );
        }
        normalizedInput = { [inputName]: formData };
      } else {
        normalizedInput = formData;
      }

      const overrideEntries = flattenFormData(normalizedInput);
      const overrideKeySet = new Set(overrideEntries.map(([k]) => k));
      const scopeNode = formNode ?? matched;
      const trackKey = formTrackingKey(scopeNode);
      let touched = touchedFieldsByForm.get(trackKey);
      if (!touched) {
        touched = new Set<string>();
        touchedFieldsByForm.set(trackKey, touched);
      }

      const nonInternalOverrideKeys: string[] = [];
      for (const [k] of overrideEntries) {
        if (!isInternalFormKey(k)) {
          touched.add(k);
          nonInternalOverrideKeys.push(k);
        }
      }

      const domFields = formNode ? collectFormFields(formNode) : [];
      const params = new URLSearchParams();

      for (const field of domFields) {
        if (!overrideKeySet.has(field.name)) {
          params.append(field.name, field.value);
        }
        if (field.userEditable && !touched.has(field.name)) {
          const unusedKey = toUnusedFieldKey(field.name);
          if (unusedKey && !overrideKeySet.has(unusedKey)) {
            params.append(unusedKey, "");
          }
        }
      }

      for (const [k, v] of overrideEntries) {
        params.append(k, v);
      }

      if (!overrideKeySet.has("_target")) {
        if (matched !== formNode && matched.attrs.name) {
          params.append("_target", matched.attrs.name);
        } else if (nonInternalOverrideKeys.length === 1) {
          params.append("_target", nonInternalOverrideKeys[0]);
        }
      }

      const targetAttr =
        pushAction.target ?? matched.attrs["phx-target"] ?? formNode?.attrs["phx-target"];
      const cid = resolveTargetCid(root, targetAttr);

      currentRedirect = undefined;
      await sendAndAwaitReply("event", {
        type: "form",
        event: pushAction.event,
        value: params.toString(),
        ...(cid !== undefined ? { cid } : {}),
      });
    },

    async submit(selector: string, formData?: Record<string, unknown>): Promise<void> {
      assertOpen();
      const root = getRoot();
      const matched = querySelectorNode(root, selector);
      if (!matched) {
        throw new Error(
          `submit("${selector}") failed: no matching element in current HTML:\n${snippetOf(tree.toHtml())}`
        );
      }

      const formNode = findEnclosingForm(matched) ?? matched;
      const rawSubmit = formNode.attrs["phx-submit"];
      if (!rawSubmit) {
        throw new Error(`Element matching "${selector}" has no phx-submit attribute`);
      }

      const actions = parsePhxActions(rawSubmit);
      const pushAction = actions.find((a) => a.kind === "push");
      if (!pushAction || pushAction.kind !== "push") {
        throw new Error(`phx-submit on "${selector}" does not contain a push event`);
      }

      const overrideEntries = formData ? flattenFormData(formData) : [];
      const overrideKeySet = new Set(overrideEntries.map(([k]) => k));
      const domFields = collectFormFields(formNode);
      const params = new URLSearchParams();

      const trackKey = formTrackingKey(formNode);
      let touched = touchedFieldsByForm.get(trackKey);
      if (!touched) {
        touched = new Set<string>();
        touchedFieldsByForm.set(trackKey, touched);
      }

      for (const field of domFields) {
        if (field.userEditable) {
          touched.add(field.name);
        }
        if (!overrideKeySet.has(field.name)) {
          params.append(field.name, field.value);
        }
      }
      for (const [k, v] of overrideEntries) {
        if (!isInternalFormKey(k)) {
          touched.add(k);
        }
        params.append(k, v);
      }

      const targetAttr =
        pushAction.target ?? matched.attrs["phx-target"] ?? formNode.attrs["phx-target"];
      const cid = resolveTargetCid(root, targetAttr);

      currentRedirect = undefined;
      await sendAndAwaitReply("event", {
        type: "form",
        event: pushAction.event,
        value: params.toString(),
        ...(cid !== undefined ? { cid } : {}),
      });
    },

    async patch(url: string | URL): Promise<void> {
      assertOpen();
      const nextUrl = resolveUrl(url, currentUrl);
      currentRedirect = undefined;
      await sendAndAwaitReply("live_patch", { url: nextUrl.toString() });
      currentUrl = nextUrl;
    },

    async pushHook(
      event: string,
      payload: Record<string, unknown> = {},
      target?: string | number
    ): Promise<Record<string, unknown> | undefined> {
      assertOpen();
      const cid = resolveTargetCid(getRoot(), target);
      currentRedirect = undefined;
      const { response } = await sendAndAwaitReply("event", {
        type: "hook",
        event,
        value: payload,
        ...(cid !== undefined ? { cid } : {}),
      });
      const diff = response.diff as Parts | undefined;
      if (diff && diff.r !== undefined && typeof diff.r === "object" && diff.r !== null) {
        return diff.r as Record<string, unknown>;
      }
      return undefined;
    },

    async sendInfo(info: Info<AnyLiveInfo>): Promise<void> {
      assertOpen();
      const normalized = typeof info === "string" ? { type: info } : info;
      lastProtocolError = undefined;
      await handler.handleMsg([joinRef, null, topic, "info", normalized] as Phx.Msg);
      await drainMicrotasksAndTicks();
      if (lastProtocolError) {
        const err = lastProtocolError;
        lastProtocolError = undefined;
        throw err;
      }
    },

    async flush(flushOptions?: number | FlushOptions): Promise<void> {
      assertOpen();
      if (typeof flushOptions === "number") {
        if (flushOptions > 0) {
          await delay(flushOptions);
        }
        await drainMicrotasksAndTicks();
        return;
      }

      if (flushOptions?.waitMs && flushOptions.waitMs > 0) {
        await delay(flushOptions.waitMs);
      }

      if (flushOptions?.until) {
        const timeoutMs = flushOptions.timeoutMs ?? 2000;
        const deadline = Date.now() + timeoutMs;
        await drainMicrotasksAndTicks();
        while (!flushOptions.until()) {
          if (Date.now() >= deadline) {
            throw new Error(`flush({ until }) timed out after ${timeoutMs}ms`);
          }
          await delay(5);
        }
        await drainMicrotasksAndTicks();
        return;
      }

      await drainMicrotasksAndTicks();
    },

    async followRedirect(): Promise<FollowRedirectResult> {
      assertOpen();
      if (!currentRedirect) {
        throw new Error("No pending redirect to follow");
      }
      const pending = currentRedirect;
      currentRedirect = undefined;
      const targetUrl = resolveUrl(pending.to, currentUrl);

      if (options.router) {
        const matched = matchRoute(options.router, targetUrl.pathname);
        if (matched) {
          const [targetView] = matched;
          await handle.close();
          const nextView = await mountInternal(
            targetView,
            {
              ...options,
              url: targetUrl,
              pubSub,
              signingSecret,
              csrfToken,
              fileSystemAdaptor: fileSysAdaptor,
            },
            {
              joinAsRedirect: pending.kind === "live_redirect",
              flashToken: pending.flashToken,
            }
          );
          return {
            kind: pending.kind,
            to: pending.to,
            url: targetUrl,
            replace: pending.replace,
            view: nextView,
          };
        }
      }

      return {
        kind: pending.kind,
        to: pending.to,
        url: targetUrl,
        replace: pending.replace,
      };
    },

    async close(): Promise<void> {
      if (closed) return;
      closed = true;
      const ref = String(nextRef++);
      try {
        await handler.handleMsg([joinRef, ref, topic, "phx_leave", {}] as Phx.Msg);
      } finally {
        ws.markClosedSilently();
      }
    },

    html(): string {
      return tree.toHtml();
    },

    text(selector?: string): string {
      if (selector === undefined) {
        return extractText(getRoot());
      }
      return extractText(findRequiredNode(selector));
    },

    hasElement(selector: string): boolean {
      return querySelectorNode(getRoot(), selector) !== null;
    },

    element(selector: string): TestElement {
      return wrapElement(findRequiredNode(selector));
    },

    elements(selector: string): TestElement[] {
      return querySelectorAllNodes(getRoot(), selector).map(wrapElement);
    },

    diffs(): readonly WireDiffRecord[] {
      return diffLog;
    },

    lastDiff(): WireDiffRecord | undefined {
      return diffLog.length > 0 ? diffLog[diffLog.length - 1] : undefined;
    },

    location(): URL {
      return new URL(currentUrl.toString());
    },

    title(): string | undefined {
      return currentTitle;
    },

    pushEvents(): readonly PushedClientEvent[] {
      return pushedEvents;
    },

    pendingRedirect(): PendingRedirect | undefined {
      return currentRedirect;
    },
  };

  return handle;
}

/**
 * Mounts a `LiveView` in-memory directly against the real `WsHandler` wire-protocol engine
 * (no HTTP server, no port, no browser, zero Node built-in dependencies).
 *
 * Works across Node, Bun, Cloudflare `workerd`, Vitest, Jest, `node --test`, and browsers.
 *
 * @example
 * ```tsx
 * import { createLiveView } from "liveviewjs";
 * import { mountTestLiveView } from "liveviewjs/test";
 *
 * const counterView = createLiveView<{ count: number }, { type: "inc" }>({
 *   mount: (socket) => socket.assign({ count: 0 }),
 *   handleEvent: (event, socket) => {
 *     if (event.type === "inc") socket.assign({ count: socket.context.count + 1 });
 *   },
 *   render: (ctx) => (
 *     <div>
 *       <span id="count">{ctx.count}</span>
 *       <button id="inc" phx-click="inc">+</button>
 *     </div>
 *   ),
 * });
 *
 * const view = await mountTestLiveView(counterView);
 * await view.click("#inc");
 * expect(view.text("#count")).toBe("1");
 * expect(view.lastDiff()?.bytes).toBeLessThan(100);
 * await view.close();
 * ```
 */
export async function mountTestLiveView<
  TContext extends LiveContext = AnyLiveContext,
  TEvents extends LiveEvent = AnyLiveEvent,
  TInfos extends LiveInfo = AnyLiveInfo
>(
  view: LiveView<TContext, TEvents, TInfos, any>,
  options?: MountTestLiveViewOptions
): Promise<TestLiveViewHandle> {
  return mountInternal(view, options);
}
