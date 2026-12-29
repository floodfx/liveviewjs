import { JS } from "liveviewjs";
import type { HTMLAttributes, JSXChild } from "liveviewjs";
import { cn } from "./cn";

export type SheetSide = "top" | "right" | "bottom" | "left";

const SIDE_TRANSITIONS: Record<SheetSide, { hidden: string; shown: string; layout: string }> = {
  right: {
    hidden: "translate-x-full",
    shown: "translate-x-0",
    layout: "inset-y-0 right-0 h-full w-3/4 border-l sm:max-w-sm",
  },
  left: {
    hidden: "-translate-x-full",
    shown: "translate-x-0",
    layout: "inset-y-0 left-0 h-full w-3/4 border-r sm:max-w-sm",
  },
  top: {
    hidden: "-translate-y-full",
    shown: "translate-y-0",
    layout: "inset-x-0 top-0 h-auto border-b",
  },
  bottom: {
    hidden: "translate-y-full",
    shown: "translate-y-0",
    layout: "inset-x-0 bottom-0 h-auto border-t",
  },
};

export function showSheet(id: string, side: SheetSide = "right", js: JS = new JS()): JS {
  const { hidden, shown } = SIDE_TRANSITIONS[side];
  return js
    .pushFocus()
    .show({ to: `#${id}` })
    .show({
      to: `#${id}-backdrop`,
      transition: ["transition-opacity ease-out duration-300", "opacity-0", "opacity-100"],
    })
    .show({
      to: `#${id}-panel`,
      display: "flex",
      transition: ["transition-transform ease-in-out duration-300", hidden, shown],
    })
    .focusFirst({ to: `#${id}-panel` });
}

export function hideSheet(id: string, side: SheetSide = "right", js: JS = new JS()): JS {
  const { hidden, shown } = SIDE_TRANSITIONS[side];
  return js
    .hide({
      to: `#${id}-backdrop`,
      transition: ["transition-opacity ease-in duration-200", "opacity-100", "opacity-0"],
    })
    .hide({
      to: `#${id}-panel`,
      transition: ["transition-transform ease-in-out duration-200", shown, hidden],
    })
    .hide({ to: `#${id}` })
    .popFocus();
}

export function SheetHeader(props: HTMLAttributes & { children?: JSXChild }) {
  const { class: classAttr, className, children, ...rest } = props;
  return (
    <div
      data-slot="sheet-header"
      class={cn("flex flex-col gap-1.5 p-4", classAttr, className)}
      {...rest}
    >
      {children}
    </div>
  );
}

export function SheetFooter(props: HTMLAttributes & { children?: JSXChild }) {
  const { class: classAttr, className, children, ...rest } = props;
  return (
    <div
      data-slot="sheet-footer"
      class={cn("mt-auto flex flex-col gap-2 p-4", classAttr, className)}
      {...rest}
    >
      {children}
    </div>
  );
}

export function SheetTitle(props: HTMLAttributes & { children?: JSXChild }) {
  const { class: classAttr, className, children, ...rest } = props;
  return (
    <h2
      data-slot="sheet-title"
      class={cn("font-semibold text-foreground", classAttr, className)}
      {...rest}
    >
      {children}
    </h2>
  );
}

export function SheetDescription(props: HTMLAttributes & { children?: JSXChild }) {
  const { class: classAttr, className, children, ...rest } = props;
  return (
    <p
      data-slot="sheet-description"
      class={cn("text-sm text-muted-foreground", classAttr, className)}
      {...rest}
    >
      {children}
    </p>
  );
}

export interface SheetProps {
  id: string;
  side?: SheetSide;
  title?: string;
  description?: string;
  show?: boolean;
  showCloseButton?: boolean;
  onCancel?: JS;
  class?: string;
  children?: JSXChild;
  footer?: JSXChild;
}

/**
 * Slide-over Sheet / Drawer powered by LiveViewJS `JS` commands.
 * Supports all four sides: `"top" | "right" | "bottom" | "left"`.
 *
 * @example
 * ```tsx
 * <Button phx-click={showSheet("nav-sheet", "left")}>Open Left</Button>
 * <Sheet
 *   id="nav-sheet"
 *   side="left"
 *   title="Navigation"
 *   footer={<Button variant="outline" phx-click={hideSheet("nav-sheet", "left")}>Close</Button>}
 * >
 *   <p>Sheet content.</p>
 * </Sheet>
 * ```
 */
export function Sheet(props: SheetProps) {
  const {
    id,
    side = "right",
    title,
    description,
    show = false,
    showCloseButton = true,
    onCancel,
    class: classAttr,
    children,
    footer,
  } = props;
  const closeCmd = onCancel ?? hideSheet(id, side);

  return (
    <div
      id={id}
      data-slot="sheet"
      style={show ? undefined : "display: none"}
      phx-mounted={show ? showSheet(id, side) : undefined}
      phx-remove={hideSheet(id, side)}
    >
      <div
        id={`${id}-backdrop`}
        data-slot="sheet-overlay"
        aria-hidden="true"
        phx-click={closeCmd}
        class="fixed inset-0 z-50 bg-black/50"
      />
      <aside
        id={`${id}-panel`}
        data-slot="sheet-content"
        role="dialog"
        aria-modal="true"
        aria-labelledby={title ? `${id}-title` : undefined}
        phx-window-keydown={closeCmd}
        phx-key="Escape"
        class={cn(
          "fixed z-50 flex flex-col gap-4 bg-background text-foreground shadow-lg transition ease-in-out",
          SIDE_TRANSITIONS[side].layout,
          classAttr
        )}
      >
        {title || description ? (
          <SheetHeader>
            {title ? <SheetTitle id={`${id}-title`}>{title}</SheetTitle> : null}
            {description ? <SheetDescription>{description}</SheetDescription> : null}
          </SheetHeader>
        ) : null}
        <div class="flex-1 overflow-y-auto px-4">{children}</div>
        {footer ? <SheetFooter>{footer}</SheetFooter> : null}
        {showCloseButton ? (
          <button
            type="button"
            data-slot="sheet-close"
            phx-click={closeCmd}
            class="absolute top-4 right-4 rounded-xs opacity-70 ring-offset-background transition-opacity hover:opacity-100 focus:ring-2 focus:ring-ring focus:ring-offset-2 focus:outline-hidden disabled:pointer-events-none cursor-pointer"
          >
            <svg
              xmlns="http://www.w3.org/2000/svg"
              width="16"
              height="16"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="2"
              stroke-linecap="round"
              stroke-linejoin="round"
              class="size-4"
              aria-hidden="true"
            >
              <path d="M18 6 6 18" />
              <path d="m6 6 12 12" />
            </svg>
            <span class="sr-only">Close</span>
          </button>
        ) : null}
      </aside>
    </div>
  );
}

// Convenience aliases
export const Drawer = Sheet;
export const showDrawer = showSheet;
export const hideDrawer = hideSheet;
export type DrawerSide = SheetSide;
export type DrawerProps = SheetProps;
