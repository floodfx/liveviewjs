import { createLiveView, html, safe } from "../server";
import { TestWsAdaptor } from "../server/test/wsAdaptor";
import { createLiveViewHandler, MemorySessionStore, parseCookies, WebHmacSerDe } from "./index";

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
});
