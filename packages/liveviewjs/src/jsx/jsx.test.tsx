import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import esbuild from "esbuild";
import {
  __jsxAttr,
  __jsxChild,
  __jsxComponent,
  __jsxSpread,
  createLiveView,
  CsrfInput,
  deepDiff,
  encodeTemplateStatics,
  EventName,
  html,
  HtmlSafeString,
  HttpLiveComponentSocket,
  HttpLiveViewSocket,
  Link,
  LiveViewContextOf,
  LiveViewEventOf,
  LiveViewFC,
  LiveViewInfoOf,
  LiveViewMeta,
  LiveViewRouter,
  LiveViewSocket,
} from "liveviewjs";
import { Fragment, jsx, jsxDEV, jsxs, JSXChild } from "liveviewjs/jsx-runtime";
import { cleanJsxText, compileTsxToLiveView, liveViewEsbuildPlugin, liveViewVitePlugin } from "liveviewjs/vite";

function evaluateCompiledTsx<T>(tsxSource: string, extraScope: Record<string, unknown> = {}): T {
  const { code } = compileTsxToLiveView(tsxSource, "fixture.tsx");
  // Strip the generated liveviewjs import and bind helpers directly for eval
  const withoutImport = code.replace(/^import\s+\{[^}]*\}\s+from\s+"liveviewjs";\n/, "");
  const js = esbuild.transformSync(withoutImport, {
    loader: "ts",
    format: "cjs",
    target: "node22",
  }).code;

  const exportsObj: Record<string, unknown> = {};
  const moduleObj = { exports: exportsObj };
  const fn = new Function(
    "exports",
    "module",
    "html",
    "__jsxChild",
    "__jsxAttr",
    "__jsxSpread",
    "__jsxComponent",
    ...Object.keys(extraScope),
    js
  );
  fn(
    exportsObj,
    moduleObj,
    html,
    __jsxChild,
    __jsxAttr,
    __jsxSpread,
    __jsxComponent,
    ...Object.values(extraScope)
  );
  return moduleObj.exports as T;
}

