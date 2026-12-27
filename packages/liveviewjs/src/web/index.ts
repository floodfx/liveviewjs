import { parse as parseCookieHeader, serialize as serializeCookie } from "cookie";
import { CompactSign, compactVerify, jwtVerify, SignJWT } from "jose";
import { nanoid } from "nanoid";
import {
  DEFAULT_LIVEVIEW_VERSION,
  FileSystemAdaptor,
  FlashAdaptor,
  handleHttpLiveView,
  HttpRequestAdaptor,
  LiveTitleOptions,
  LiveViewHtmlPageTemplate,
  LiveViewRouterInput,
  LiveViewWrapperTemplate,
  matchRoute,
  MemoryFileSystemAdaptor,
  PubSub,
  SerDe,
  SessionData,
  SessionFlashAdaptor,
  SingleProcessPubSub,
  StaticAssetManifest,
  WsAdaptor,
  WsHandler,
  WsHandlerConfig,
} from "../server";

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder();

export const DEFAULT_MAX_COOKIE_TOKEN_LENGTH = 4_096;
export const DEFAULT_MAX_SESSION_TOKEN_LENGTH = 32_768;

export type OriginPolicy =
  | boolean
  | readonly string[]
  | ((origin: string | null, requestUrl: URL) => boolean);

export interface CookieOptions {
  secure?: boolean | "auto";
  sameSite?: "lax" | "strict" | "none";
  maxAge?: number;
  path?: string;
  domain?: string;
}

function matchesOriginPattern(origin: URL, pattern: string): boolean {
  const trimmed = pattern.trim().replace(/\/+$/, "");
  if (!trimmed) return false;
  const wildcard = /^(https?):\/\/\*\.([^/:]+)(?::(\d+))?$/i.exec(trimmed);
  if (wildcard) {
    const [, proto, baseDomain, port = ""] = wildcard;
    if (origin.protocol !== `${proto.toLowerCase()}:`) return false;
    if (origin.port !== port) return false;
    const suffix = `.${baseDomain.toLowerCase()}`;
    const host = origin.hostname.toLowerCase();
    return host.length > suffix.length && host.endsWith(suffix);
  }
  try {
    const parsedPattern = new URL(trimmed);
    return origin.origin === parsedPattern.origin;
  } catch {
    return false;
  }
}

/**
 * Verifies whether a WebSocket upgrade `Origin` header is permitted for the given request URL.
 */
export function isOriginAllowed(
  originHeader: string | null,
  requestUrl: URL,
  policy: OriginPolicy = true,
  requireOrigin: boolean = false
): boolean {
  if (typeof policy === "function") {
    return Boolean(policy(originHeader, requestUrl));
  }
  if (policy === false) {
    return true;
  }
  if (originHeader === null || originHeader === "") {
    return !requireOrigin;
  }
  let parsedOrigin: URL;
  try {
    parsedOrigin = new URL(originHeader);
  } catch {
    return false;
  }
  if (Array.isArray(policy)) {
    return policy.some((pattern) => matchesOriginPattern(parsedOrigin, pattern));
  }
  if (parsedOrigin.host !== requestUrl.host) {
    return false;
  }
  const reqIsSecure = requestUrl.protocol === "https:" || requestUrl.protocol === "wss:";
  const originIsSecure = parsedOrigin.protocol === "https:" || parsedOrigin.protocol === "wss:";
  const originIsPlain = parsedOrigin.protocol === "http:" || parsedOrigin.protocol === "ws:";
  return reqIsSecure ? originIsSecure : originIsPlain;
}

export async function signValue(value: string, secret: string): Promise<string> {
  return new CompactSign(textEncoder.encode(value))
    .setProtectedHeader({ alg: "HS256" })
    .sign(textEncoder.encode(secret));
}

export async function verifySignedValue(
  signed: string,
  secret: string,
  maxTokenLength: number = DEFAULT_MAX_SESSION_TOKEN_LENGTH
): Promise<string | null> {
  if (typeof signed !== "string" || signed.length === 0 || signed.length > maxTokenLength) {
    return null;
  }
  try {
    const { payload } = await compactVerify(signed, textEncoder.encode(secret), {
      algorithms: ["HS256"],
    });
    return textDecoder.decode(payload);
  } catch {
    return null;
  }
}

