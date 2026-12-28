import type { HTMLAttributes, PhxEventAttr } from "liveviewjs";
import { cn } from "./cn";
import { Label } from "./label";

export interface CheckboxProps extends HTMLAttributes {
  id: string;
  name?: string;
  value?: string;
  checked?: boolean;
  label?: string;
  description?: string;
  "phx-click"?: PhxEventAttr;
}

/**
 * Accessible Checkbox built on a native `<input type="checkbox">` so it works
 * seamlessly in `<form phx-change / phx-submit>`, with keyboard navigation,
 * and with standalone `phx-click`.
 *
 * @example
 * ```tsx
 * <Checkbox id="terms" name="terms" checked={ctx.accepted} label="Accept terms" phx-click="toggle-terms" />
 * ```
 */
export function Checkbox(props: CheckboxProps) {
  const {
    id,
    name,
    value = "true",
    checked = false,
    label,
    description,
    disabled,
    class: classAttr,
    className,
    "phx-click": phxClick,
    ...rest
  } = props;

  const box = (
    <span class="relative inline-flex shrink-0 items-center justify-center">
      <input
        id={id}
        name={name}
        type="checkbox"
        value={value}
        checked={checked}
        disabled={disabled}
        phx-click={phxClick}
        class="peer sr-only"
        {...rest}
      />
      <span
        data-slot="checkbox"
        data-state={checked ? "checked" : "unchecked"}
        aria-hidden="true"
        class={cn(
          "grid size-4 shrink-0 place-content-center rounded-[4px] border border-input bg-background shadow-xs transition-shadow",
          "peer-focus-visible:border-ring peer-focus-visible:ring-[3px] peer-focus-visible:ring-ring/50",
          "peer-disabled:cursor-not-allowed peer-disabled:opacity-50",
          "peer-checked:border-primary peer-checked:bg-primary peer-checked:text-primary-foreground",
          "peer-checked:[&_svg]:opacity-100",
          "peer-aria-invalid:border-destructive peer-aria-invalid:ring-destructive/20",
          "dark:bg-input/30 dark:peer-checked:bg-primary",
          classAttr,
          className
        )}
      >
        <svg
          xmlns="http://www.w3.org/2000/svg"
          width="12"
          height="12"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="3"
          stroke-linecap="round"
          stroke-linejoin="round"
          class={cn("size-3.5 transition-none", checked ? "opacity-100" : "opacity-0")}
        >
          <path d="M20 6 9 17l-5-5" />
        </svg>
      </span>
    </span>
  );

  if (!label && !description) {
    return (
      <label for={id} class={cn("inline-flex items-center cursor-pointer", disabled ? "cursor-not-allowed opacity-50" : "")}>
        {box}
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
      <span class="mt-0.5 flex">{box}</span>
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
