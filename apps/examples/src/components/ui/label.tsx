import type { HTMLAttributes, JSXChild } from "liveviewjs";
import { cn } from "./cn";

export interface LabelProps extends HTMLAttributes {
  for?: string;
  required?: boolean;
  children?: JSXChild;
}

/**
 * Accessible form label with optional required indicator.
 *
 * @example
 * ```tsx
 * <Label for="email" required>Email</Label>
 * ```
 */
export function Label(props: LabelProps) {
  const { required = false, class: classAttr, className, children, ...rest } = props;
  return (
    <label
      data-slot="label"
      class={cn(
        "flex items-center gap-2 text-sm leading-none font-medium select-none group-data-[disabled=true]:pointer-events-none group-data-[disabled=true]:opacity-50 peer-disabled:cursor-not-allowed peer-disabled:opacity-50",
        classAttr,
        className
      )}
      {...rest}
    >
      {children}
      {required ? (
        <span class="text-destructive" aria-hidden="true">
          *
        </span>
      ) : null}
    </label>
  );
}
