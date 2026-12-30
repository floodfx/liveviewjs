# Tabs

Responsive Tabs, TabsList, TabsTrigger, and TabsContent

## Installation

```bash
# Install tabs (auto-includes dependencies, cn.ts, theme.css, and index.ts)
npx liveviewjs add tabs

# Inspect exports and snippet without writing files
npx liveviewjs info tabs

# Or install all 19 Core UI components
npx liveviewjs add --core
```

Requires `liveviewjs >= 1.3.0` and Tailwind CSS v4. Import the copied `theme.css` inside your Tailwind v4 stylesheet — see [Theme Tokens & Utilities](../theming.md).

- **Live preview**: [Core UI Components catalog](https://www.liveviewjs.com/examples/ui-components/#specimen-tabs)
- **CLI options**: [CLI Reference](../cli.md)

## Summary

| Field | Value |
| --- | --- |
| **CLI Name** | `tabs` |
| **Category** | Core UI |
| **Copied File** | `tabs.tsx` |
| **Aliases** | — |
| **Dependencies** | `cn` |
| **Exports** | `Tabs`, `TabsList`, `TabsTrigger`, `TabsContent`, `TabList`, `TabTrigger`, `TabPanel` |

## Usage

```tsx
import { Tabs, TabsContent, TabsList, TabsTrigger } from "../components/ui";

<Tabs id="settings-tabs">
  <TabsList>
    <TabsTrigger active={ctx.tab === "account"} phx-click="set-tab" phx-value-tab="account">Account</TabsTrigger>
    <TabsTrigger active={ctx.tab === "security"} phx-click="set-tab" phx-value-tab="security">Security</TabsTrigger>
  </TabsList>
  <TabsContent active={ctx.tab === "account"}>Account settings</TabsContent>
  <TabsContent active={ctx.tab === "security"}>Security settings</TabsContent>
</Tabs>
```

## Notes

- **`Tabs`** — Responsive Tabs container paired with `TabsList`, `TabsTrigger`, and `TabsContent`.

## Props & Types

### `TabsOrientation`

```ts
export type TabsOrientation = "horizontal" | "vertical";
```

### `TabsListVariant`

```ts
export type TabsListVariant = "default" | "line";
```

### `TabListProps`

```ts
export type TabListProps = TabsListProps;
```

### `TabTriggerProps`

```ts
export type TabTriggerProps = TabsTriggerProps;
```

### `TabPanelProps`

```ts
export type TabPanelProps = TabsContentProps;
```

### `TabsProps`

Extends `HTMLAttributes`.

| Prop | Type | Required |
| --- | --- | --- |
| `orientation` | `TabsOrientation` | No |
| `children` | `JSXChild` | No |

### `TabsListProps`

Extends `HTMLAttributes`.

| Prop | Type | Required |
| --- | --- | --- |
| `variant` | `TabsListVariant` | No |
| `children` | `JSXChild` | No |

### `TabsTriggerProps`

Extends `HTMLAttributes`.

| Prop | Type | Required |
| --- | --- | --- |
| `active` | `boolean` | No |
| `"phx-click"` | `PhxEventAttr` | No |
| `children` | `JSXChild` | No |

### `TabsContentProps`

Extends `HTMLAttributes`.

| Prop | Type | Required |
| --- | --- | --- |
| `active` | `boolean` | No |
| `children` | `JSXChild` | No |
