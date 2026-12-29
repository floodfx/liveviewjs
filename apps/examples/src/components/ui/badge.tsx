import type { HTMLAttributes, JSXChild } from "liveviewjs";
import { cn } from "./cn";

export type BadgeVariant =
  | "default"
  | "secondary"
  | "destructive"
  | "outline"
  | "ghost"
  | "link";

export interface BadgeProps extends HTMLAttributes {
  variant?: BadgeVariant;
  children?: JSXChild;
}

const BASE_CLASSES =
  "inline-flex w-fit shrink-0 items-center justify-center gap-1 overflow-hidden rounded-full border border-transparent px-2 py-0.5 text-xs font-medium whitespace-nowrap transition-[color,box-shadow] focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 aria-invalid:border-destructive aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40 [&>svg]:pointer-events-none [&>svg]:size-3";

const VARIANT_CLASSES: Record<BadgeVariant, string> = {
  default: "bg-primary text-primary-foreground [a&]:hover:bg-primary/90",
  secondary: "bg-secondary text-secondary-foreground [a&]:hover:bg-secondary/90",
  destructive:
    "bg-destructive text-white focus-visible:ring-destructive/20 dark:bg-destructive/60 dark:focus-visible:ring-destructive/40 [a&]:hover:bg-destructive/90",
  outline:
    "border-border text-foreground [a&]:hover:bg-accent [a&]:hover:text-accent-foreground",
  ghost: "[a&]:hover:bg-accent [a&]:hover:text-accent-foreground",
  link: "text-primary underline-offset-4 [a&]:hover:underline",
};

export function badgeVariants(options?: { variant?: BadgeVariant; className?: string }): string {
  const variant = options?.variant ?? "default";
  return cn(BASE_CLASSES, VARIANT_CLASSES[variant], options?.className);
}

/**
 * Status or label pill badge.
 *
 * @example
 * ```tsx
 * <Badge>Active</Badge>
 * <Badge variant="secondary">Draft</Badge>
 * <Badge variant="destructive">Failed</Badge>
 * ```
 */
export function Badge(props: BadgeProps) {
  const { variant = "default", class: classAttr, className, children, ...rest } = props;
  return (
    <span
      data-slot="badge"
      data-variant={variant}
      class={cn(badgeVariants({ variant }), classAttr, className)}
      {...rest}
    >
      {children}
    </span>
  );
}
