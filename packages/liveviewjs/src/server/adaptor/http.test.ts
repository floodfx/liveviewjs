import {
  AnyLiveContext,
  BaseLiveComponent,
  BaseLiveView,
  createLiveComponent,
  createLiveView,
  LiveComponentMeta,
  LiveViewMeta,
  LiveViewMountParams,
  LiveViewTemplate,
} from "../live";
import { SessionData } from "../session";
import { LiveViewSocket } from "../socket";
import { html } from "../templates";
import { CsrfGenerator } from "./csrfGen";
import { handleHttpLiveView, HttpRequestAdaptor } from "./http";
import { IdGenerator } from "./idGen";
import { JsonSerDe } from "./jsonSerDe";
import { SessionFlashAdaptor } from "./sessionFlashAdaptor";

const idGen: IdGenerator = (id?: string) => id || "id";
const csrfGen: CsrfGenerator = (csrf?: string) => csrf || "csrf";

describe("test http adaptor", () => {
  it("adapts to http live views", async () => {
    const view = await handleHttpLiveView(
      idGen,
      csrfGen,
      new TestLiveView(),
      new TestHttpAdaptor(),
      (pageTitleDefault, csrfToken, content) => {
        return html`<main>${content}</main>`;
      },
      {}
    );

    expect(view).toMatchSnapshot();
  });

  it("handles redirect in mount", async () => {
    const redirectM = true;
    const adaptor = new TestHttpAdaptor();
    const view = await handleHttpLiveView(
      idGen,
      csrfGen,
      new TestLiveView(redirectM),
      adaptor,
      (pageTitleDefault, csrfToken, content) => {
        return html`<main>${content}</main>`;
      },
      {}
    );

    expect(adaptor.redirect).toEqual("/redirectM");
    expect(view).toBeUndefined();
  });

  it("handles redirect in HP", async () => {
    const redirectM = false;
    const redirectHP = true;
    const adaptor = new TestHttpAdaptor();
    const view = await handleHttpLiveView(
      idGen,
      csrfGen,
      new TestLiveView(redirectM, redirectHP),
      adaptor,
      (pageTitleDefault, csrfToken, content) => {
        return html`<main>${content}</main>`;
      },
      {}
    );

    expect(adaptor.redirect).toEqual("/redirectHP");
    expect(view).toBeUndefined();
  });

  it("shows live component", async () => {
    const redirectM = false;
    const redirectHP = false;
    const showLiveComponent = true;
    const adaptor = new TestHttpAdaptor();
    const view = await handleHttpLiveView(
      idGen,
      csrfGen,
      new TestLiveView(redirectM, redirectHP, showLiveComponent),
      adaptor,
      (pageTitleDefault, csrfToken, content) => {
        return html`<main>${content}</main>`;
      },
      {}
    );

    expect(view).toMatchSnapshot();
  });

  it("shows live stateless component", async () => {
    const redirectM = false;
    const redirectHP = false;
    const showLiveComponent = true;
    const adaptor = new TestHttpAdaptor();
    const view = await handleHttpLiveView(
      idGen,
      csrfGen,
      testEmptyParamLC,
      adaptor,
      (pageTitleDefault, csrfToken, content) => {
        return html`<main>${content}</main>`;
      },
      {}
    );

    expect(view).toMatchSnapshot();
  });

  it("rendering view inside another template", async () => {
    const redirectM = false;
    const redirectHP = false;
    const showLiveComponent = true;
    const adaptor = new TestHttpAdaptor();
    const view = await handleHttpLiveView(
      idGen,
      csrfGen,
      new TestLiveView(redirectM, redirectHP, showLiveComponent),
      adaptor,
      (pageTitleDefault, csrfToken, content) => {
        return html`<main>${content}</main>`;
      },
      {},
      { title: "Default Title" },
      async (session, content) => {
        const flashAdaptor = new SessionFlashAdaptor();
        const infoFlash = (await flashAdaptor.popFlash(session, "test")) || "";
        return html`<div class="container">
          <p class="flash">test: ${infoFlash}</p>
          ${content}
        </div>`;
      }
    );

    expect(view).toMatchSnapshot();
  });

  it("passes query and path params to mount, exposes meta.csrfToken, and signs data-phx-static", async () => {
    let seenParams: LiveViewMountParams | undefined;
    let seenMetaCsrf: string | undefined;
    const adaptor = new TestHttpAdaptor();
    adaptor.getRequestUrl = () => new URL("http://example.com/test/42?tab=metrics&id=query");

    const lv = createLiveView({
      mount(_socket, _session, params) {
        seenParams = params;
      },
      render(_ctx, meta) {
        seenMetaCsrf = meta.csrfToken;
        return html`<div>${meta.csrfToken}</div>`;
      },
    });

    const rendered = await handleHttpLiveView(
      idGen,
      csrfGen,
      lv,
      adaptor,
      (_title, _csrf, content) => html`<main>${content}</main>`,
      { id: "42" }
    );

    expect(seenParams).toMatchObject({
      tab: "metrics",
      id: "42",
      _csrf_token: "csrf",
      _mounts: -1,
    });
    expect(seenMetaCsrf).toBe("csrf");
    expect(rendered).toContain('data-phx-static="{&quot;v&quot;:&quot;1.2.18&quot;,&quot;id&quot;:&quot;phx-id&quot;}"');
  });

  it("injects data-phx-component on stateful components, omits on stateless, and batch-preloads via live_components", async () => {
    const preloadCalls: Array<Array<Partial<{ label: string; preloaded?: string }>>> = [];
    const cardComponent = createLiveComponent<{ label: string; preloaded?: string }>({
      preload(assignsList) {
        preloadCalls.push(assignsList);
        return assignsList.map((a) => ({ ...a, preloaded: `loaded:${a.label}` }));
      },
      update(socket, assigns) {
        if (assigns) {
          socket.assign(assigns);
        }
      },
      render(ctx, meta) {
        return html`<article class="card">${ctx.preloaded}:${String(meta.myself)}</article>`;
      },
    });

    const lv = createLiveView({
      async render(_ctx, meta) {
        const cards = await meta.live_components!(cardComponent, [
          { id: "a", label: "A" },
          { id: "b", label: "B" },
        ]);
        const stateless = await meta.live_component(cardComponent, { label: "S" });
        return html`<main>${cards}${stateless}</main>`;
      },
    });

    const rendered = await handleHttpLiveView(
      () => "id",
      () => "csrf",
      lv,
      new TestHttpAdaptor(),
      (title, csrf, content) => html`<main>${content}</main>`,
      {}
    );

    expect(preloadCalls).toHaveLength(2);
    expect(preloadCalls[0]).toEqual([{ label: "A" }, { label: "B" }]);
    expect(preloadCalls[1]).toEqual([{ label: "S" }]);
    expect(rendered).toContain('<article data-phx-component="1" class="card">loaded:A:1</article>');
    expect(rendered).toContain('<article data-phx-component="2" class="card">loaded:B:2</article>');
    expect(rendered).toContain('<article class="card">loaded:S:undefined</article>');
  });
});

