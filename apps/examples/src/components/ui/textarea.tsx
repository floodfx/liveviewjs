import type { HTMLAttributes } from "liveviewjs";
import { cn } from "./cn";
import { FieldDescription, FieldError } from "./input";
import { Label } from "./label";

export interface TextareaProps extends HTMLAttributes {
  id?: string;
  name?: string;
  value?: string;
  placeholder?: string;
  rows?: number;
  maxLength?: number;
  required?: boolean;
}

/**
 * Multi-line Textarea styled with Tailwind v4 semantic tokens. Note: HTML
 * `<textarea>` renders its initial text as child content rather than a `value`
 * attribute, which this component handles automatically.
 */
export function Textarea(props: TextareaProps) {
  const { value = "", rows = 3, class: classAttr, className, ...rest } = props;
  return (
    <textarea
      data-slot="textarea"
      rows={rows}
      class={cn(
        "flex min-h-20 w-full rounded-md border border-input bg-transparent px-3 py-2 text-base shadow-xs transition-[color,box-shadow] outline-none placeholder:text-muted-foreground",
        "focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50",
        "disabled:cursor-not-allowed disabled:opacity-50",
        "aria-invalid:border-destructive aria-invalid:ring-destructive/20 md:text-sm dark:bg-input/30 dark:aria-invalid:ring-destructive/40",
        classAttr,
        className
      )}
      {...rest}
    >
      {value}
    </textarea>
  );
}

export interface TextareaFieldProps extends TextareaProps {
  id: string;
  name: string;
  label?: string;
  description?: string;
  error?: string | null;
  showCount?: boolean;
}

/**
 * Labeled multi-line textarea field with optional character counter and server error.
 * Pair with `<form novalidate phx-change="...">` for server-driven validation.
 *
 * @example
 * ```tsx
 * <form novalidate phx-change="update-notes">
 *   <TextareaField id="notes" name="notes" label="Notes" value={ctx.notes} maxLength={140} showCount error={ctx.error} />
 * </form>
 * ```
 */
export function TextareaField(props: TextareaFieldProps) {
  const {
    id,
    name,
    label,
    description,
    error,
    value = "",
    maxLength,
    showCount = false,
    required = false,
    ...rest
  } = props;

  const length = String(value).length;

  return (
    <div data-slot="field" class="grid gap-2">
      {label || showCount ? (
        <div class="flex items-center justify-between gap-2">
          {label ? (
            <Label for={id} required={required}>
              {label}
            </Label>
          ) : (
            <span />
          )}
          {showCount ? (
            <span
              data-slot="field-count"
              class={cn(
                "font-mono text-xs tabular-nums",
                maxLength && length > maxLength ? "text-destructive" : "text-muted-foreground"
              )}
            >
              {maxLength ? `${length}/${maxLength}` : `${length} chars`}
            </span>
          ) : null}
        </div>
      ) : null}
      <Textarea
        id={id}
        name={name}
        value={value}
        required={required}
        aria-invalid={error ? "true" : undefined}
        {...rest}
      />
      {description && !error ? <FieldDescription>{description}</FieldDescription> : null}
      <FieldError error={error} />
    </div>
  );
}
