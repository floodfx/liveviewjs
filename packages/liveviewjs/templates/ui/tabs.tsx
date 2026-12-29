import type { HTMLAttributes, JSXChild, PhxEventAttr } from "liveviewjs";
import { cn } from "./cn";

export type TabsOrientation = "horizontal" | "vertical";
export type TabsListVariant = "default" | "line";

export interface TabsProps extends HTMLAttributes {
  orientation?: TabsOrientation;
  children?: JSXChild;
}

/**
 * Responsive Tabs container paired with `TabsList`, `TabsTrigger`, and `TabsContent`.
 *
 * @example
 * ```tsx
 * <Tabs id="settings-tabs">
 *   <TabsList>
 *     <TabsTrigger active={ctx.tab === "account"} phx-click="set-tab" phx-value-tab="account">Account</TabsTrigger>
 *     <TabsTrigger active={ctx.tab === "security"} phx-click="set-tab" phx-value-tab="security">Security</TabsTrigger>
 *   </TabsList>
 *   <TabsContent active={ctx.tab === "account"}>Account settings</TabsContent>
 *   <TabsContent active={ctx.tab === "security"}>Security settings</TabsContent>
 * </Tabs>
 * ```
 */
export function Tabs(props: TabsProps) {
  const { orientation = "horizontal", class: classAttr, className, children, ...rest } = props;
  return (
    <div
      data-slot="tabs"
      data-orientation={orientation}
      class={cn("group/tabs flex gap-2 data-[orientation=horizontal]:flex-col", classAttr, className)}
      {...rest}
    >
      {children}
    </div>
  );
}

export interface TabsListProps extends HTMLAttributes {
  variant?: TabsListVariant;
  children?: JSXChild;
}

export function TabsList(props: TabsListProps) {
  const { variant = "default", class: classAttr, className, children, ...rest } = props;
  return (
    <div
      role="tablist"
      data-slot="tabs-list"
      data-variant={variant}
      class={cn(
        "group/tabs-list inline-flex w-full max-w-full sm:w-fit items-center justify-start sm:justify-center overflow-x-auto rounded-lg p-[3px] text-muted-foreground group-data-[orientation=horizontal]/tabs:h-9 group-data-[orientation=vertical]/tabs:h-fit group-data-[orientation=vertical]/tabs:flex-col data-[variant=line]:rounded-none",
        variant === "default" ? "bg-muted" : "gap-1 bg-transparent",
        classAttr,
        className
      )}
      {...rest}
    >
      {children}
    </div>
  );
}

export interface TabsTriggerProps extends HTMLAttributes {
  active?: boolean;
  "phx-click"?: PhxEventAttr;
  children?: JSXChild;
}

export function TabsTrigger(props: TabsTriggerProps) {
  const { active = false, class: classAttr, className, children, ...rest } = props;
  return (
    <button
      type="button"
      role="tab"
      data-slot="tabs-trigger"
      aria-selected={active ? "true" : "false"}
      data-state={active ? "active" : "inactive"}
      class={cn(
        "relative inline-flex h-[calc(100%-1px)] flex-1 items-center justify-center gap-1.5 rounded-md border border-transparent px-2 py-1 text-sm font-medium whitespace-nowrap text-foreground/60 transition-all group-data-[orientation=vertical]/tabs:w-full group-data-[orientation=vertical]/tabs:justify-start hover:text-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-1 focus-visible:outline-ring disabled:pointer-events-none disabled:opacity-50 group-data-[variant=default]/tabs-list:data-[state=active]:shadow-sm group-data-[variant=line]/tabs-list:data-[state=active]:shadow-none dark:text-muted-foreground dark:hover:text-foreground [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4 cursor-pointer",
        "group-data-[variant=line]/tabs-list:bg-transparent group-data-[variant=line]/tabs-list:data-[state=active]:bg-transparent dark:group-data-[variant=line]/tabs-list:data-[state=active]:border-transparent dark:group-data-[variant=line]/tabs-list:data-[state=active]:bg-transparent",
        "data-[state=active]:bg-background data-[state=active]:text-foreground dark:data-[state=active]:border-input dark:data-[state=active]:bg-input/30 dark:data-[state=active]:text-foreground",
        "after:absolute after:bg-foreground after:opacity-0 after:transition-opacity group-data-[orientation=horizontal]/tabs:after:inset-x-0 group-data-[orientation=horizontal]/tabs:after:bottom-[-5px] group-data-[orientation=horizontal]/tabs:after:h-0.5 group-data-[orientation=vertical]/tabs:after:inset-y-0 group-data-[orientation=vertical]/tabs:after:-right-1 group-data-[orientation=vertical]/tabs:after:w-0.5 group-data-[variant=line]/tabs-list:data-[state=active]:after:opacity-100",
        classAttr,
        className
      )}
      {...rest}
    >
      {children}
    </button>
  );
}

export interface TabsContentProps extends HTMLAttributes {
  active?: boolean;
  children?: JSXChild;
}

export function TabsContent(props: TabsContentProps) {
  const { active = true, class: classAttr, className, children, ...rest } = props;
  if (!active) return null;
  return (
    <div
      role="tabpanel"
      data-slot="tabs-content"
      class={cn("flex-1 outline-none", classAttr, className)}
      {...rest}
    >
      {children}
    </div>
  );
}

// Convenience aliases
export const TabList = TabsList;
export const TabTrigger = TabsTrigger;
export const TabPanel = TabsContent;
export type TabListProps = TabsListProps;
export type TabTriggerProps = TabsTriggerProps;
export type TabPanelProps = TabsContentProps;
