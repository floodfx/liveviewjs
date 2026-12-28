import { JS } from "liveviewjs";
import type { HTMLAttributes, JSXChild, PhxEventAttr } from "liveviewjs";
import { buttonVariants } from "./button";
import { cn } from "./cn";

export function toggleDropdownMenu(id: string): JS {
  return new JS().toggle({
    to: `#${id}-menu`,
    in: ["transition-all ease-out duration-100", "opacity-0 scale-95", "opacity-100 scale-100"],
    out: ["transition-all ease-in duration-75", "opacity-100 scale-100", "opacity-0 scale-95"],
  });
}

export function hideDropdownMenu(id: string): JS {
  return new JS().hide({
    to: `#${id}-menu`,
    transition: ["transition-all ease-in duration-75", "opacity-100 scale-100", "opacity-0 scale-95"],
  });
}

export interface DropdownMenuProps {
  id: string;
  label: string;
  align?: "left" | "right";
  class?: string;
  children?: JSXChild;
}

/**
 * DropdownMenu powered by LiveViewJS `JS.toggle`, `phx-click-away`, and Escape.
 * Pass `dropdownId={id}` to `DropdownMenuItem` so selecting an item closes the menu.
 *
 * @example
 * ```tsx
 * <DropdownMenu id="actions-menu" label="Actions">
 *   <DropdownMenuLabel>Workspace</DropdownMenuLabel>
 *   <DropdownMenuSeparator />
 *   <DropdownMenuItem dropdownId="actions-menu" phx-click="duplicate">Duplicate</DropdownMenuItem>
 *   <DropdownMenuItem dropdownId="actions-menu" variant="destructive" phx-click="archive">Archive</DropdownMenuItem>
 * </DropdownMenu>
 * ```
 */
export function DropdownMenu(props: DropdownMenuProps) {
  const { id, label, align = "left", class: classAttr, children } = props;
  const closeCmd = hideDropdownMenu(id);

  return (
    <div
      id={id}
      data-slot="dropdown-menu"
      class={cn("relative inline-block text-left", classAttr)}
      phx-click-away={closeCmd}
    >
      <button
        type="button"
        data-slot="dropdown-menu-trigger"
        aria-haspopup="menu"
        aria-controls={`${id}-menu`}
        phx-click={toggleDropdownMenu(id)}
        class={buttonVariants({ variant: "outline" })}
      >
        <span>{label}</span>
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
          class="size-4 opacity-60"
          aria-hidden="true"
        >
          <path d="m6 9 6 6 6-6" />
        </svg>
      </button>
      <div
        id={`${id}-menu`}
        data-slot="dropdown-menu-content"
        role="menu"
        phx-window-keydown={closeCmd}
        phx-key="Escape"
        style="display: none"
        class={cn(
          "absolute z-50 mt-1.5 min-w-[8rem] max-w-[calc(100vw-2rem)] overflow-x-hidden overflow-y-auto rounded-md border bg-popover p-1 text-popover-foreground shadow-md",
          align === "right" ? "right-0 origin-top-right" : "left-0 origin-top-left"
        )}
      >
        {children}
      </div>
    </div>
  );
}

export function DropdownMenuLabel(props: HTMLAttributes & { inset?: boolean; children?: JSXChild }) {
  const { inset = false, class: classAttr, className, children, ...rest } = props;
  return (
    <div
      data-slot="dropdown-menu-label"
      data-inset={inset ? "true" : undefined}
      class={cn("px-2 py-1.5 text-sm font-medium data-[inset]:pl-8", classAttr, className)}
      {...rest}
    >
      {children}
    </div>
  );
}

export interface DropdownMenuItemProps extends HTMLAttributes {
  dropdownId?: string;
  inset?: boolean;
  variant?: "default" | "destructive";
  destructive?: boolean;
  "phx-click"?: PhxEventAttr;
  children?: JSXChild;
}

export function DropdownMenuItem(props: DropdownMenuItemProps) {
  const {
    dropdownId,
    inset = false,
    variant,
    destructive = false,
    "phx-click": phxClick,
    class: classAttr,
    className,
    children,
    ...rest
  } = props;

  const resolvedVariant = variant ?? (destructive ? "destructive" : "default");
  const resolvedClick =
    dropdownId && typeof phxClick === "string"
      ? hideDropdownMenu(dropdownId).push(phxClick)
      : phxClick;

  return (
    <button
      type="button"
      data-slot="dropdown-menu-item"
      data-inset={inset ? "true" : undefined}
      data-variant={resolvedVariant}
      role="menuitem"
      phx-click={resolvedClick}
      class={cn(
        "relative flex w-full cursor-pointer items-center gap-2 rounded-sm px-2 py-1.5 text-left text-sm outline-hidden select-none hover:bg-accent hover:text-accent-foreground focus:bg-accent focus:text-accent-foreground disabled:pointer-events-none disabled:opacity-50 data-[inset]:pl-8 data-[variant=destructive]:text-destructive data-[variant=destructive]:hover:bg-destructive/10 data-[variant=destructive]:focus:bg-destructive/10 data-[variant=destructive]:focus:text-destructive dark:data-[variant=destructive]:hover:bg-destructive/20 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4 [&_svg:not([class*='text-'])]:text-muted-foreground",
        classAttr,
        className
      )}
      {...rest}
    >
      {children}
    </button>
  );
}

export function DropdownMenuSeparator() {
  return <div data-slot="dropdown-menu-separator" role="separator" class="-mx-1 my-1 h-px bg-border" />;
}

// Convenience aliases
export const Dropdown = DropdownMenu;
export const DropdownItem = DropdownMenuItem;
export const DropdownSeparator = DropdownMenuSeparator;
export const toggleDropdown = toggleDropdownMenu;
export const hideDropdown = hideDropdownMenu;
export type DropdownProps = DropdownMenuProps;
export type DropdownItemProps = DropdownMenuItemProps;
