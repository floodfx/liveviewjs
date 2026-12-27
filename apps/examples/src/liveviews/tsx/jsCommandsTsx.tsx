import { createLiveView, JS } from "liveviewjs";

export type TsxJsDrawerContext = {
  savedLabel: string;
};

export type TsxJsDrawerEvents = { type: "save-drawer"; mode: string };

const openDrawer = JS.pushFocus()
  .show({ to: "#drawer", transition: "fade-in" })
  .setAttribute(["aria-expanded", "true"], { to: "#drawer" })
  .focusFirst({ to: "#drawer" });

const closeDrawer = JS.hide({ to: "#drawer", transition: "fade-out" })
  .setAttribute(["aria-expanded", "false"], { to: "#drawer" })
  .popFocus();

const saveAndHighlight = JS.push("save-drawer", { value: { mode: "instant" } })
  .addClass("is-saved", { to: "#drawer" })
  .toggleAttribute(["data-saved", "true", "false"], { to: "#drawer" });

export const tsxJsDrawerLiveView = createLiveView<TsxJsDrawerContext, TsxJsDrawerEvents>({
  mount(socket) {
    socket.assign({ savedLabel: "unsaved" });
  },
  handleEvent(event, socket) {
    if (event.type === "save-drawer") {
      socket.assign({ savedLabel: `saved:${event.mode}` });
    }
  },
  render(ctx) {
    return (
      <section class="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <h1>JS Commands Drawer</h1>
        <p id="saved-label" class="mb-4 font-mono text-sm text-slate-600">
          {ctx.savedLabel}
        </p>
        <button id="open-drawer" type="button" phx-click={openDrawer}>
          Open drawer
        </button>
        <aside
          id="drawer"
          class="drawer mt-4 flex max-w-md flex-col gap-3 rounded-xl border border-slate-300 bg-slate-50 p-5"
          style="display: none;"
          aria-expanded="false"
          phx-click-away={closeDrawer}
          phx-window-keydown={closeDrawer}
          phx-key="escape">
          <input id="drawer-search" type="text" placeholder="Filter settings..." />
          <div class="flex flex-wrap gap-2">
            <button id="save-drawer" type="button" phx-click={saveAndHighlight}>
              Save
            </button>
            <button id="close-drawer" type="button" phx-click={closeDrawer}>
              Close
            </button>
          </div>
        </aside>
      </section>
    );
  },
});
