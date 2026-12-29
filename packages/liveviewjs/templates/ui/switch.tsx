import type { HTMLAttributes, PhxEventAttr } from "liveviewjs";
import { cn } from "./cn";
import { Label } from "./label";

export interface SwitchProps extends HTMLAttributes {
  id?: string;
  checked: boolean;
  size?: "sm" | "default";
  label?: string;
  description?: string;
  "phx-click"?: PhxEventAttr;
}

/**
 * Accessible Switch toggle (`role="switch"`, `aria-checked`, `data-state`,
 * `data-size`).
 *
 * @example
 * ```tsx
 * <Switch id="alerts" checked={ctx.alerts} label="Deploy alerts" phx-click="toggle-alerts" />
 * ```
 */
export function Switch(props: SwitchProps) {
  const {
    id,
    checked,
    size = "default",
    label,
    description,
    disabled,
    class: classAttr,
    className,
    ...rest
  } = props;

  const button = (
    <button
      id={id}
      type="button"
      role="switch"
      data-slot="switch"
      data-size={size}
      aria-checked={checked ? "true" : "false"}
      data-state={checked ? "checked" : "unchecked"}
      disabled={disabled}
      class={cn(
        "peer group/switch inline-flex shrink-0 items-center rounded-full border border-transparent shadow-xs transition-all outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50 data-[size=default]:h-[1.15rem] data-[size=default]:w-8 data-[size=sm]:h-3.5 data-[size=sm]:w-6 data-[state=checked]:bg-primary data-[state=unchecked]:bg-input dark:data-[state=unchecked]:bg-input/80 cursor-pointer",
        classAttr,
        className
      )}
      {...rest}
    >
      <span
        data-slot="switch-thumb"
        data-state={checked ? "checked" : "unchecked"}
        aria-hidden="true"
        class="pointer-events-none block rounded-full bg-background ring-0 transition-transform group-data-[size=default]/switch:size-4 group-data-[size=sm]/switch:size-3 data-[state=checked]:translate-x-[calc(100%-2px)] data-[state=unchecked]:translate-x-0 dark:data-[state=checked]:bg-primary-foreground dark:data-[state=unchecked]:bg-foreground"
      />
    </button>
  );

  if (!label && !description) return button;

  return (
    <div class="flex items-center justify-between gap-3">
      <div class="flex flex-col gap-0.5">
        {label ? (
          <Label for={id} class="cursor-pointer">
            {label}
          </Label>
        ) : null}
        {description ? <span class="text-xs text-muted-foreground">{description}</span> : null}
      </div>
      {button}
    </div>
  );
}
