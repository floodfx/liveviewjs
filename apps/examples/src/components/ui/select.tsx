import type { HTMLAttributes, JSXChild } from "liveviewjs";
import { cn } from "./cn";
import { FieldDescription, FieldError } from "./input";
import { Label } from "./label";

export interface SelectOption {
  value: string;
  label: string;
  disabled?: boolean;
}

export interface SelectOptionGroup {
  label: string;
  options: readonly SelectOption[];
}

export interface SelectProps extends HTMLAttributes {
  id?: string;
  name?: string;
  value?: string;
  placeholder?: string;
  options?: readonly SelectOption[];
  groups?: readonly SelectOptionGroup[];
  size?: "default" | "sm";
  required?: boolean;
  children?: JSXChild;
}

/**
 * Styled native `<select>` with custom chevron icon, supporting flat
 * `options`, grouped `<optgroup>` `groups`, or custom `<option>` children.
 */
export function Select(props: SelectProps) {
  const {
    value,
    placeholder,
    options,
    groups,
    size = "default",
    class: classAttr,
    className,
    children,
    ...rest
  } = props;

  return (
    <div data-slot="select-wrapper" class="relative w-full">
      <select
        data-slot="select"
        data-size={size}
        class={cn(
          "h-9 w-full min-w-0 appearance-none rounded-md border border-input bg-background px-3 py-1.5 pr-9 text-base shadow-xs transition-[color,box-shadow] outline-none md:text-sm",
          "data-[size=sm]:h-8 data-[size=sm]:py-1",
          "focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50",
          "disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50",
          "aria-invalid:border-destructive aria-invalid:ring-destructive/20 dark:bg-input/30 dark:aria-invalid:ring-destructive/40",
          classAttr,
          className
        )}
        {...rest}
      >
        {placeholder ? (
          <option value="" disabled={rest.required ? true : undefined} selected={!value}>
            {placeholder}
          </option>
        ) : null}
        {groups
          ? groups.map((group) => (
              <optgroup key={group.label} label={group.label}>
                {group.options.map((opt) => (
                  <option
                    key={opt.value}
                    value={opt.value}
                    selected={value === opt.value}
                    disabled={opt.disabled}
                  >
                    {opt.label}
                  </option>
                ))}
              </optgroup>
            ))
          : options
            ? options.map((opt) => (
                <option
                  key={opt.value}
                  value={opt.value}
                  selected={value === opt.value}
                  disabled={opt.disabled}
                >
                  {opt.label}
                </option>
              ))
            : children}
      </select>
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
        aria-hidden="true"
        class="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-muted-foreground"
      >
        <path d="m6 9 6 6 6-6" />
      </svg>
    </div>
  );
}

export interface SelectFieldProps extends SelectProps {
  id: string;
  name: string;
  label?: string;
  description?: string;
  error?: string | null;
}

/**
 * Labeled native `<select>` field supporting flat `options` or grouped `groups`.
 *
 * @example
 * ```tsx
 * <form phx-change="select-region">
 *   <SelectField id="region" name="region" label="Region" value={ctx.region} options={OPTIONS} />
 * </form>
 * ```
 */
export function SelectField(props: SelectFieldProps) {
  const { id, name, label, description, error, required = false, ...rest } = props;
  return (
    <div data-slot="field" class="grid gap-2">
      {label ? (
        <Label for={id} required={required}>
          {label}
        </Label>
      ) : null}
      <Select
        id={id}
        name={name}
        required={required}
        aria-invalid={error ? "true" : undefined}
        {...rest}
      />
      {description && !error ? <FieldDescription>{description}</FieldDescription> : null}
      <FieldError error={error} />
    </div>
  );
}
