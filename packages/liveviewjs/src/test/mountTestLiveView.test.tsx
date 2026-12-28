/** @jsxImportSource liveviewjs */
import { z } from "zod";
import {
  AsyncResult,
  bindInputs,
  createFormFactory,
  createLiveComponent,
  createLiveView,
  getConnectParams,
  JS,
  LiveForm,
  SingleProcessPubSub,
  staticChanged,
} from "../server";
import { mountTestLiveView, parseHtml, querySelector, querySelectorAll } from "./index";

describe("liveviewjs/test — mountTestLiveView in-memory harness", () => {
  it("handles basic clicks, JS.push commands, phx-value-*, pageTitle, pushEvents, and wire diff byte inspection", async () => {
    const counterView = createLiveView<
      { count: number; lastStep: number },
      { type: "inc"; step?: string | number } | { type: "reset" }
    >({
      mount(socket) {
        socket.assign({ count: 0, lastStep: 0 });
        socket.pageTitle("Counter: 0");
      },
      handleEvent(event, socket) {
        if (event.type === "inc") {
          const step = Number(event.step ?? 1);
          const next = socket.context.count + step;
          socket.assign({ count: next, lastStep: step });
          socket.pageTitle(`Counter: ${next}`);
          socket.pushEvent({ type: "counted", value: next });
        } else if (event.type === "reset") {
          socket.assign({ count: 0, lastStep: 0 });
          socket.pageTitle("Counter: 0");
        }
      },
      render(ctx) {
        return (
          <section id="counter-app">
            <h1 id="count">{ctx.count}</h1>
            <span id="last-step">{ctx.lastStep}</span>
            <button id="inc-one" phx-click="inc" phx-value-step="1">
              +1
            </button>
            <button id="inc-five" phx-click={JS.push("inc", { value: { step: 5 } })}>
              +5
            </button>
            <button id="reset" phx-click="reset">
              Reset
            </button>
          </section>
        );
      },
    });

    const view = await mountTestLiveView(counterView);
    try {
      expect(view.text("#count")).toBe("0");
      expect(view.title()).toBe("Counter: 0");
      expect(view.diffs()).toHaveLength(0);
      expect(view.lastDiff()).toBeUndefined();

      await view.click("#inc-one");
      expect(view.text("#count")).toBe("1");
      expect(view.text("#last-step")).toBe("1");
      expect(view.title()).toBe("Counter: 1");
      expect(view.diffs()).toHaveLength(1);

      const firstDiff = view.lastDiff();
      expect(firstDiff).toBeDefined();
      expect(firstDiff!.source).toBe("phx_reply");
      // Incremental diff should NOT resend statics (`s`) and should remain tiny
      expect(firstDiff!.diff.s).toBeUndefined();
      expect(firstDiff!.bytes).toBeGreaterThan(0);
      expect(firstDiff!.bytes).toBeLessThan(120);
      expect(firstDiff!.frameBytes).toBeGreaterThan(firstDiff!.bytes);

      // Click with JS.push encoded command payload
      await view.click("#inc-five");
      expect(view.text("#count")).toBe("6");
      expect(view.text("#last-step")).toBe("5");
      expect(view.title()).toBe("Counter: 6");
      expect(view.diffs()).toHaveLength(2);

      // Click with explicit caller value override
      await view.click("#inc-one", { step: 10 });
      expect(view.text("#count")).toBe("16");
      expect(view.pushEvents()).toEqual([
        { event: "counted", payload: { value: 1 } },
        { event: "counted", payload: { value: 6 } },
        { event: "counted", payload: { value: 16 } },
      ]);

      await view.click("#reset");
      expect(view.text("#count")).toBe("0");
    } finally {
      await view.close();
    }
  });

  it("validates Zod forms with change + submit and Phoenix 1.2.x _unused_* error suppression", async () => {
    const profileSchema = z.object({
      name: z.string().min(2, "Name must be at least 2 chars"),
      email: z.string().email("Invalid email address"),
    });
    type Profile = z.infer<typeof profileSchema>;
    const profileForm = createFormFactory(profileSchema, { as: "profile" });

    const formView = createLiveView<
      { form: LiveForm<Profile>; saved?: Profile },
      { type: "validate"; [key: string]: any } | { type: "save"; [key: string]: any }
    >({
      mount(socket) {
        socket.assign({ form: profileForm.empty() });
      },
      handleEvent(event, socket) {
        if (event.type === "validate") {
          socket.assign({ form: profileForm.validate(event, socket.context.form.data) });
        } else if (event.type === "save") {
          const next = profileForm.submit(event, socket.context.form.data);
          socket.assign({
            form: next,
            ...(next.result ? { saved: next.result } : {}),
          });
        }
      },
      render(ctx) {
        const input = bindInputs(ctx.form);
        return (
          <div>
            <form id="profile-form" phx-change="validate" phx-submit="save">
              <input type="text" {...input("name")} />
              {ctx.form.errors.name ? <span id="err-name">{ctx.form.errors.name}</span> : null}
              <input type="email" {...input("email")} />
              {ctx.form.errors.email ? <span id="err-email">{ctx.form.errors.email}</span> : null}
              <button type="submit">Save</button>
            </form>
            {ctx.saved ? (
              <p id="saved-banner">
                Saved {ctx.saved.name} ({ctx.saved.email})
              </p>
            ) : null}
          </div>
        );
      },
    });

    const view = await mountTestLiveView(formView);
    try {
      expect(view.hasElement("#err-name")).toBe(false);
      expect(view.hasElement("#err-email")).toBe(false);

      // 1. Touch ONLY email with an invalid value -> email error appears, untouched name error is suppressed via _unused_name
      await view.change("#profile-form", { profile: { email: "not-an-email" } });
      expect(view.hasElement("#err-email")).toBe(true);
      expect(view.text("#err-email")).toBe("Invalid email address");
      expect(view.hasElement("#err-name")).toBe(false);

      // 2. Submit with invalid values -> _unused_* omitted, BOTH errors now appear
      await view.submit("#profile-form");
      expect(view.hasElement("#err-name")).toBe(true);
      expect(view.text("#err-name")).toBe("Name must be at least 2 chars");
      expect(view.hasElement("#err-email")).toBe(true);
      expect(view.hasElement("#saved-banner")).toBe(false);

      // 3. Change a specific input directly using selector targeting an input inside the form
      await view.change('input[name="profile[name]"]', "Ada");
      expect(view.hasElement("#err-name")).toBe(false);
      expect(view.hasElement("#err-email")).toBe(true);

      // 4. Submit with valid email override -> saves cleanly
      await view.submit("#profile-form", { profile: { email: "ada@example.com" } });
      expect(view.hasElement("#err-name")).toBe(false);
      expect(view.hasElement("#err-email")).toBe(false);
      expect(view.text("#saved-banner")).toBe("Saved Ada (ada@example.com)");
    } finally {
      await view.close();
    }
  });

  it("targets stateful LiveComponents via phx-target (numeric CID & CSS selector) and pushHook with socket.reply", async () => {
    const widgetComponent = createLiveComponent<
      { id: string; label: string; clicks: number; lastHook: string },
      { type: "bump" } | { type: "ping"; seq: number }
    >({
      mount(socket) {
        socket.assign({
          id: socket.context.id ?? "",
          label: socket.context.label ?? "Widget",
          clicks: 0,
          lastHook: "none",
        });
      },
      update(socket, assigns) {
        if (assigns) {
          socket.assign({
            ...(assigns.id !== undefined ? { id: assigns.id } : {}),
            ...(assigns.label !== undefined ? { label: assigns.label } : {}),
          });
        }
      },
      handleEvent(event, socket) {
        if (event.type === "bump") {
          socket.assign({ clicks: socket.context.clicks + 1 });
        } else if (event.type === "ping") {
          socket.assign({ lastHook: `pong:${event.seq}` });
          socket.reply({ ok: true, label: socket.context.label, echoed: event.seq });
        }
      },
      render(ctx, meta) {
        const slug = ctx.label.toLowerCase();
        return (
          <article id={`widget-${slug}`} className="widget">
            <h2 className="title">{ctx.label}</h2>
            <span className="clicks">{ctx.clicks}</span>
            <span className="hook">{ctx.lastHook}</span>
            <button className="bump-cid" phx-click="bump" phx-target={meta.myself}>
              Bump CID
            </button>
            <button className="bump-sel" phx-click="bump" phx-target={`#widget-${slug}`}>
              Bump Selector
            </button>
          </article>
        );
      },
    });

    const hostView = createLiveView<{ rootReplyCount: number }, { type: "root-ping"; msg: string }>({
      mount(socket) {
        socket.assign({ rootReplyCount: 0 });
      },
      handleEvent(event, socket) {
        if (event.type === "root-ping") {
          const next = socket.context.rootReplyCount + 1;
          socket.assign({ rootReplyCount: next });
          socket.reply({ received: event.msg, count: next });
        }
      },
      async render(ctx, meta) {
        return (
          <main id="host">
            <span id="root-replies">{ctx.rootReplyCount}</span>
            {await meta.live_component(widgetComponent, { id: "alpha", label: "Alpha" })}
            {await meta.live_component(widgetComponent, { id: "beta", label: "Beta" })}
          </main>
        );
      },
    });

    const view = await mountTestLiveView(hostView);
    try {
      expect(view.element("#widget-alpha").attr("data-phx-component")).toBe("1");
      expect(view.element("#widget-beta").attr("data-phx-component")).toBe("2");

      // Click using numeric phx-target={meta.myself}
      await view.click("#widget-alpha .bump-cid");
      expect(view.text("#widget-alpha .clicks")).toBe("1");
      expect(view.text("#widget-beta .clicks")).toBe("0");

      // Click using CSS selector phx-target="#widget-beta"
      await view.click("#widget-beta .bump-sel");
      expect(view.text("#widget-alpha .clicks")).toBe("1");
      expect(view.text("#widget-beta .clicks")).toBe("1");

      // pushHook to root LiveView with socket.reply
      const rootReply = await view.pushHook("root-ping", { msg: "hello" });
      expect(rootReply).toEqual({ received: "hello", count: 1 });
      expect(view.text("#root-replies")).toBe("1");

      // pushHook to LiveComponent by numeric CID
      const comp1Reply = await view.pushHook("ping", { seq: 101 }, 1);
      expect(comp1Reply).toEqual({ ok: true, label: "Alpha", echoed: 101 });
      expect(view.text("#widget-alpha .hook")).toBe("pong:101");

      // pushHook to LiveComponent by CSS selector
      const comp2Reply = await view.pushHook("ping", { seq: 202 }, "#widget-beta .hook");
      expect(comp2Reply).toEqual({ ok: true, label: "Beta", echoed: 202 });
      expect(view.text("#widget-beta .hook")).toBe("pong:202");
    } finally {
      await view.close();
    }
  });

  it("reconstructs LiveView streams (stream, streamInsert, streamDeleteByDomId, reset)", async () => {
    interface Msg {
      id: number;
      body: string;
    }

    const streamView = createLiveView<
      { nextId: number },
      | { type: "append" }
      | { type: "prepend" }
      | { type: "update-first" }
      | { type: "delete"; dom_id: string }
      | { type: "reset" }
    >({
      mount(socket) {
        socket.assign({ nextId: 3 });
        socket.stream<Msg>("messages", [
          { id: 1, body: "First" },
          { id: 2, body: "Second" },
        ]);
      },
      handleEvent(event, socket) {
        if (event.type === "append") {
          const id = socket.context.nextId;
          socket.assign({ nextId: id + 1 });
          socket.streamInsert<Msg>("messages", { id, body: `Msg ${id}` });
        } else if (event.type === "prepend") {
          const id = socket.context.nextId;
          socket.assign({ nextId: id + 1 });
          socket.streamInsert<Msg>("messages", { id, body: `Top ${id}` }, { at: 0 });
        } else if (event.type === "update-first") {
          socket.streamInsert<Msg>("messages", { id: 1, body: "First (edited)" });
        } else if (event.type === "delete") {
          socket.streamDeleteByDomId("messages", event.dom_id);
        } else if (event.type === "reset") {
          socket.stream<Msg>("messages", [{ id: 99, body: "Fresh" }], { reset: true });
        }
      },
      render(_ctx, meta) {
        return (
          <div>
            <ul id="messages" phx-update="stream">
              {meta.streams.messages.map(([domId, msg]) => (
                <li id={domId} className="msg">
                  {msg.body}
                </li>
              ))}
            </ul>
            <button id="append" phx-click="append">
              Append
            </button>
            <button id="prepend" phx-click="prepend">
              Prepend
            </button>
            <button id="edit-1" phx-click="update-first">
              Edit 1
            </button>
            <button id="del-2" phx-click="delete" phx-value-dom_id="messages-2">
              Delete 2
            </button>
            <button id="reset" phx-click="reset">
              Reset
            </button>
          </div>
        );
      },
    });

    const view = await mountTestLiveView(streamView);
    try {
      expect(view.elements("#messages > li").map((el) => el.text())).toEqual(["First", "Second"]);

      await view.click("#append");
      expect(view.elements("#messages > li").map((el) => el.text())).toEqual([
        "First",
        "Second",
        "Msg 3",
      ]);

      await view.click("#prepend");
      expect(view.elements("#messages > li").map((el) => el.text())).toEqual([
        "Top 4",
        "First",
        "Second",
        "Msg 3",
      ]);

      // In-place update preserves existing DOM order
      await view.click("#edit-1");
      expect(view.elements("#messages > li").map((el) => el.text())).toEqual([
        "Top 4",
        "First (edited)",
        "Second",
        "Msg 3",
      ]);

      // Delete by domId
      await view.click("#del-2");
      expect(view.elements("#messages > li").map((el) => el.text())).toEqual([
        "Top 4",
        "First (edited)",
        "Msg 3",
      ]);
      expect(view.hasElement("#messages-2")).toBe(false);

      // Reset stream
      await view.click("#reset");
      expect(view.elements("#messages > li").map((el) => el.text())).toEqual(["Fresh"]);
    } finally {
      await view.close();
    }
  });

  it("supports assignAsync loading state followed by flush() settlement", async () => {
    let resolveFetch!: (val: { username: string }) => void;
    const pendingFetch = new Promise<{ username: string }>((resolve) => {
      resolveFetch = resolve;
    });

    const asyncView = createLiveView<{ user: AsyncResult<{ username: string }> }>({
      mount(socket) {
        socket.assignAsync("user", async () => pendingFetch);
      },
      render(ctx) {
        return (
          <div id="profile">
            {ctx.user.loading ? (
              <span id="loading">Loading user...</span>
            ) : ctx.user.ok && ctx.user.result ? (
              <span id="username">{ctx.user.result.username}</span>
            ) : (
              <span id="failed">Failed</span>
            )}
          </div>
        );
      },
    });

    const view = await mountTestLiveView(asyncView);
    try {
      // Immediately after mount, async task has not resolved yet -> loading state
      expect(view.hasElement("#loading")).toBe(true);
      expect(view.hasElement("#username")).toBe(false);

      // Settle promise and flush wire diff
      resolveFetch({ username: "grace-hopper" });
      await view.flush({ until: () => view.hasElement("#username") });

      expect(view.hasElement("#loading")).toBe(false);
      expect(view.text("#username")).toBe("grace-hopper");
      expect(view.lastDiff()?.source).toBe("diff");
    } finally {
      await view.close();
    }
  });

  it("supports patch(), followRedirect() with flash transfer, sendInfo(), PubSub, layouts, staticManifest, and close() cleanup", async () => {
    const pubSub = new SingleProcessPubSub({ isolated: true });
    const shutdownLog: string[] = [];

    const sourceView = createLiveView<
      { tab: string; notes: string[]; stale: boolean; clientFlag: unknown },
      { type: "go-dest" } | { type: "server-patch" },
      { type: "note"; text: string }
    >({
      async mount(socket) {
        await socket.subscribe("room:test");
        socket.assign({
          tab: "all",
          notes: [],
          stale: staticChanged(socket),
          clientFlag: getConnectParams(socket)?.flag,
        });
      },
      handleParams(url, socket) {
        socket.assign({ tab: url.searchParams.get("tab") ?? "all" });
      },
      async handleEvent(event, socket) {
        if (event.type === "go-dest") {
          await socket.putFlash("info", "Moved to destination!");
          await socket.pushNavigate("/dest/42");
        } else if (event.type === "server-patch") {
          await socket.pushPatch("/source", new URLSearchParams({ tab: "pinned" }));
        }
      },
      handleInfo(info, socket) {
        if (info.type === "note") {
          socket.assign({ notes: [...socket.context.notes, info.text] });
        }
      },
      shutdown(id) {
        shutdownLog.push(id);
      },
      render(ctx) {
        return (
          <div id="source">
            <span id="tab">{ctx.tab}</span>
            <span id="stale">{String(ctx.stale)}</span>
            <span id="flag">{String(ctx.clientFlag)}</span>
            <ul id="notes">
              {ctx.notes.map((n) => (
                <li className="note">{n}</li>
              ))}
            </ul>
            <button id="server-patch-btn" phx-click="server-patch">
              Server Patch
            </button>
            <button id="go-dest-btn" phx-click="go-dest">
              Go Dest
            </button>
          </div>
        );
      },
    });

    const destView = createLiveView<{ id: string }>({
      mount(socket, _session, params) {
        socket.assign({ id: String(params.id ?? "none") });
      },
      render(ctx, meta) {
        return (
          <div id="dest">
            <h1 id="dest-id">Item {ctx.id}</h1>
            {meta.flash?.info ? <p id="flash-info">{meta.flash.info}</p> : null}
          </div>
        );
      },
    });

    const shellLayout = ({ children }: { children: any }) => (
      <div id="app-shell" data-layout="shell">
        {children}
      </div>
    );

    const view = await mountTestLiveView(sourceView, {
      url: "/source?tab=open",
      pubSub,
      layouts: [shellLayout],
      params: {
        flag: "canary",
        _track_static: ["http://localhost/assets/app-old.css"],
      },
      staticManifest: {
        "assets/app.css": "assets/app-new.css",
      },
      router: {
        "/source": sourceView,
        "/dest/:id": destView,
      },
    });

    // Initial mount assertions (query params, layout, staticChanged, connectParams)
    expect(view.hasElement("#app-shell[data-layout='shell']")).toBe(true);
    expect(view.text("#tab")).toBe("open");
    expect(view.text("#stale")).toBe("true");
    expect(view.text("#flag")).toBe("canary");
    expect(view.location().pathname).toBe("/source");
    expect(view.location().searchParams.get("tab")).toBe("open");

    // Client-initiated live_patch
    await view.patch("/source?tab=closed");
    expect(view.text("#tab")).toBe("closed");
    expect(view.location().searchParams.get("tab")).toBe("closed");

    // Server-initiated pushPatch
    await view.click("#server-patch-btn");
    expect(view.text("#tab")).toBe("pinned");
    expect(view.location().searchParams.get("tab")).toBe("pinned");

    // Direct sendInfo
    await view.sendInfo({ type: "note", text: "direct-info" });
    expect(view.elements("#notes > li").map((el) => el.text())).toEqual(["direct-info"]);

    // PubSub broadcast + flush
    await pubSub.broadcast("room:test", { type: "note", text: "pubsub-msg" });
    await view.flush();
    expect(view.elements("#notes > li").map((el) => el.text())).toEqual([
      "direct-info",
      "pubsub-msg",
    ]);

    // Trigger live_redirect with flash transfer
    await view.click("#go-dest-btn");
    const pending = view.pendingRedirect();
    expect(pending).toBeDefined();
    expect(pending!.kind).toBe("live_redirect");
    expect(pending!.to).toBe("/dest/42");
    expect(pending!.flashToken).toBeDefined();

    // followRedirect mounts target from router, transfers flash, and shuts down source cleanly
    const followed = await view.followRedirect();
    expect(followed.kind).toBe("live_redirect");
    expect(followed.url.pathname).toBe("/dest/42");
    expect(shutdownLog).toHaveLength(1);
    expect(followed.view).toBeDefined();

    try {
      expect(followed.view!.text("#dest-id")).toBe("Item 42");
      expect(followed.view!.text("#flash-info")).toBe("Moved to destination!");
      expect(followed.view!.hasElement("#app-shell")).toBe(true);
    } finally {
      await followed.view!.close();
    }

    // Calling close() on an already-closed handle is a safe no-op
    await view.close();
  });

  it("returns redirect metadata without mounting when followRedirect() is called without a router", async () => {
    const redirector = createLiveView<{}, { type: "leave" }>({
      async handleEvent(event, socket) {
        if (event.type === "leave") {
          await socket.pushRedirect("/login", undefined, true);
        }
      },
      render() {
        return (
          <button id="go" phx-click="leave">
            Leave
          </button>
        );
      },
    });

    const view = await mountTestLiveView(redirector, { url: "/dashboard" });
    try {
      await view.click("#go");
      const result = await view.followRedirect();
      expect(result.kind).toBe("live_redirect");
      expect(result.to).toBe("/login");
      expect(result.replace).toBe(true);
      expect(result.url.pathname).toBe("/login");
      expect(result.view).toBeUndefined();
    } finally {
      await view.close();
    }
  });

  it("throws clear diagnostics on missing selectors, missing phx-click, no pending redirect, and actions after close()", async () => {
    const simpleView = createLiveView({
      render() {
        return <div id="plain">Hello</div>;
      },
    });

    const view = await mountTestLiveView(simpleView);
    expect(() => view.element("#nope")).toThrow(/No element matched selector "#nope"/);
    await expect(view.click("#plain")).rejects.toThrow(/has no phx-click attribute/);
    await expect(view.followRedirect()).rejects.toThrow(/No pending redirect to follow/);
    await view.close();
    await expect(view.click("#plain")).rejects.toThrow(/closed TestLiveViewHandle/);
  });
});