class TestHttpAdaptor implements HttpRequestAdaptor {
  redirect: string;
  getRequestPath = () => {
    return "/test";
  };
  getRequestUrl = () => {
    return new URL("http://example.com/test");
  };
  onRedirect = (toUrl: string) => {
    this.redirect = toUrl;
  };
  getSerDe = () => {
    return new JsonSerDe();
  };
  getSessionData = () => {
    const session: SessionData = {};
    const flashAdaptor = new SessionFlashAdaptor();
    flashAdaptor.putFlash(session, "test", "test message");
    return session;
  };
}

class TestLiveComponent extends BaseLiveComponent {
  render(context: AnyLiveContext, meta: LiveComponentMeta): LiveViewTemplate {
    return html`<div>Test Live Component: ${meta.myself}</div>`;
  }
}

class TestLiveView extends BaseLiveView {
  redirectM?: boolean;
  redirectHP?: boolean;
  showLiveComponent?: boolean;
  constructor(redirectM: boolean = false, redirectHP: boolean = false, showLiveComponent: boolean = false) {
    super();
    this.redirectM = redirectM;
    this.redirectHP = redirectHP;
    this.showLiveComponent = showLiveComponent;
  }
  override mount(socket: LiveViewSocket<AnyLiveContext>, session: Partial<SessionData>, params: LiveViewMountParams): void {
    if (this.redirectM) {
      socket.pushRedirect("/redirectM");
    }
  }
  override handleParams(url: URL, socket: LiveViewSocket<AnyLiveContext>): void {
    if (this.redirectHP) {
      socket.pushRedirect("/redirectHP");
    }
  }
  async render(context: AnyLiveContext, meta: LiveViewMeta): Promise<LiveViewTemplate> {
    // console.log("showLiveComponent", this.showLiveComponent);
    return html`
      <div>
        Test Live View
        ${this.showLiveComponent
          ? html`<div>${await meta.live_component(new TestLiveComponent(), { id: 1 })}</div>`
          : ""}
      </div>
    `;
  }
}

const testEmptyParamLC = createLiveView({
  render: async (ctx, meta) => {
    return html`<div>${await meta.live_component(new TestLiveComponent())}</div>`;
  },
});
