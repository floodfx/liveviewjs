---
sidebar_position: 1
---

import LiveExample from "@site/src/components/LiveExample";

# Overview

LiveViewJS user events (clicks, etc.) typically trigger a server-side event which updates the state of the LiveView and re-renders the HTML. Sometimes you want to update the DOM immediately on the client without (or in addition to) initiating a server round trip. That is what **JS Commands** are for.

LiveViewJS provides a composable **`JS` command builder** supporting both **static entrypoints** (`JS.show(...)`, `JS.push(...)`) and **fluent chaining** (`JS.show(...).setAttribute(...).focus(...)`), in both **camelCase** and **snake_case**:

- **Visibility & Transitions**: `show`, `hide`, `toggle`, `transition`
- **CSS Classes**: `addClass`/`add_class`, `removeClass`/`remove_class`, `toggleClass`/`toggle_class`
- **Attributes**: `setAttribute`/`set_attribute`, `removeAttribute`/`remove_attribute`, `toggleAttribute`/`toggle_attribute`, `ignoreAttributes`/`ignore_attributes`
- **Focus Management**: `focus`, `focusFirst`/`focus_first`, `pushFocus`/`push_focus`, `popFocus`/`pop_focus`
- **Navigation & Composition**: `navigate`, `patch`, `exec`, `JS.concat`/`.concat`
- **Events & Server Push**: `dispatch`, `push`

All selector-accepting commands support plain CSS selectors (`"#modal"`) as well as scoped selectors: `{ inner: ".menu" }`, `{ closest: ".card" }`, and `{ document: "#modal" }`.

## Native TSX Usage

All `phx-*` binding attributes accept `string | JS | undefined` natively in TSX:

```tsx
import { createLiveView, JS } from "liveviewjs";

const openPanel = JS.show({ to: "#panel" })
  .setAttribute(["aria-expanded", "true"], { to: "#panel" })
  .focus({ to: "#panel-input" });

const toggleCard = JS.toggleClass("highlighted", {
  to: { closest: ".card" },
}).toggleAttribute(["data-state", "open", "closed"], {
  to: { closest: ".card" },
});

const saveOptimistic = JS.push("save", { value: { mode: "fast" } }).addClass(
  "is-active",
  { to: "#panel" }
);

export const drawerLiveView = createLiveView({
  render() {
    return (
      <div class="card" data-state="closed">
        <button type="button" phx-click={openPanel}>
          Open panel
        </button>
        <button type="button" phx-click={toggleCard}>
          Toggle card
        </button>
        <section id="panel" style="display: none;" aria-expanded="false">
          <input id="panel-input" type="text" />
          <button type="button" phx-click={saveOptimistic}>
            Save
          </button>
        </section>
      </div>
    );
  },
});
```

Try instant zero-round-trip `JS` drawer transitions and optimistic server push below:

<LiveExample path="/js-commands" title="Interactive JS Commands LiveView" height={440} />

## DOM-Patch Persistence

Client-side mutations applied via `JS` commands (`show`, `addClass`, `setAttribute`, `toggleAttribute`, etc.) are tracked by the browser client and **persist across subsequent server DOM patches**.

## Example JS Commands LiveViews

See `apps/examples/src/liveviews/tsx/jsCommands.tsx` (TSX drawer with focus stack & optimistic push) and `apps/examples/src/liveviews/jsCommands` for complete runnable examples.
