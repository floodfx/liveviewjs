import { Buffer } from "node:buffer";
import { createHmac, timingSafeEqual } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { dirname, extname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  FileSystemAdaptor,
  handleHttpLiveView,
  HttpRequestAdaptor,
  matchRoute,
  SerDe,
  SessionData,
  SessionFlashAdaptor,
  SingleProcessPubSub,
  WsAdaptor,
  WsHandler,
  WsHandlerConfig,
} from "liveviewjs";
import { nanoid } from "nanoid";
import { LIVEVIEW_VERSION, pageTemplate, routes, signingSecret, titleOptions } from "./scenarios";

const currentDir = dirname(fileURLToPath(import.meta.url));
const publicDir = resolve(currentDir, "../public");

const MIME_TYPES: Record<string, string> = {
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".html": "text/html; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
};

function signValue(value: string, secret: string): string {
  const sig = createHmac("sha256", secret).update(value).digest("base64url");
  return `${value}.${sig}`;
}

function verifySignedValue(signed: string, secret: string): string | null {
  const separatorIndex = signed.lastIndexOf(".");
  if (separatorIndex <= 0) return null;
  const payload = signed.slice(0, separatorIndex);
  const actualSig = signed.slice(separatorIndex + 1);
  const expectedSig = createHmac("sha256", secret).update(payload).digest("base64url");
  const actualBuf = Buffer.from(actualSig, "utf8");
  const expectedBuf = Buffer.from(expectedSig, "utf8");
  if (actualBuf.length !== expectedBuf.length) return null;
  if (!timingSafeEqual(actualBuf, expectedBuf)) return null;
  return payload;
}

class HmacJsonSerDe implements SerDe {
  #secret: string;

  constructor(secret: string) {
    this.#secret = secret;
  }

  async serialize(data: unknown): Promise<string> {
    const encoded = Buffer.from(JSON.stringify(data), "utf8").toString("base64url");
    return signValue(encoded, this.#secret);
  }

  async deserialize(token: string): Promise<any> {
    const verified = verifySignedValue(token, this.#secret);
    if (!verified) {
      throw new Error("Invalid signed session payload");
    }
    const json = Buffer.from(verified, "base64url").toString("utf8");
    return JSON.parse(json);
  }
}

const noopFileSystemAdaptor: FileSystemAdaptor = {
  tempPath(lastPathPart: string): string {
    return `/tmp/${lastPathPart}`;
  },
  writeTempFile(): void {
    throw new Error("File uploads are not configured in this compatibility target");
  },
  createOrAppendFile(): void {
    throw new Error("File uploads are not configured in this compatibility target");
  },
};

const serDe = new HmacJsonSerDe(signingSecret);
const flashAdaptor = new SessionFlashAdaptor();
const pubSub = new SingleProcessPubSub();
const sessionStore = new Map<string, SessionData>();

const wsConfig: WsHandlerConfig = {
  router: routes,
  fileSysAdaptor: noopFileSystemAdaptor,
  serDe,
  flashAdaptor,
  pubSub,
  liveViewVersion: LIVEVIEW_VERSION,
};

function parseCookies(cookieHeader: string | null): Record<string, string> {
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

function getOrCreateSession(req: Request): { sessionData: SessionData; setCookieHeader?: string } {
  const cookies = parseCookies(req.headers.get("cookie"));
  const existingCookie = cookies["connect.sid"];
  if (existingCookie && existingCookie.startsWith("s:")) {
    const verifiedSid = verifySignedValue(existingCookie.slice(2), signingSecret);
    if (verifiedSid && sessionStore.has(verifiedSid)) {
      return { sessionData: sessionStore.get(verifiedSid)! };
    }
  }

  const sid = nanoid();
  const sessionData: SessionData = {};
  sessionStore.set(sid, sessionData);
  const signedCookieValue = encodeURIComponent(`s:${signValue(sid, signingSecret)}`);
  return {
    sessionData,
    setCookieHeader: `connect.sid=${signedCookieValue}; Path=/; HttpOnly; SameSite=Lax`,
  };
}

function tryServeStatic(pathname: string): Response | null {
  if (!pathname.startsWith("/assets/")) return null;
  const candidate = resolve(publicDir, `.${pathname}`);
  if (!candidate.startsWith(publicDir) || !existsSync(candidate)) {
    return null;
  }
  const content = readFileSync(candidate);
  const contentType = MIME_TYPES[extname(candidate)] ?? "application/octet-stream";
  return new Response(content, {
    status: 200,
    headers: {
      "content-type": contentType,
      "cache-control": "public, max-age=0",
    },
  });
}

class WebRequestAdaptor implements HttpRequestAdaptor {
  redirect: string | undefined;
  #url: URL;
  #sessionData: SessionData;
  #serDe: SerDe;

  constructor(url: URL, sessionData: SessionData, sessionSerDe: SerDe) {
    this.#url = url;
    this.#sessionData = sessionData;
    this.#serDe = sessionSerDe;
  }

  getSessionData = (): SessionData => this.#sessionData;
  getRequestUrl = (): URL => this.#url;
  getRequestPath = (): string => this.#url.pathname;
  onRedirect = (to: string) => {
    this.redirect = to;
  };
  getSerDe = (): SerDe => this.#serDe;
}

export async function handleHttpRequest(req: Request): Promise<Response> {
  const url = new URL(req.url);

  const staticResponse = tryServeStatic(url.pathname);
  if (staticResponse) return staticResponse;

  const matchResult = matchRoute(routes, url.pathname);
  if (!matchResult) {
    return new Response("Not Found", {
      status: 404,
      headers: { "content-type": "text/plain; charset=utf-8" },
    });
  }

  const [liveView, match] = matchResult;
  const { sessionData, setCookieHeader } = getOrCreateSession(req);
  const adaptor = new WebRequestAdaptor(url, sessionData, serDe);

  const rootViewHtml = await handleHttpLiveView(
    nanoid,
    nanoid,
    liveView,
    adaptor,
    pageTemplate,
    match.params,
    titleOptions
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

export function createWsHandler(adaptor: WsAdaptor): WsHandler {
  return new WsHandler(adaptor, wsConfig);
}
