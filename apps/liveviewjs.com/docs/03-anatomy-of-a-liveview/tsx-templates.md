---
sidebar_position: 4
---

# TSX Templates (Native TypeScript JSX)

LiveViewJS supports authoring LiveView templates directly in **TypeScript JSX (`.tsx`)** alongside `html` tagged template literals. With `jsxImportSource: "liveviewjs"`, your `render` callback returns a standard `HtmlSafeString` with full compile-time type checking for HTML, SVG, and Phoenix LiveView 1.2.18 `phx-*` bindings.

## Configure `tsconfig.json`

Enable the automatic JSX runtime pointing to `liveviewjs`:

```json title="tsconfig.json"
{
  "compilerOptions": {
    "jsx": "react-jsx",
    "jsxImportSource": "liveviewjs",
    "moduleResolution": "bundler"
  }
}
```

## Authoring a Typed LiveView in `.tsx`

`createLiveView<TContext, TEvents, TInfos>` automatically infers callback parameter types for `mount`, `handleParams`, `handleEvent`, `handleInfo`, `terminate`, and `render`:

```tsx title="counterLive.tsx"
import { createLiveView } from "liveviewjs";

type CounterContext = {
  count: number;
  items: string[];
};

type CounterEvents =
  | { type: "step"; delta?: string }
  | { type: "add-item" };

function StatusBadge({ label }: { label: string }) {
  return <span className="badge">{label}</span>;
}

export const counterLiveView = createLiveView<CounterContext, CounterEvents>({
  mount(socket) {
    socket.assign({ count: 0, items: ["alpha", "beta"] });
  },
  handleEvent(event, socket) {
    if (event.type === "step") {
      const delta = Number.parseInt(event.delta ?? "1", 10);
      socket.assign({ count: socket.context.count + delta });
    } else if (event.type === "add-item") {
      socket.assign({ items: [...socket.context.items, "gamma"] });
    }
  },
  render(ctx) {
    return (
      <main id="counter">
        <StatusBadge label="active" />
        <output id="count">{ctx.count}</output>
        <button type="button" phx-click="step" phx-value-delta="2">
          Step +2
        </button>
        <ul>
          {ctx.items.map((item) => (
            <li className="item">{item}</li>
          ))}
        </ul>
      </main>
    );
  },
});
```

## Key Features

- **Phoenix LiveView `phx-*` attribute types**: Built-in TypeScript types for `phx-click`, `phx-change`, `phx-submit`, `phx-debounce`, `phx-throttle`, `phx-hook`, `phx-target`, `phx-update`, `phx-value-*`, and more.
- **Attribute normalization & safety**: `className` normalizes to `class`, `htmlFor` normalizes to `for`, void elements (`<input>`, `<br>`, `<img>`, etc.) omit closing tags, falsy children (`false`, `null`, `undefined`, `true`) render empty, and all dynamic text and attribute values are HTML-escaped automatically.
- **Comprehensions**: `.map()` arrays of JSX elements compile to Phoenix LiveView keyed comprehensions (`k` / `kc`) with incremental list diffs.
- **Function components**: Uppercase components (`<StatusBadge />`) return `HtmlSafeString` values and participate in shared template pool deduplication (`p`) and root change tracking (`r: 1`).

## Compile-Time Static Hoisting (`liveviewjs/vite`)

The runtime `liveviewjs/jsx-runtime` works out of the box with zero bundler plugins. For maximum wire-protocol efficiency (hoisting static intrinsic elements and static attributes into a single flat `statics` array matching Phoenix `~H`), enable the Vite or esbuild plugin exported from `liveviewjs/vite`:

```ts title="vite.config.ts"
import { defineConfig } from "vite";
import { liveViewVitePlugin } from "liveviewjs/vite";

export default defineConfig({
  plugins: [liveViewVitePlugin()],
});
```

Or with `esbuild`:

```js title="build.mjs"
import { build } from "esbuild";
import { liveViewEsbuildPlugin } from "liveviewjs/vite";

await build({
  entryPoints: ["src/server.ts"],
  bundle: true,
  outfile: "dist/server.mjs",
  plugins: [liveViewEsbuildPlugin()],
});
```
