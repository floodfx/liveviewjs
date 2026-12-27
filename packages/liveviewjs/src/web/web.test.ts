import type { AddressInfo } from "node:net";
import { NodeJwtSerDe } from "../node/jwtSerDe";
import { serveNode } from "../node/serveNode";
import { createLiveView, html, safe } from "../server";
import { TestWsAdaptor } from "../server/test/wsAdaptor";
import {
  createLiveViewHandler,
  DEFAULT_MAX_COOKIE_TOKEN_LENGTH,
  DEFAULT_MAX_SESSION_TOKEN_LENGTH,
  MemorySessionStore,
  parseCookies,
  signValue,
  verifySignedValue,
  WebHmacSerDe,
} from "./index";

describe("liveviewjs/web WebLiveViewHandler", () => {
  const pageTemplate = (_title: { title: string }, csrfToken: string, content: unknown) =>
    html`<html><head><meta name="csrf-token" content="${csrfToken}" /></head><body>${safe(content)}</body></html>`;

  it("handles HTTP LiveView routes, signed session cookies, redirects, 404s, and WebSocket handlers", async () => {
    const store = new MemorySessionStore();
    const homeView = createLiveView<{ greeting: string }>({
      mount(socket) {
        socket.assign({ greeting: "hello" });
      },
      render(ctx) {
        return html`<p>${ctx.greeting}</p>`;
      },
    });
    const redirectView = createLiveView({
      mount(socket) {
        socket.pushRedirect("/home");
      },
      render() {
        return html`<p>redirect</p>`;
      },
    });

    const handler = createLiveViewHandler({
      router: { "/home": homeView, "/go": redirectView },
      htmlPageTemplate: pageTemplate,
      signingSecret: "web-test-secret",
      sessionStore: store,
    });

    // Unmatched route returns null on handleHttp and 404 on fetch
    expect(await handler.handleHttp(new Request("http://localhost/missing"))).toBeNull();
    const notFound = await handler.fetch(new Request("http://localhost/missing"));
    expect(notFound.status).toBe(404);

    // First visit sets a signed session cookie
    const res1 = await handler.fetch(new Request("http://localhost/home"));
    expect(res1.status).toBe(200);
    const setCookie = res1.headers.get("set-cookie");
    expect(setCookie).toContain("connect.sid=");
    expect(await res1.text()).toContain("<p>hello</p>");

    // Second visit reuses existing verified session without re-issuing set-cookie
    const cookiePair = setCookie!.split(";")[0];
    const res2 = await handler.fetch(
      new Request("http://localhost/home", { headers: { cookie: cookiePair } })
    );
    expect(res2.status).toBe(200);
    expect(res2.headers.get("set-cookie")).toBeNull();

    // Redirect LiveView returns 302
    const redirectRes = await handler.fetch(new Request("http://localhost/go"));
    expect(redirectRes.status).toBe(302);
    expect(redirectRes.headers.get("location")).toBe("/home");

    // createWsHandler wires WsHandler
    const sent: string[] = [];
    const wsHandler = handler.createWsHandler(new TestWsAdaptor((m) => sent.push(m)));
    expect(wsHandler).toBeDefined();
  });

  it("parses cookies and verifies HMAC payloads", async () => {
    expect(parseCookies(null)).toEqual({});
    expect(parseCookies("a=1; b=hello%20world; bad=%E0%A4%A; noval")).toEqual({
      a: "1",
      b: "hello world",
      bad: "%E0%A4%A",
    });

    const serDe = new WebHmacSerDe("secret");
    const token = await serDe.serialize({ _csrf_token: "abc" });
    expect(await serDe.deserialize(token)).toEqual({ _csrf_token: "abc" });
    await expect(serDe.deserialize("invalid")).rejects.toThrow();
    await expect(serDe.deserialize(`${token}x`)).rejects.toThrow();
  });

  it("enforces maxTokenLength on verifySignedValue, WebHmacSerDe, and NodeJwtSerDe", async () => {
    const signed = await signValue("session-123", "secret");
    expect(await verifySignedValue(signed, "secret")).toBe("session-123");
    expect(await verifySignedValue("", "secret")).toBeNull();
    expect(await verifySignedValue(signed, "wrong-secret")).toBeNull();
    expect(await verifySignedValue(signed, "secret", signed.length - 1)).toBeNull();
    expect(
      await verifySignedValue("a".repeat(DEFAULT_MAX_COOKIE_TOKEN_LENGTH + 1), "secret", DEFAULT_MAX_COOKIE_TOKEN_LENGTH)
    ).toBeNull();

    const smallSerDe = new WebHmacSerDe("secret", { maxTokenLength: 32 });
    const token = await smallSerDe.serialize({ _csrf_token: "abc" });
    expect(token.length).toBeGreaterThan(32);
    await expect(smallSerDe.deserialize(token)).rejects.toThrow("Invalid or oversized session token");
    await expect(smallSerDe.deserialize("")).rejects.toThrow("Invalid or oversized session token");
    await expect(
      new WebHmacSerDe("secret").deserialize("a".repeat(DEFAULT_MAX_SESSION_TOKEN_LENGTH + 1))
    ).rejects.toThrow("Invalid or oversized session token");

    const nodeSerDe = new NodeJwtSerDe("node-secret");
    const nodeToken = await nodeSerDe.serialize({ _csrf_token: "xyz", userId: 42 });
    expect(await nodeSerDe.deserialize(nodeToken)).toEqual({ _csrf_token: "xyz", userId: 42 });
    await expect(nodeSerDe.deserialize(`${nodeToken}x`)).rejects.toThrow();
    const smallNodeSerDe = new NodeJwtSerDe("node-secret", { maxTokenLength: 32 });
    await expect(smallNodeSerDe.deserialize(nodeToken)).rejects.toThrow("Invalid or oversized session token");
  });

  it("serveNode preserves multiple Set-Cookie headers, null bodies, protocol, and POST bodies", async () => {
    const homeView = createLiveView({
      render() {
        return html`<p>node</p>`;
      },
    });
    const handler = createLiveViewHandler({
      router: { "/home": homeView },
      htmlPageTemplate: pageTemplate,
      signingSecret: "node-serve-secret",
    });

    const handle = serveNode(handler, {
      port: 0,
      hostname: "127.0.0.1",
      async onFallback(req) {
        const url = new URL(req.url);
        if (url.pathname === "/multi-cookie") {
          const headers = new Headers({ "content-type": "text/plain" });
          headers.append("set-cookie", "a=1; Path=/; HttpOnly");
          headers.append("set-cookie", "b=2; Path=/; SameSite=Lax");
          return new Response("ok", { status: 200, headers });
        }
        if (url.pathname === "/echo" && req.method === "POST") {
          const body = await req.text();
          return new Response(JSON.stringify({ proto: url.protocol, body }), {
            status: 200,
            headers: { "content-type": "application/json" },
          });
        }
        if (url.pathname === "/empty") {
          return new Response(null, { status: 204 });
        }
        return undefined;
      },
    });

    await new Promise<void>((resolve) => {
      if (handle.server.listening) resolve();
      else handle.server.once("listening", () => resolve());
    });

    try {
      const { port } = handle.server.address() as AddressInfo;
      const base = `http://127.0.0.1:${port}`;

      const cookieRes = await fetch(`${base}/multi-cookie`);
      expect(cookieRes.status).toBe(200);
      expect(cookieRes.headers.getSetCookie()).toEqual([
        "a=1; Path=/; HttpOnly",
        "b=2; Path=/; SameSite=Lax",
      ]);

      const postRes = await fetch(`${base}/echo`, {
        method: "POST",
        headers: {
          "content-type": "text/plain",
          "x-forwarded-proto": "https, http",
        },
        body: "hello-post-body",
      });
      expect(postRes.status).toBe(200);
      expect(await postRes.json()).toEqual({
        proto: "https:",
        body: "hello-post-body",
      });

      const emptyRes = await fetch(`${base}/empty`);
      expect(emptyRes.status).toBe(204);
      expect(await emptyRes.text()).toBe("");
    } finally {
      await handle.close();
    }
  });
});
