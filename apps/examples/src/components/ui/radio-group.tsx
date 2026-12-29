import type { HTMLAttributes, JSXChild } from "liveviewjs";
import { cn } from "./cn";
import { Label } from "./label";

export interface RadioGroupProps extends HTMLAttributes {
  children?: JSXChild;
}

export function RadioGroup(props: RadioGroupProps) {
  const { class: classAttr, className, children, ...rest } = props;
  return (
    <div
      role="radiogroup"
      data-slot="radio-group"
      class={cn("grid gap-3", classAttr, className)}
      {...rest}
    >
      {children}
    </div>
  );
}

export interface RadioGroupItemProps extends HTMLAttributes {
  id: string;
  name: string;
  value: string;
  checked?: boolean;
  label?: string;
  description?: string;
}

/**
 * Accessible RadioGroupItem backed by a native `<input type="radio">` so form
 * submission, arrow-key navigation, and `phx-change` work out of the box.
 *
 * @example
 * ```tsx
 * <form phx-change="select-runtime">
 *   <RadioGroup aria-label="Runtime">
 *     <RadioGroupItem id="rt-node" name="runtime" value="node" checked={ctx.runtime === "node"} label="Node.js" />
 *     <RadioGroupItem id="rt-bun" name="runtime" value="bun" checked={ctx.runtime === "bun"} label="Bun" />
 *   </RadioGroup>
 * </form>
 * ```
 */
export function RadioGroupItem(props: RadioGroupItemProps) {
  const {
    id,
    name,
    value,
    checked = false,
    label,
    description,
    disabled,
    class: classAttr,
    className,
    ...rest
  } = props;

  const radio = (
    <span class="relative inline-flex shrink-0 items-center justify-center">
      <input
        id={id}
        type="radio"
        name={name}
        value={value}
        checked={checked}
        disabled={disabled}
        class="peer sr-only"
        {...rest}
      />
      <span
        data-slot="radio-group-item"
        data-state={checked ? "checked" : "unchecked"}
        aria-hidden="true"
        class={cn(
          "relative flex aspect-square size-4 shrink-0 items-center justify-center rounded-full border border-input bg-background shadow-xs transition-[color,box-shadow]",
          "peer-checked:border-primary",
          "peer-focus-visible:border-ring peer-focus-visible:ring-[3px] peer-focus-visible:ring-ring/50",
          "peer-disabled:cursor-not-allowed peer-disabled:opacity-50",
          "peer-checked:[&_span]:scale-100",
          "peer-aria-invalid:border-destructive peer-aria-invalid:ring-destructive/20",
          "dark:bg-input/30",
          classAttr,
          className
        )}
      >
        <span
          data-slot="radio-group-indicator"
          class={cn(
            "size-2 rounded-full bg-primary transition-transform",
            checked ? "scale-100" : "scale-0"
          )}
        />
      </span>
    </span>
  );

  if (!label && !description) {
    return (
      <label
        for={id}
        class={cn("inline-flex items-center cursor-pointer", disabled ? "cursor-not-allowed opacity-50" : "")}
      >
        {radio}
      </label>
    );
  }

  return (
    <label
      for={id}
      data-disabled={disabled ? "true" : undefined}
      class={cn(
        "flex items-start gap-2.5",
        disabled ? "cursor-not-allowed opacity-50" : "cursor-pointer"
      )}
    >
      <span class="mt-0.5 flex">{radio}</span>
      <span class="grid gap-0.5 leading-snug">
        {label ? (
          <Label class={cn("cursor-pointer", disabled ? "cursor-not-allowed" : "")}>
            {label}
          </Label>
        ) : null}
        {description ? <span class="text-xs text-muted-foreground">{description}</span> : null}
      </span>
    </label>
  );
}