/**
 * Web-Standard HMAC-SHA256 SerDe using WebCrypto via jose (works in Node, Bun, and workerd).
 */
export class WebHmacSerDe implements SerDe {
  #secret: string;
  #maxTokenLength: number;

  constructor(secret: string, options?: { maxTokenLength?: number }) {
    this.#secret = secret;
    this.#maxTokenLength = options?.maxTokenLength ?? DEFAULT_MAX_SESSION_TOKEN_LENGTH;
  }

  async serialize<T extends SessionData>(data: T): Promise<string> {
    return new SignJWT({ ...(data as Record<string, unknown>) })
      .setProtectedHeader({ alg: "HS256" })
      .sign(textEncoder.encode(this.#secret));
  }

  async deserialize<T extends SessionData>(token: string): Promise<T> {
    if (typeof token !== "string" || token.length === 0 || token.length > this.#maxTokenLength) {
      throw new Error("Invalid or oversized session token");
    }
    const { payload } = await jwtVerify(token, textEncoder.encode(this.#secret), {
      algorithms: ["HS256"],
    });
    return { ...payload } as unknown as T;
  }
}

export function parseCookies(cookieHeader: string | null): Record<string, string> {
  if (!cookieHeader) return {};
  const parsed = parseCookieHeader(cookieHeader);
  const result: Record<string, string> = {};
  for (const [k, v] of Object.entries(parsed)) {
    if (v !== undefined) result[k] = v;
  }
  return result;
}

export interface SessionStore {
  get(sid: string): SessionData | undefined | Promise<SessionData | undefined>;
  set(sid: string, data: SessionData): void | Promise<void>;
  delete?(sid: string): void | Promise<void>;
}

export class MemorySessionStore implements SessionStore {
  #sessions = new Map<string, SessionData>();

  get(sid: string): SessionData | undefined {
    return this.#sessions.get(sid);
  }

  set(sid: string, data: SessionData): void {
    this.#sessions.set(sid, data);
  }

  delete(sid: string): void {
    this.#sessions.delete(sid);
  }
}

export { MemoryFileSystemAdaptor } from "../server/adaptor/files";
export type { MemoryFileSystemAdaptorOptions } from "../server/adaptor/files";
export {
  BroadcastChannelPubSub,
  createDistributedPubSub,
  SingleProcessPubSub,
} from "../server/pubsub";
export { computeStaticChanged, getConnectParams, staticChanged } from "../server/socket/liveSocket";
export type { StaticAssetManifest } from "../server/socket/liveSocket";
export type {
  BroadcastChannelPubSubOptions,
  DistributedPubSub,
  DistributedPubSubOptions,
  PubSubAdapter,
  SingleProcessPubSubOptions,
} from "../server/pubsub";

export const noopFileSystemAdaptor: FileSystemAdaptor = {
  tempPath(lastPathPart: string): string {
    return `/tmp/${lastPathPart}`;
  },
  writeTempFile(): void {
    throw new Error("File uploads require a configured FileSystemAdaptor");
  },
  createOrAppendFile(): void {
    throw new Error("File uploads require a configured FileSystemAdaptor");
  },
};

export class WebRequestAdaptor implements HttpRequestAdaptor {
  redirect: string | undefined;
  #url: URL;
  #sessionData: SessionData;
  #serDe: SerDe;

  constructor(url: URL, sessionData: SessionData, serDe: SerDe) {
    this.#url = url;
    this.#sessionData = sessionData;
    this.#serDe = serDe;
  }

  getSessionData = (): SessionData => this.#sessionData;
  getRequestUrl = (): URL => this.#url;
  getRequestPath = (): string => this.#url.pathname;
  onRedirect = (to: string): void => {
    this.redirect = to;
  };
  getSerDe = (): SerDe => this.#serDe;
}

export interface WebLiveViewHandlerOptions {
  router: LiveViewRouterInput;
  htmlPageTemplate: LiveViewHtmlPageTemplate;
  signingSecret: string;
  liveTitleOptions?: LiveTitleOptions;
  wrapperTemplate?: LiveViewWrapperTemplate;
  serDe?: SerDe;
  pubSub?: PubSub;
  flashAdaptor?: FlashAdaptor;
  fileSystemAdaptor?: FileSystemAdaptor;
  sessionStore?: SessionStore;
  cookieName?: string;
  cookieOptions?: CookieOptions;
  allowedOrigins?: OriginPolicy;
  requireOrigin?: boolean;
  maxWsMessageBytes?: number;
  maxWsBinaryMessageBytes?: number;
  wsPath?: string;
  liveViewVersion?: string;
  staticManifest?: StaticAssetManifest;
  onError?: (err: any) => void;
  debug?: (msg: string) => void;
}

export class WebLiveViewHandler {
  readonly router: LiveViewRouterInput;
  readonly serDe: SerDe;
  readonly wsPath: string;
  readonly wsConfig: WsHandlerConfig;
  #signingSecret: string;
  #htmlPageTemplate: LiveViewHtmlPageTemplate;
  #liveTitleOptions: LiveTitleOptions;
  #wrapperTemplate?: LiveViewWrapperTemplate;
  #sessionStore: SessionStore;
  #cookieName: string;
  #cookieOptions?: CookieOptions;
  #allowedOrigins: OriginPolicy;
  #requireOrigin: boolean;

  constructor(options: WebLiveViewHandlerOptions) {
    this.router = options.router;
    this.#signingSecret = options.signingSecret;
    this.#htmlPageTemplate = options.htmlPageTemplate;
    this.#liveTitleOptions = options.liveTitleOptions ?? { title: "LiveViewJS" };
    this.#wrapperTemplate = options.wrapperTemplate;
    this.serDe = options.serDe ?? new WebHmacSerDe(options.signingSecret);
    this.#sessionStore = options.sessionStore ?? new MemorySessionStore();
    this.#cookieName = options.cookieName ?? "connect.sid";
    this.#cookieOptions = options.cookieOptions;
    this.#allowedOrigins = options.allowedOrigins ?? true;
    this.#requireOrigin = options.requireOrigin ?? false;
    this.wsPath = options.wsPath ?? "/live/websocket";

    this.wsConfig = {
      router: this.router,
      fileSysAdaptor: options.fileSystemAdaptor ?? new MemoryFileSystemAdaptor(),
      serDe: this.serDe,
      wrapperTemplate: this.#wrapperTemplate,
      flashAdaptor: options.flashAdaptor ?? new SessionFlashAdaptor(),
      pubSub: options.pubSub ?? new SingleProcessPubSub(),
      liveViewVersion: options.liveViewVersion ?? DEFAULT_LIVEVIEW_VERSION,
      staticManifest: options.staticManifest,
      maxWsMessageBytes: options.maxWsMessageBytes,
      maxWsBinaryMessageBytes: options.maxWsBinaryMessageBytes,
      onError: options.onError,
      debug: options.debug,
    };
  }

  /**
   * Verifies a WebSocket upgrade request against the configured origin policy.
   * Returns a 403 Forbidden Response when disallowed, or null when permitted.
   */
  verifyUpgradeRequest(req: Request): Response | null {
    const url = new URL(req.url);
    const forwardedProto = req.headers.get("x-forwarded-proto")?.split(",")[0]?.trim().toLowerCase();
    if (forwardedProto === "https" && url.protocol === "http:") {
      url.protocol = "https:";
    }
    const allowed = isOriginAllowed(
      req.headers.get("origin"),
      url,
      this.#allowedOrigins,
      this.#requireOrigin
    );
    if (!allowed) {
      return new Response("Forbidden", {
        status: 403,
        headers: { "content-type": "text/plain; charset=utf-8" },
      });
    }
    return null;
  }

  async #getOrCreateSession(req: Request): Promise<{ sessionData: SessionData; setCookieHeader?: string }> {
    const cookies = parseCookies(req.headers.get("cookie"));
    const existingCookie = cookies[this.#cookieName];
    if (existingCookie && existingCookie.startsWith("s:")) {
      const verifiedSid = await verifySignedValue(
        existingCookie.slice(2),
        this.#signingSecret,
        DEFAULT_MAX_COOKIE_TOKEN_LENGTH
      );
      if (verifiedSid) {
        const existing = await this.#sessionStore.get(verifiedSid);
        if (existing) {
          return { sessionData: existing };
        }
      }
    }

    const sid = nanoid();
    const sessionData: SessionData = {};
    await this.#sessionStore.set(sid, sessionData);
    const signedSid = await signValue(sid, this.#signingSecret);
    const url = new URL(req.url);
    const forwardedProto = req.headers.get("x-forwarded-proto")?.split(",")[0]?.trim().toLowerCase();
    const secureSetting = this.#cookieOptions?.secure ?? "auto";
    const isSecure =
      secureSetting === "auto"
        ? url.protocol === "https:" || forwardedProto === "https"
        : Boolean(secureSetting);

    return {
      sessionData,
      setCookieHeader: serializeCookie(this.#cookieName, `s:${signedSid}`, {
        path: this.#cookieOptions?.path ?? "/",
        httpOnly: true,
        sameSite: this.#cookieOptions?.sameSite ?? "lax",
        secure: isSecure,
        ...(this.#cookieOptions?.maxAge !== undefined ? { maxAge: this.#cookieOptions.maxAge } : {}),
        ...(this.#cookieOptions?.domain !== undefined ? { domain: this.#cookieOptions.domain } : {}),
      }),
    };
  }

  /**
   * Matches and handles a Web Standard Request if it targets a configured LiveView route.
   * Returns null if no LiveView route matched so callers can fall through to static assets or other routes.
   */
  async handleHttp(req: Request): Promise<Response | null> {
    const url = new URL(req.url);
    const matchResult = matchRoute(this.router, url.pathname);
    if (!matchResult) {
      return null;
    }

    const [liveView, match] = matchResult;
    const { sessionData, setCookieHeader } = await this.#getOrCreateSession(req);
    const adaptor = new WebRequestAdaptor(url, sessionData, this.serDe);

    const rootViewHtml = await handleHttpLiveView(
      nanoid,
      nanoid,
      liveView,
      adaptor,
      this.#htmlPageTemplate,
      match.params,
      this.#liveTitleOptions,
      this.#wrapperTemplate,
      match.layouts
    );

    const headers = new Headers();
    if (setCookieHeader) {
      headers.set("set-cookie", setCookieHeader);
    }

    if (adaptor.redirect) {
      headers.set("location", adaptor.redirect);
      return new Response(null, { status: 302, headers });
    }

    headers.set("content-type", "text/html; charset=utf-8");
    return new Response(rootViewHtml ?? "", {
      status: 200,
      headers,
    });
  }

  /**
   * Web Standard fetch handler returning 404 when no LiveView route matches.
   */
  async fetch(req: Request): Promise<Response> {
    const response = await this.handleHttp(req);
    if (response) return response;
    return new Response("Not Found", {
      status: 404,
      headers: { "content-type": "text/plain; charset=utf-8" },
    });
  }

  createWsHandler(adaptor: WsAdaptor): WsHandler {
    return new WsHandler(adaptor, this.wsConfig);
  }
}

/**
 * Creates a runtime-neutral `WebLiveViewHandler` for HTTP SSR and WebSocket upgrades
 * across Node.js (`serveNode`), Bun (`serveBun`), and Cloudflare Workers (`createWorkerdHandler`).
 * @example
 * ```ts
 * import { createLiveViewHandler } from "liveviewjs/web";
 * import { serveNode } from "liveviewjs/node";
 *
 * const handler = createLiveViewHandler({
 *   router: { "/": homeView },
 *   htmlPageTemplate,
 *   signingSecret: process.env.SESSION_SECRET ?? "dev-secret",
 * });
 * serveNode(handler, { port: 3000 });
 * ```
 */
export function createLiveViewHandler(options: WebLiveViewHandlerOptions): WebLiveViewHandler {
  return new WebLiveViewHandler(options);
}