describe("liveviewjs/test — zero-dependency HTML parser & CSS selector matcher", () => {
  const sampleHtml = `
    <!DOCTYPE html>
    <!-- comment with <div id="fake">ignored</div> -->
    <main id="root" class="page active">
      <img src="/logo.png" alt="Logo > Icon" />
      <hr>
      <form id="f1" data-expr="a > b && c < d" data-tags="alpha beta gamma" data-lang="en-US">
        <input id="in-1" type="text" name="user[name]" value="Ada &amp; &quot;Friends&quot;" disabled>
        <br/>
        <input id="in-2" type="email" name="user[email]" placeholder="you@example.com">
      </form>
      <ul id="list">
        <li class="item first" data-role="nav-link">One &lt;1&gt;</li>
        <li class="item" data-role="nav-btn">Two &#39;2&#39;</li>
        <li class="item" data-role="content">Three &#x2F;3&#x2F;</li>
        <li class="item last" data-role="footer-link">Four</li>
      </ul>
      <div class="outer">
        <div class="mid">
          <span class="leaf">Deep</span>
        </div>
        <span class="leaf">Direct</span>
      </div>
    </main>
  `;

  it("handles void elements, self-closing tags, comments, and quoted '>' in attributes", () => {
    const img = querySelector(sampleHtml, "img");
    expect(img).not.toBeNull();
    expect(img!.attrs.alt).toBe("Logo > Icon");
    expect(img!.html()).toBe('<img src="/logo.png" alt="Logo &gt; Icon">');

    const form = querySelector(sampleHtml, "#f1");
    expect(form).not.toBeNull();
    expect(form!.attrs["data-expr"]).toBe("a > b && c < d");

    const input1 = querySelector(sampleHtml, "#in-1");
    expect(input1).not.toBeNull();
    expect(input1!.attrs.value).toBe('Ada & "Friends"');
    expect(input1!.attr("disabled")).toBe("");
    // Void element `<input>` and `<br/>` must NOT swallow sibling `<input id="in-2">`
    expect(querySelectorAll(sampleHtml, "#f1 > input")).toHaveLength(2);
    expect(querySelector(sampleHtml, "#fake")).toBeNull();
  });

  it("matches descendant (' ') and direct child ('>') combinators accurately", () => {
    expect(querySelectorAll(sampleHtml, ".outer .leaf").map((e) => e.text())).toEqual([
      "Deep",
      "Direct",
    ]);
    expect(querySelectorAll(sampleHtml, ".outer > .leaf").map((e) => e.text())).toEqual(["Direct"]);
    expect(querySelectorAll(sampleHtml, ".outer > .mid > .leaf").map((e) => e.text())).toEqual([
      "Deep",
    ]);
  });

  it("matches :nth-child(n), :first-child, :last-child, and decodes HTML entities in text", () => {
    expect(querySelector(sampleHtml, "#list > li:nth-child(1)")?.text()).toBe("One <1>");
    expect(querySelector(sampleHtml, "#list > li:nth-child(2)")?.text()).toBe("Two '2'");
    expect(querySelector(sampleHtml, "#list > li:nth-child(3)")?.text()).toBe("Three /3/");
    expect(querySelectorAll(sampleHtml, "#list > li:nth-child(odd)").map((e) => e.text())).toEqual([
      "One <1>",
      "Three /3/",
    ]);
    expect(querySelectorAll(sampleHtml, "#list > li:nth-child(even)").map((e) => e.text())).toEqual(
      ["Two '2'", "Four"]
    );
    expect(querySelectorAll(sampleHtml, "#list > li:nth-child(-n+2)").map((e) => e.text())).toEqual(
      ["One <1>", "Two '2'"]
    );
    expect(querySelector(sampleHtml, "#list > li:first-child")?.attrs.class).toBe("item first");
    expect(querySelector(sampleHtml, "#list > li:last-child")?.text()).toBe("Four");
  });

  it("matches attribute selectors (=, *=, ^=, $=, ~=, |=, exists) and comma selector lists", () => {
    expect(querySelector(sampleHtml, "input[disabled]")?.attrs.id).toBe("in-1");
    expect(querySelector(sampleHtml, 'input[name="user[email]"]')?.attrs.id).toBe("in-2");
    expect(querySelectorAll(sampleHtml, "[data-role*='link']").map((e) => e.text())).toEqual([
      "One <1>",
      "Four",
    ]);
    expect(querySelectorAll(sampleHtml, '[data-role^="nav-"]')).toHaveLength(2);
    expect(querySelectorAll(sampleHtml, '[data-role$="-btn"]')).toHaveLength(1);
    expect(querySelector(sampleHtml, '[data-tags~="beta"]')?.attrs.id).toBe("f1");
    expect(querySelector(sampleHtml, '[data-lang|="en"]')?.attrs.id).toBe("f1");

    // Comma selector list with commas inside attribute quotes
    const combo = querySelectorAll(sampleHtml, '#in-1, #list > li:nth-child(4), [data-expr="a, b"]');
    expect(combo.map((e) => e.tag)).toEqual(["input", "li"]);

    // Verify parseHtml root builds expected tree
    const root = parseHtml("<div><span>ok</span></div>");
    expect(root.children).toHaveLength(1);
  });
});
