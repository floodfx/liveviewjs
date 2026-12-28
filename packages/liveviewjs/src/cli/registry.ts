export interface UiRegistryItem {
  name: string;
  file: string;
  description: string;
  dependencies: string[];
  exportBarrel?: boolean;
}

/**
 * Convenience aliases accepted by `npx liveviewjs add <name>`.
 */
export const UI_REGISTRY_ALIASES: Record<string, string> = {
  modal: "dialog",
  drawer: "sheet",
  dropdown: "dropdown-menu",
  radio: "radio-group",
};

export const UI_REGISTRY: readonly UiRegistryItem[] = [
  {
    name: "cn",
    file: "cn.ts",
    description: "Zero-dependency class-name joiner helper",
    dependencies: [],
    exportBarrel: true,
  },
  {
    name: "theme",
    file: "theme.css",
    description: "Tailwind v4 light/dark CSS custom properties",
    dependencies: [],
    exportBarrel: false,
  },
  {
    name: "button",
    file: "button.tsx",
    description: "Button with variants, sizes, and loading spinner",
    dependencies: ["cn"],
    exportBarrel: true,
  },
  {
    name: "badge",
    file: "badge.tsx",
    description: "Status and tag pill badges",
    dependencies: ["cn"],
    exportBarrel: true,
  },
  {
    name: "card",
    file: "card.tsx",
    description: "Card container with Header, Title, Description, Action, Content, and Footer",
    dependencies: ["cn"],
    exportBarrel: true,
  },
  {
    name: "alert",
    file: "alert.tsx",
    description: "Alert banners and FlashGroup with instant JS.hide dismiss",
    dependencies: ["cn"],
    exportBarrel: true,
  },
  {
    name: "label",
    file: "label.tsx",
    description: "Accessible form Label",
    dependencies: ["cn"],
    exportBarrel: true,
  },
  {
    name: "input",
    file: "input.tsx",
    description: "Text Input plus FieldDescription, FieldError, and TextField helpers",
    dependencies: ["cn", "label"],
    exportBarrel: true,
  },
  {
    name: "checkbox",
    file: "checkbox.tsx",
    description: "Accessible Checkbox backed by native input[type='checkbox']",
    dependencies: ["cn", "label"],
    exportBarrel: true,
  },
  {
    name: "radio-group",
    file: "radio-group.tsx",
    description: "RadioGroup and RadioGroupItem (alias: radio) for single-choice forms",
    dependencies: ["cn", "label"],
    exportBarrel: true,
  },
  {
    name: "textarea",
    file: "textarea.tsx",
    description: "Multi-line Textarea and TextareaField with optional character count",
    dependencies: ["cn", "label", "input"],
    exportBarrel: true,
  },
  {
    name: "select",
    file: "select.tsx",
    description: "Styled native Select and SelectField with options and optgroup support",
    dependencies: ["cn", "label", "input"],
    exportBarrel: true,
  },
  {
    name: "dialog",
    file: "dialog.tsx",
    description: "Accessible Dialog (alias: modal) with JS transitions, focus restore, and Escape",
    dependencies: ["cn"],
    exportBarrel: true,
  },
  {
    name: "sheet",
    file: "sheet.tsx",
    description: "Slide-over Sheet (alias: drawer) powered by JS commands",
    dependencies: ["cn"],
    exportBarrel: true,
  },
  {
    name: "tabs",
    file: "tabs.tsx",
    description: "Responsive Tabs, TabsList, TabsTrigger, and TabsContent",
    dependencies: ["cn"],
    exportBarrel: true,
  },
  {
    name: "accordion",
    file: "accordion.tsx",
    description: "Zero-roundtrip collapsible Accordion powered by JS.toggle",
    dependencies: ["cn"],
    exportBarrel: true,
  },
  {
    name: "dropdown-menu",
    file: "dropdown-menu.tsx",
    description: "DropdownMenu (alias: dropdown) with JS.toggle, phx-click-away, and Escape",
    dependencies: ["cn", "button"],
    exportBarrel: true,
  },
  {
    name: "switch",
    file: "switch.tsx",
    description: "Accessible Switch toggle with data-state and size variants",
    dependencies: ["cn", "label"],
    exportBarrel: true,
  },
  {
    name: "table",
    file: "table.tsx",
    description: "Responsive Table primitives compatible with keyed diffs",
    dependencies: ["cn"],
    exportBarrel: true,
  },
  {
    name: "avatar",
    file: "avatar.tsx",
    description: "Avatar with AvatarImage, AvatarFallback, and size variants",
    dependencies: ["cn"],
    exportBarrel: true,
  },
  {
    name: "skeleton",
    file: "skeleton.tsx",
    description: "Animated pulse loading placeholder",
    dependencies: ["cn"],
    exportBarrel: true,
  },
] as const;

export const UI_REGISTRY_MAP = new Map<string, UiRegistryItem>(
  UI_REGISTRY.map((item) => [item.name, item])
);

/**
 * Resolves requested component names (including aliases) plus transitive
 * dependencies in stable order.
 */
export function resolveRegistryItems(requestedNames: string[]): {
  items: UiRegistryItem[];
  unknown: string[];
} {
  const unknown: string[] = [];
  const visited = new Set<string>();
  const ordered: UiRegistryItem[] = [];

  function visit(name: string) {
    const raw = name.trim().toLowerCase();
    if (!raw) return;
    const normalized = UI_REGISTRY_ALIASES[raw] ?? raw;
    if (visited.has(normalized)) return;
    const item = UI_REGISTRY_MAP.get(normalized);
    if (!item) {
      unknown.push(name);
      return;
    }
    visited.add(normalized);
    for (const dep of item.dependencies) {
      visit(dep);
    }
    ordered.push(item);
  }

  for (const name of requestedNames) {
    visit(name);
  }

  return { items: ordered, unknown };
}