describe("Native TSX / JSX runtime & compile-time static hoisting", () => {
  it("infers callback types automatically on createLiveView with TSX render", async () => {
    type CounterCtx = { count: number; status: "idle" | "synced" };
    type CounterEvents = { type: "inc"; delta?: string } | { type: "reset" };
    type CounterInfos = { type: "synced"; value: number };

    const view = createLiveView<CounterCtx, CounterEvents, CounterInfos>({
      mount(socket) {
        socket.assign({ count: 0, status: "idle" });
      },
      handleParams(_url, socket) {
        socket.assign({ status: "idle" });
      },
      handleEvent(event, socket) {
        if (event.type === "inc") {
          const delta = Number(event.delta ?? 1);
          const next = socket.context.count + delta;
          socket.assign({ count: next });
          socket.sendInfo({ type: "synced", value: next });
        } else {
          socket.assign({ count: 0 });
        }
      },
      handleInfo(info, socket) {
        if (info.type === "synced") {
          socket.assign({ status: "synced", count: info.value });
        }
      },
      render(ctx) {
        return (
          <main id="counter" className="card" data-status={ctx.status}>
            <output id="count">{ctx.count}</output>
            <button type="button" phx-click="inc" phx-value-delta={2} phx-debounce={100}>
              +2
            </button>
          </main>
        );
      },
    });

    const rendered = await view.render(
      { count: 3, status: "synced" },
      {} as LiveViewMeta<CounterEvents>
    );
    expect(rendered).toBeInstanceOf(HtmlSafeString);
    expect(rendered.toString()).toBe(
      '<main id="counter" class="card" data-status="synced"><output id="count">3</output><button type="button" phx-click="inc" phx-value-delta="2" phx-debounce="100">+2</button></main>'
    );

    // Verify mount/handleEvent/handleInfo type compatibility at runtime
    const assigned: Partial<CounterCtx>[] = [];
    const infos: CounterInfos[] = [];
    let currentCtx: CounterCtx = { count: 1, status: "idle" };
    const mockSocket = {
      get context() {
        return currentCtx;
      },
      assign(next: Partial<CounterCtx> | ((ctx: Readonly<CounterCtx>) => Partial<CounterCtx>)) {
        const patch = typeof next === "function" ? next(currentCtx) : next;
        assigned.push(patch);
        currentCtx = { ...currentCtx, ...patch };
      },
      sendInfo(info: CounterInfos) {
        infos.push(info);
      },
    } as unknown as LiveViewSocket<CounterCtx, CounterInfos>;

    await view.handleEvent({ type: "inc", delta: "2" }, mockSocket);
    expect(assigned[0]).toEqual({ count: 3 });
    expect(infos[0]).toEqual({ type: "synced", value: 3 });
  });

  it("supports functional socket.assign updaters, 4th TParams generic, and utility types", async () => {
    type ItemCtx = { itemId: string; tab: string; count: number };
    type ItemEvents = { type: "bump" } | { type: "reset" };
    type ItemInfos = { type: "sync"; total: number };
    type ItemParams = { itemId: string; tab?: string };

    const itemView = createLiveView<ItemCtx, ItemEvents, ItemInfos, ItemParams>({
      mount(socket, _session, params) {
        const id: string = params.itemId;
        const tab: string = params.tab ?? "overview";
        socket.assign({ itemId: id, tab, count: 1 });
        socket.assign((ctx) => ({ count: ctx.count + 4 }));
      },
      handleEvent(event, socket) {
        if (event.type === "bump") {
          socket.assign((ctx) => ({ count: ctx.count + 1 }));
        } else {
          socket.assign({ count: 0 });
        }
      },
      render(ctx) {
        return (
          <section data-id={ctx.itemId} data-tab={ctx.tab}>
            <output>{ctx.count}</output>
          </section>
        );
      },
    });

    // Type-level assertions checked by Go-native tsc 7.1.2
    type ExtractedCtx = LiveViewContextOf<typeof itemView>;
    type ExtractedEvent = LiveViewEventOf<typeof itemView>;
    type ExtractedInfo = LiveViewInfoOf<typeof itemView>;
    const sampleCtx: ExtractedCtx = { itemId: "42", tab: "metrics", count: 5 };
    const sampleEvent: ExtractedEvent = { type: "bump" };
    const sampleInfo: ExtractedInfo = { type: "sync", total: 5 };
    const eventName: EventName<ExtractedEvent> = sampleEvent.type;
    expect(eventName).toBe("bump");
    expect(sampleInfo.total).toBe(5);

    // Assignable to LiveViewRouter cleanly with narrow TParams
    const router: LiveViewRouter = { "/items/:itemId": itemView };
    expect(router["/items/:itemId"]).toBe(itemView);

    // Runtime verification of functional assign on HttpLiveViewSocket and HttpLiveComponentSocket
    const lvSocket = new HttpLiveViewSocket<ItemCtx, ItemInfos>("lv-1", new URL("http://localhost/items/42?tab=metrics"));
    await itemView.mount(lvSocket, {}, { itemId: "42", tab: "metrics", _csrf_token: "csrf", _mounts: -1 });
    expect(lvSocket.context).toEqual(sampleCtx);

    const lcSocket = new HttpLiveComponentSocket<{ clicks: number }>("lv-1", { clicks: 2 });
    lcSocket.assign((prev) => ({ clicks: prev.clicks * 3 }));
    expect(lcSocket.context.clicks).toBe(6);

    // LiveViewFC typed component helper
    const Badge: LiveViewFC<{ label: string }> = ({ label, children }) => (
      <span className="badge">
        {label}: {children}
      </span>
    );
    expect((<Badge label="count">{5}</Badge>).toString()).toBe('<span class="badge">count: 5</span>');
  });

  it("escapes XSS in dynamic text and attribute values", () => {
    const evil = `<script>alert("xss")</script>`;
    const el = (
      <div title={evil} data-raw={evil}>
        {evil}
      </div>
    );
    const out = el.toString();
    expect(out).not.toContain("<script>");
    expect(out).toContain("&lt;script&gt;");
    expect(out).toContain("&quot;xss&quot;");
  });

  it("normalizes className/htmlFor, renders void elements, and drops falsy children/attrs", () => {
    const show = false;
    const el = (
      <form className="signup">
        <label htmlFor="email">Email</label>
        <input id="email" type="email" required disabled={false} />
        <br />
        {show && <span id="hidden">Hidden</span>}
        {null}
        {undefined}
        {true}
      </form>
    );
    expect(el.toString()).toBe(
      '<form class="signup"><label for="email">Email</label><input id="email" type="email" required><br></form>'
    );
  });

  it("renders Fragment and typed function components cleanly", () => {
    interface CardProps {
      title: string;
      highlighted?: boolean;
      children?: JSXChild;
    }

    function Card({ title, highlighted, children }: CardProps) {
      return (
        <section className={highlighted ? "card active" : "card"}>
          <h2>{title}</h2>
          <div class="body">{children}</div>
        </section>
      );
    }

    const view = (
      <>
        <Card title="Welcome" highlighted>
          <p>Hello LiveViewJS</p>
        </Card>
      </>
    );

    expect(view).toBeInstanceOf(HtmlSafeString);
    expect(view.toString()).toBe(
      '<section class="card active"><h2>Welcome</h2><div class="body"><p>Hello LiveViewJS</p></div></section>'
    );

    const SlottedPanel: LiveViewFC<{ title: string; header?: JSXChild; footer?: JSXChild }> = ({
      title,
      header,
      footer,
      children,
    }) => (
      <section class="panel">
        <header>{header ?? <h2>{title}</h2>}</header>
        <div class="body">{children}</div>
        {footer && <footer>{footer}</footer>}
      </section>
    );

    const slotted = (
      <SlottedPanel
        title="Ignored"
        header={<span class="custom-header">Custom</span>}
        footer={<small>Updated now</small>}
      >
        <p>Main slot content</p>
      </SlottedPanel>
    );
    expect(slotted.toString()).toBe(
      '<section class="panel"><header><span class="custom-header">Custom</span></header><div class="body"><p>Main slot content</p></div><footer><small>Updated now</small></footer></section>'
    );
    expect(slotted.isRoot).toBe(true);

    const csrfEl = <CsrfInput token="tok-123" />;
    expect(csrfEl.toString()).toBe('<input type="hidden" name="_csrf_token" value="tok-123">');

    const patchLink = (
      <Link id="go-details" patch="/items?tab=details">
        Details
      </Link>
    );
    expect(patchLink.toString()).toBe(
      '<a href="/items?tab=details" data-phx-link="patch" data-phx-link-state="push" id="go-details">Details</a>'
    );
    expect(patchLink.isRoot).toBe(true);

    const navLink = (
      <Link navigate="/dest" replace className="nav-btn">
        Next
      </Link>
    );
    expect(navLink.toString()).toBe(
      '<a href="/dest" data-phx-link="redirect" data-phx-link-state="replace" class="nav-btn">Next</a>'
    );

    const hrefLink = <Link href="https://example.com">External</Link>;
    expect(hrefLink.toString()).toBe('<a href="https://example.com">External</a>');
  });

  it("produces flat statics and LiveView comprehensions { d, s } in compiled TSX and runtime jsx-runtime", () => {
    const items = ["alpha", "beta"];
    // Compiled by jest.transform.cjs via compileTsxToLiveView
    const compiledView = (
      <ul id="items">
        {items.map((item) => (
          <li>{item}</li>
        ))}
      </ul>
    );
    expect(compiledView.partsTree()).toEqual({
      "0": {
        d: [["alpha"], ["beta"]],
        s: ["<li>", "</li>"],
      },
      s: ['<ul id="items">', "</ul>"],
    });

    // Zero-plugin runtime jsx-runtime
    const runtimeView = jsx("ul", {
      id: "items",
      children: items.map((item) => jsx("li", { children: item })),
    });
    expect(runtimeView.partsTree()).toEqual({
      "0": ' id="items"',
      "1": {
        d: [["alpha"], ["beta"]],
        s: ["<li>", "</li>"],
      },
      s: ["<ul", ">", "</ul>"],
    });
  });

  it("produces minimal deepDiff payloads across re-renders in both compiled TSX and runtime JSX", () => {
    const renderCompiled = (count: number, active: boolean) => (
      <div id="box" className={active ? "on" : "off"}>
        <span id="val">{count}</span>
      </div>
    );
    expect(deepDiff(renderCompiled(0, false).partsTree(), renderCompiled(1, false).partsTree())).toEqual({
      "1": "1",
    });

    const renderRuntime = (count: number, active: boolean) =>
      jsx("div", {
        id: "box",
        className: active ? "on" : "off",
        children: jsx("span", { id: "val", children: count }),
      });
    expect(deepDiff(renderRuntime(0, false).partsTree(), renderRuntime(1, false).partsTree())).toEqual({
      "2": {
        "1": "1",
      },
    });
  });

  it("supports jsx, jsxs, jsxDEV, and Fragment runtime entrypoints directly", () => {
    const a = jsx("span", { children: "one" });
    const b = jsxs("div", { children: [a, jsxDEV("em", { children: "two" }, undefined, false)] });
    const f = Fragment({ children: [b, null, false] });
    expect(f.toString()).toBe("<div><span>one</span><em>two</em></div>");
  });

  describe("Standard JSX whitespace rules (cleanJsxText)", () => {
    it("strips multi-line indentation between tags while preserving inline spaces and explicit {' '}", () => {
      expect(cleanJsxText("\n    ")).toBe("");
      expect(cleanJsxText("\n    Details: ")).toBe("Details: ");
      expect(cleanJsxText(" ")).toBe(" ");
      expect(cleanJsxText("\n  Hello\n\tworld\n")).toBe("Hello world");

      const summary = "expanded";
      const multiline = (
        <section id="details" data-oracle-state="details">
          <p>
            Details: {summary}
          </p>
        </section>
      );
      expect(multiline.toString()).toBe(
        '<section id="details" data-oracle-state="details"><p>Details: expanded</p></section>'
      );

      const inlineSpaced = (
        <div>
          <span>A</span> <span>B</span>{" "}<span>C</span>
        </div>
      );
      expect(inlineSpaced.toString()).toBe("<div><span>A</span> <span>B</span> <span>C</span></div>");
    });
  });

  describe("compileTsxToLiveView static hoisting transform", () => {
    it("hoists static intrinsic elements & attributes into a single flat statics array", () => {
      const source = `
export function render(ctx: { connection: string; count: number }) {
  return (
    <main id="oracle-root" data-capability-id="protocol.lifecycle.basic">
      <h1>Protocol lifecycle</h1>
      <p id="connection-state">{ctx.connection}</p>
      <output id="count">{ctx.count}</output>
      <button id="increment" type="button" phx-click="increment">Increment</button>
    </main>
  );
}
`;
      const { code, transformed } = compileTsxToLiveView(source, "basic.tsx");
      expect(transformed).toBe(true);
      expect(code).toContain('import { __jsxChild, html } from "liveviewjs";');
      expect(code).toContain("html`<main");

      const mod = evaluateCompiledTsx<{
        render: (ctx: { connection: string; count: number }) => HtmlSafeString;
      }>(source);

      const first = mod.render({ connection: "connected", count: 0 });
      const encoded = encodeTemplateStatics(first.partsTree(), true);

      expect(encoded).toEqual({
        "0": "connected",
        "1": "0",
        p: {
          "0": [
            '<main id="oracle-root" data-capability-id="protocol.lifecycle.basic"><h1>Protocol lifecycle</h1><p id="connection-state">',
            '</p><output id="count">',
            '</output><button id="increment" type="button" phx-click="increment">Increment</button></main>',
          ],
        },
        r: 1,
        s: 0,
      });

      const second = mod.render({ connection: "connected", count: 1 });
      expect(deepDiff(first.partsTree(), second.partsTree())).toEqual({ "1": "1" });
    });

    it("handles comprehensions, conditional branches, dynamic/spread attrs, components, and template escapes", () => {
      const source = `
function Badge(props: { label: string; children?: any }) {
  return <span className="badge">{props.label}:{props.children}</span>;
}

export function render(ctx: { items: string[]; show: boolean; cls: string; extra: Record<string, string> }) {
  return (
    <section className={ctx.cls} {...ctx.extra} data-note="a\`b \${literal}">
      <p>Backtick \` and \\slash</p>
      <Badge label="count">{ctx.items.length}</Badge>
      <input type="text" disabled />
      <ul>
        {ctx.items.map((item) => (
          <li key={item} className="row">{item}</li>
        ))}
      </ul>
      {ctx.show && (
        <aside id="details">
          <p>Expanded</p>
        </aside>
      )}
    </section>
  );
}
`;
      const mod = evaluateCompiledTsx<{
        render: (ctx: {
          items: string[];
          show: boolean;
          cls: string;
          extra: Record<string, string>;
        }) => HtmlSafeString;
      }>(source);

      const rendered = mod.render({
        items: ["alpha", "beta"],
        show: true,
        cls: "panel",
        extra: { "data-test": "ok" },
      });

      const htmlStr = rendered.toString();
      expect(htmlStr).toContain('<section class="panel" data-test="ok" data-note="a`b ${literal}">');
      expect(htmlStr).toContain("<p>Backtick ` and \\slash</p>");
      expect(htmlStr).toContain('<span class="badge">count:2</span>');
      expect(htmlStr).toContain('<input type="text" disabled>');
      expect(htmlStr).toContain('<li class="row">alpha</li><li class="row">beta</li>');
      expect(htmlStr).toContain('<aside id="details"><p>Expanded</p></aside>');

      // Verify comprehension shape inside partsTree
      const parts = rendered.partsTree();
      expect(parts["3"]).toEqual({
        d: [["alpha"], ["beta"]],
        s: ['<li class="row">', "</li>"],
      });
    });

    it("liveViewVitePlugin transforms .tsx files and skips non-JSX files", () => {
      const plugin = liveViewVitePlugin();
      expect(plugin.transform("export const x = 1;", "plain.ts")).toBeNull();
      expect(plugin.transform("export const x = 1;", "nojsx.tsx")).toBeNull();
      const res = plugin.transform("export const view = () => <p>Hello</p>;", "hello.tsx?v=1");
      expect(res?.code).toContain("html`<p>Hello</p>`");
    });

    it("liveViewEsbuildPlugin loads and compiles .tsx and .jsx files", async () => {
      const dir = mkdtempSync(join(tmpdir(), "lvjs-esbuild-"));
      try {
        const tsxPath = join(dir, "sample.tsx");
        const jsxPath = join(dir, "sample.jsx");
        writeFileSync(tsxPath, "export const A = () => <><div /><span /></>;");
        writeFileSync(jsxPath, "export const B = (p) => <Card {...p} />;");

        let registeredCallback:
          | ((args: { path: string }) => Promise<{ contents: string; loader: "ts" | "js" } | null | undefined>)
          | undefined;
        const plugin = liveViewEsbuildPlugin();
        plugin.setup({
          onLoad(_opts, cb) {
            registeredCallback = cb;
          },
        });
        expect(registeredCallback).toBeDefined();
        const tsxOut = await registeredCallback!({ path: tsxPath });
        expect(tsxOut?.loader).toBe("ts");
        expect(tsxOut?.contents).toContain("html`<div></div><span></span>`");

        const jsxOut = await registeredCallback!({ path: jsxPath });
        expect(jsxOut?.loader).toBe("js");
        expect(jsxOut?.contents).toContain("__jsxComponent(Card, { ...(p) })");
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    });

    it("handles heterogeneous child arrays, empty fragments, spread edge cases, and non-HtmlSafeString components", () => {
      expect(__jsxSpread(null).toString()).toBe("");
      expect(__jsxSpread({ a: "1", b: true, c: false, key: "k", children: "ignored" }).toString()).toBe(' a="1" b');
      expect(__jsxChild([null, false, [undefined, true]])).toBe("");
      const mixed = __jsxChild(["hello ", <strong>world</strong>, <em>!</em>]) as HtmlSafeString;
      expect(mixed).toBeInstanceOf(HtmlSafeString);
      expect(mixed.toString()).toBe("hello <strong>world</strong><em>!</em>");
      expect(Fragment({}).toString()).toBe("");
      expect(Fragment({ children: "plain" }).toString()).toBe("plain");
      expect(jsx("div", {}).toString()).toBe("<div></div>");
      expect(jsxs("div", { children: [] }).toString()).toBe("<div></div>");
      expect(jsx("br", { className: "sep" }).toString()).toBe('<br class="sep">');
      const PlainComp = () => "text" as unknown as HtmlSafeString;
      expect(__jsxComponent(PlainComp, {}).toString()).toBe("text");
    });
  });
});
