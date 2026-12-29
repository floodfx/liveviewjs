import type { HTMLAttributes, JSXChild } from "liveviewjs";
import { cn } from "./cn";

export interface ShimmerProps extends HTMLAttributes {
  children?: JSXChild;
}

/**
 * Subtle animated text highlight signaling active generation or tool activity.
 * Requires zero client JavaScript.
 *
 * @example
 * ```tsx
 * <Shimmer>Searching documentation...</Shimmer>
 * ```
 */
export function Shimmer(props: ShimmerProps) {
  const { class: classAttr, className, children, ...rest } = props;
  return (
    <span
      data-slot="shimmer"
      class={cn(
        "inline-block animate-pulse bg-gradient-to-r from-muted-foreground via-foreground to-muted-foreground bg-clip-text text-xs font-medium text-transparent",
        classAttr,
        className
      )}
      {...rest}
    >
      {children}
    </span>
  );
}
