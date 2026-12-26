import { nanoid } from "nanoid";
import {
  DEFAULT_LIVEVIEW_VERSION,
  FileSystemAdaptor,
  FlashAdaptor,
  handleHttpLiveView,
  HttpRequestAdaptor,
  LiveTitleOptions,
  LiveViewHtmlPageTemplate,
  LiveViewRouter,
  LiveViewWrapperTemplate,
  matchRoute,
  PubSub,
  SerDe,
  SessionData,
  SessionFlashAdaptor,
  SingleProcessPubSub,
  WsAdaptor,
  WsHandler,
  WsHandlerConfig,
} from "../server";

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder();

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function base64UrlToBytes(input: string): Uint8Array {
  const padded = input.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - (input.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function constantTimeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a[i] ^ b[i];
  }
  return diff === 0;
}

async function importHmacKey(secret: string): Promise<CryptoKey> {
  return globalThis.crypto.subtle.importKey(
    "raw",
    textEncoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
}

export async function signValue(value: string, secret: string): Promise<string> {
  const key = await importHmacKey(secret);
  const sig = await globalThis.crypto.subtle.sign("HMAC", key, textEncoder.encode(value));
  return `${value}.${bytesToBase64Url(new Uint8Array(sig))}`;
}

export async function verifySignedValue(signed: string, secret: string): Promise<string | null> {
  const separatorIndex = signed.lastIndexOf(".");
  if (separatorIndex <= 0) return null;
  const payload = signed.slice(0, separatorIndex);
  const actualSig = signed.slice(separatorIndex + 1);
  const key = await importHmacKey(secret);
  const expectedSigBuffer = await globalThis.crypto.subtle.sign("HMAC", key, textEncoder.encode(payload));
  const expectedSig = bytesToBase64Url(new Uint8Array(expectedSigBuffer));
  const actualBytes = textEncoder.encode(actualSig);
  const expectedBytes = textEncoder.encode(expectedSig);
  if (!constantTimeEqual(actualBytes, expectedBytes)) return null;
  return payload;
}

/**
 * Web-Standard HMAC-SHA256 SerDe using WebCrypto (works in Node, Bun, and workerd).
 */
export class WebHmacSerDe implements SerDe {
  #secret: string;

  constructor(secret: string) {
    this.#secret = secret;
  }

  async serialize<T extends SessionData>(data: T): Promise<string> {
    const encoded = bytesToBase64Url(textEncoder.encode(JSON.stringify(data)));
    return signValue(encoded, this.#secret);
  }

  async deserialize<T extends SessionData>(token: string): Promise<T> {
    const verified = await verifySignedValue(token, this.#secret);
    if (!verified) {
      throw new Error("Invalid signed session payload");
    }
    const json = textDecoder.decode(base64UrlToBytes(verified));
    return JSON.parse(json) as T;
  }
}

export function parseCookies(cookieHeader: string | null): Record<string, string> {
  const cookies: Record<string, string> = {};
  if (!cookieHeader) return cookies;
  for (const part of cookieHeader.split(";")) {
    const idx = part.indexOf("=");
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const rawValue = part.slice(idx + 1).trim();
    try {
      cookies[key] = decodeURIComponent(rawValue);
    } catch {
      cookies[key] = rawValue;
    }
  }
  return cookies;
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
  router: LiveViewRouter;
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
  wsPath?: string;
  liveViewVersion?: string;
  onError?: (err: any) => void;
  debug?: (msg: string) => void;
}

export class WebLiveViewHandler {
  readonly router: LiveViewRouter;
  readonly serDe: SerDe;
  readonly wsPath: string;
  readonly wsConfig: WsHandlerConfig;
  #signingSecret: string;
  #htmlPageTemplate: LiveViewHtmlPageTemplate;
  #liveTitleOptions: LiveTitleOptions;
  #wrapperTemplate?: LiveViewWrapperTemplate;
  #sessionStore: SessionStore;
  #cookieName: string;

  constructor(options: WebLiveViewHandlerOptions) {
    this.router = options.router;
    this.#signingSecret = options.signingSecret;
    this.#htmlPageTemplate = options.htmlPageTemplate;
    this.#liveTitleOptions = options.liveTitleOptions ?? { title: "LiveViewJS" };
    this.#wrapperTemplate = options.wrapperTemplate;
    this.serDe = options.serDe ?? new WebHmacSerDe(options.signingSecret);
    this.#sessionStore = options.sessionStore ?? new MemorySessionStore();
    this.#cookieName = options.cookieName ?? "connect.sid";
    this.wsPath = options.wsPath ?? "/live/websocket";

    this.wsConfig = {
      router: this.router,
      fileSysAdaptor: options.fileSystemAdaptor ?? noopFileSystemAdaptor,
      serDe: this.serDe,
      wrapperTemplate: this.#wrapperTemplate,
      flashAdaptor: options.flashAdaptor ?? new SessionFlashAdaptor(),
      pubSub: options.pubSub ?? new SingleProcessPubSub(),
      liveViewVersion: options.liveViewVersion ?? DEFAULT_LIVEVIEW_VERSION,
      onError: options.onError,
      debug: options.debug,
    };
  }

  async #getOrCreateSession(req: Request): Promise<{ sessionData: SessionData; setCookieHeader?: string }> {
    const cookies = parseCookies(req.headers.get("cookie"));
    const existingCookie = cookies[this.#cookieName];
    if (existingCookie && existingCookie.startsWith("s:")) {
      const verifiedSid = await verifySignedValue(existingCookie.slice(2), this.#signingSecret);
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
    const signedCookieValue = encodeURIComponent(`s:${signedSid}`);
    return {
      sessionData,
      setCookieHeader: `${this.#cookieName}=${signedCookieValue}; Path=/; HttpOnly; SameSite=Lax`,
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
      this.#wrapperTemplate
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

export function createLiveViewHandler(options: WebLiveViewHandlerOptions): WebLiveViewHandler {
  return new WebLiveViewHandler(options);
}
