import { hmac } from "@noble/hashes/hmac";
import { sha256 } from "@noble/hashes/sha2";
import { parseCookie, stringifySetCookie } from "cookie";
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

const BASE64URL_RE = /^[A-Za-z0-9_-]*$/;

function hasWebCryptoSubtle(): boolean {
  return typeof globalThis.crypto?.subtle?.importKey === "function";
}

function encodeBase64Url(bytes: Uint8Array): string {
  let binary = "";
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.byteLength; i += chunkSize) {
    const slice = bytes.subarray(i, Math.min(i + chunkSize, bytes.byteLength));
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function decodeBase64Url(segment: string): Uint8Array {
  if (!BASE64URL_RE.test(segment)) {
    throw new Error("Invalid base64url segment");
  }
  if (segment.length === 0) {
    return new Uint8Array(0);
  }
  const rem = segment.length % 4;
  if (rem === 1) {
    throw new Error("Invalid base64url length");
  }
  const padded =
    segment.replace(/-/g, "+").replace(/_/g, "/") +
    (rem === 2 ? "==" : rem === 3 ? "=" : "");
  const binary = atob(padded);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

function timingSafeEqualBytes(a: Uint8Array, b: Uint8Array): boolean {
  if (a.byteLength !== b.byteLength) {
    return false;
  }
  let diff = 0;
  for (let i = 0; i < a.byteLength; i += 1) {
    diff |= a[i] ^ b[i];
  }
  return diff === 0;
}

const HS256_HEADER_B64 = encodeBase64Url(textEncoder.encode(JSON.stringify({ alg: "HS256" })));

function signCompactHs256Fallback(payloadBytes: Uint8Array, secret: string): string {
  const payloadB64 = encodeBase64Url(payloadBytes);
  const signingInput = `${HS256_HEADER_B64}.${payloadB64}`;
  const mac = hmac(sha256, textEncoder.encode(secret), textEncoder.encode(signingInput));
  return `${signingInput}.${encodeBase64Url(mac)}`;
}

function verifyCompactHs256Fallback(
  token: string,
  secret: string,
  maxTokenLength: number
): Uint8Array {
  if (typeof token !== "string" || token.length === 0 || token.length > maxTokenLength) {
    throw new Error("Invalid or oversized JWS token");
  }
  const parts = token.split(".");
  if (parts.length !== 3) {
    throw new Error("Malformed compact JWS token");
  }
  const [headerB64, payloadB64, sigB64] = parts;
  if (headerB64.length === 0 || sigB64.length === 0) {
    throw new Error("Malformed compact JWS segments");
  }
  const headerBytes = decodeBase64Url(headerB64);
  let header: unknown;
  try {
    header = JSON.parse(textDecoder.decode(headerBytes));
  } catch {
    throw new Error("Invalid JWS protected header JSON");
  }
  if (
    !header ||
    typeof header !== "object" ||
    Array.isArray(header) ||
    (header as Record<string, unknown>).alg !== "HS256"
  ) {
    throw new Error("Unsupported or missing JWS alg");
  }

  const sigBytes = decodeBase64Url(sigB64);
  const expectedMac = hmac(
    sha256,
    textEncoder.encode(secret),
    textEncoder.encode(`${headerB64}.${payloadB64}`)
  );
  if (sigBytes.byteLength !== 32 || !timingSafeEqualBytes(sigBytes, expectedMac)) {
    throw new Error("JWS signature verification failed");
  }

  return decodeBase64Url(payloadB64);
}

export async function signValue(value: string, secret: string): Promise<string> {
  const payloadBytes = textEncoder.encode(value);
  if (hasWebCryptoSubtle()) {
    return new CompactSign(payloadBytes)
      .setProtectedHeader({ alg: "HS256" })
      .sign(textEncoder.encode(secret));
  }
  return signCompactHs256Fallback(payloadBytes, secret);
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
    if (hasWebCryptoSubtle()) {
      const { payload } = await compactVerify(signed, textEncoder.encode(secret), {
        algorithms: ["HS256"],
      });
      return textDecoder.decode(payload);
    }
    const payload = verifyCompactHs256Fallback(signed, secret, maxTokenLength);
    return textDecoder.decode(payload);
  } catch {
    return null;
  }
}

/**
 * Web-Standard HMAC-SHA256 SerDe using WebCrypto via jose when available, with a
 * constant-time `@noble/hashes/hmac` RFC 7515 HS256 fallback for non-secure HTTP contexts
 * (e.g. plain-HTTP LAN/Tailscale browser tabs where `crypto.subtle` is undefined).
 */
export class WebHmacSerDe implements SerDe {
  #secret: string;
  #maxTokenLength: number;

  constructor(secret: string, options?: { maxTokenLength?: number }) {
    this.#secret = secret;
    this.#maxTokenLength = options?.maxTokenLength ?? DEFAULT_MAX_SESSION_TOKEN_LENGTH;
  }

  async serialize<T extends SessionData>(data: T): Promise<string> {
    if (hasWebCryptoSubtle()) {
      return new SignJWT({ ...(data as Record<string, unknown>) })
        .setProtectedHeader({ alg: "HS256" })
        .sign(textEncoder.encode(this.#secret));
    }
    const payloadBytes = textEncoder.encode(JSON.stringify({ ...(data as Record<string, unknown>) }));
    return signCompactHs256Fallback(payloadBytes, this.#secret);
  }

  async deserialize<T extends SessionData>(token: string): Promise<T> {
    if (typeof token !== "string" || token.length === 0 || token.length > this.#maxTokenLength) {
      throw new Error("Invalid or oversized session token");
    }
    if (hasWebCryptoSubtle()) {
      const { payload } = await jwtVerify(token, textEncoder.encode(this.#secret), {
        algorithms: ["HS256"],
      });
      return { ...payload } as unknown as T;
    }
    const payloadBytes = verifyCompactHs256Fallback(token, this.#secret, this.#maxTokenLength);
    let payload: unknown;
    try {
      payload = JSON.parse(textDecoder.decode(payloadBytes));
    } catch {
      throw new Error("Invalid JWT payload JSON");
    }
    if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
      throw new Error("JWT payload must be a JSON object");
    }
    const claims = payload as Record<string, unknown>;
    const nowSec = Math.floor(Date.now() / 1000);
    if (claims.exp !== undefined) {
      if (typeof claims.exp !== "number" || !Number.isFinite(claims.exp) || nowSec >= claims.exp) {
        throw new Error("JWT has expired");
      }
    }
    if (claims.nbf !== undefined) {
      if (typeof claims.nbf !== "number" || !Number.isFinite(claims.nbf) || nowSec < claims.nbf) {
        throw new Error("JWT is not yet valid");
      }
    }
    return { ...claims } as unknown as T;
  }
}

export function parseCookies(cookieHeader: string | null): Record<string, string> {
  if (!cookieHeader) return {};
  const parsed = parseCookie(cookieHeader);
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
  heartbeatTimeoutMs?: number | false;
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
      heartbeatTimeoutMs: options.heartbeatTimeoutMs,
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
      setCookieHeader: stringifySetCookie({
        name: this.#cookieName,
        value: `s:${signedSid}`,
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

  createWsHandler(
    adaptor: WsAdaptor,
    overrides?: Partial<Pick<WsHandlerConfig, "heartbeatTimeoutMs">>
  ): WsHandler {
    return new WsHandler(adaptor, overrides ? { ...this.wsConfig, ...overrides } : this.wsConfig);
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
