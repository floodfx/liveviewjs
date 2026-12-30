# Theme Tokens & Utilities

Every TSX component copied by `npx liveviewjs add` automatically includes two utility files:

- **`theme.css`** — Tailwind CSS v4 light and dark OKLCH CSS custom properties.
- **`cn.ts`** — zero-dependency class-name joiner helper.

## Tailwind CSS v4 Setup

Fresh `create-liveviewjs` projects do not include Tailwind CSS by default. Wire it up in three steps:

1. Install Tailwind CSS v4 and create `app/styles.css`:

```bash
npm install -D tailwindcss @tailwindcss/cli
```

```css
/* app/styles.css */
@import "tailwindcss";
@import "./components/ui/theme.css";
```

2. Compile `app/styles.css` during your build:

```bash
# Static WASM project (served directly from dist/assets/ by serve.mjs)
npx @tailwindcss/cli -i app/styles.css -o dist/assets/app.css --minify

# Node.js / Bun / Workerd project (emit to public/assets/)
npx @tailwindcss/cli -i app/styles.css -o public/assets/app.css --minify
```

3. Link `/assets/app.css` in `htmlPageTemplate` inside `app/handler.ts`:

```html
<link rel="stylesheet" phx-track-static href="/assets/app.css" />
```

On Node.js, Bun, and Cloudflare Workers, also add an `/assets/app.css` route to `handleStaticAssets` in `app/handler.ts` (for example, inlining `public/assets/app.css` with esbuild `define` alongside `__CLIENT_JS__`, or serving it from disk). On WASM projects, `serve.mjs` already serves everything under `dist/`.

> **Zero-build prototyping:** For quick demos without a CSS build step, you can load `@tailwindcss/browser` and place the contents of `theme.css` inside a `<style type="text/tailwindcss">` block in `htmlPageTemplate`.

## Dark Mode

`theme.css` activates dark tokens whenever an ancestor element has either the `.dark` class or `data-theme="dark"`:

```css
@custom-variant dark (&:is(.dark *, [data-theme="dark"] *));
```

## CSS Custom Properties

| Token | Light (`:root`) | Dark (`.dark`, `[data-theme="dark"]`) |
| --- | --- | --- |
| `--radius` | `0.625rem` | `0.625rem` |
| `--background` | `oklch(1 0 0)` | `oklch(0.145 0.015 260)` |
| `--foreground` | `oklch(0.145 0 0)` | `oklch(0.985 0 0)` |
| `--card` | `oklch(1 0 0)` | `oklch(0.195 0.018 260)` |
| `--card-foreground` | `oklch(0.145 0 0)` | `oklch(0.985 0 0)` |
| `--popover` | `oklch(1 0 0)` | `oklch(0.195 0.018 260)` |
| `--popover-foreground` | `oklch(0.145 0 0)` | `oklch(0.985 0 0)` |
| `--primary` | `oklch(0.585 0.106 197)` | `oklch(0.75 0.12 196)` |
| `--primary-foreground` | `oklch(0.99 0 0)` | `oklch(0.17 0.03 210)` |
| `--secondary` | `oklch(0.968 0.007 247.896)` | `oklch(0.265 0.02 260)` |
| `--secondary-foreground` | `oklch(0.208 0.042 265.755)` | `oklch(0.985 0 0)` |
| `--muted` | `oklch(0.968 0.007 247.896)` | `oklch(0.265 0.02 260)` |
| `--muted-foreground` | `oklch(0.554 0.046 257.417)` | `oklch(0.708 0.02 255)` |
| `--accent` | `oklch(0.968 0.007 247.896)` | `oklch(0.265 0.02 260)` |
| `--accent-foreground` | `oklch(0.208 0.042 265.755)` | `oklch(0.985 0 0)` |
| `--destructive` | `oklch(0.577 0.245 27.325)` | `oklch(0.704 0.191 22.216)` |
| `--destructive-foreground` | `oklch(0.985 0 0)` | `oklch(0.985 0 0)` |
| `--border` | `oklch(0.922 0.008 255)` | `oklch(1 0 0 / 12%)` |
| `--input` | `oklch(0.922 0.008 255)` | `oklch(1 0 0 / 16%)` |
| `--ring` | `oklch(0.585 0.106 197)` | `oklch(0.75 0.12 196)` |

## Class-Name Helper (`cn.ts`)

```ts
import { cn } from "./cn";

const classes = cn("rounded-md border", isActive && "border-primary");
```

`cn.ts` has zero dependencies. If you want Tailwind class-conflict resolution, you can swap the body for `clsx` + `tailwind-merge` in your copied file at any time.
