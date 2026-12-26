import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import ts from "typescript";
import {
  __jsxAttr,
  __jsxChild,
  __jsxComponent,
  __jsxSpread,
  createLiveView,
  deepDiff,
  encodeTemplateStatics,
  html,
  HtmlSafeString,
  LiveViewMeta,
  LiveViewSocket,
} from "liveviewjs";
import { Fragment, jsx, jsxDEV, jsxs, JSXChild } from "liveviewjs/jsx-runtime";
import { compileTsxToLiveView, liveViewEsbuildPlugin, liveViewVitePlugin } from "liveviewjs/vite";

function evaluateCompiledTsx<T>(tsxSource: string, extraScope: Record<string, unknown> = {}): T {
  const { code } = compileTsxToLiveView(tsxSource, "fixture.tsx");
  // Strip the generated liveviewjs import and bind helpers directly for eval
  const withoutImport = code.replace(/^import\s+\{[^}]*\}\s+from\s+"liveviewjs";\n/, "");
  const js = ts.transpileModule(withoutImport, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
    },
  }).outputText;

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
      assign(next: Partial<CounterCtx>) {
        assigned.push(next);
        currentCtx = { ...currentCtx, ...next };
      },
      sendInfo(info: CounterInfos) {
        infos.push(info);
      },
    } as unknown as LiveViewSocket<CounterCtx, CounterInfos>;

    await view.handleEvent({ type: "inc", delta: "2" }, mockSocket);
    expect(assigned[0]).toEqual({ count: 3 });
    expect(infos[0]).toEqual({ type: "synced", value: 3 });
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
  });

  it("produces LiveView comprehensions { d, s } for .map() lists in runtime JSX", () => {
    const items = ["alpha", "beta"];
    const view = (
      <ul id="items">
        {items.map((item) => (
          <li>{item}</li>
        ))}
      </ul>
    );
    const parts = view.partsTree();
    expect(parts).toEqual({
      "0": ' id="items"',
      "1": {
        d: [["alpha"], ["beta"]],
        s: ["<li>", "</li>"],
      },
      s: ["<ul", ">", "</ul>"],
    });
  });

  it("produces minimal deepDiff payloads across re-renders in runtime JSX", () => {
    const render = (count: number, active: boolean) => (
      <div id="box" className={active ? "on" : "off"}>
        <span id="val">{count}</span>
      </div>
    );

    const first = render(0, false).partsTree();
    const second = render(1, false).partsTree();
    const diff = deepDiff(first, second);
    expect(diff).toEqual({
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

  describe("compileTsxToLiveView static hoisting transform", () => {
    it("hoists static intrinsic elements & attributes into a single flat statics array matching Phoenix ~H", () => {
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

      // Exact Phoenix 1.2.18 ~H wire representation byte-for-byte!
      expect(encoded).toEqual({
        "0": "connected",
        "1": "0",
        p: {
          "0": [
            '<main id="oracle-root" data-capability-id="protocol.lifecycle.basic">\n  <h1>Protocol lifecycle</h1>\n  <p id="connection-state">',
            '</p>\n  <output id="count">',
            '</output>\n  <button id="increment" type="button" phx-click="increment">Increment</button>\n</main>',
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
      expect(htmlStr).toContain('<aside id="details">\n  <p>Expanded</p>\n</aside>');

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

        let registeredCallback: ((args: { path: string }) => Promise<{ contents: string; loader: "ts" | "js" } | null | undefined>) | undefined;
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
