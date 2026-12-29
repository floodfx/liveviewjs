import type { HTMLAttributes, JSXChild } from "liveviewjs";
import { cn } from "./cn";
import { Label } from "./label";

export interface InputProps extends HTMLAttributes {
  id?: string;
  name?: string;
  type?: string;
  value?: string | number;
  placeholder?: string;
  required?: boolean;
}

export function Input(props: InputProps) {
  const { type = "text", class: classAttr, className, ...rest } = props;
  return (
    <input
      type={type}
      data-slot="input"
      class={cn(
        "h-9 w-full min-w-0 rounded-md border border-input bg-transparent px-3 py-1 text-base shadow-xs transition-[color,box-shadow] outline-none selection:bg-primary selection:text-primary-foreground file:inline-flex file:h-7 file:border-0 file:bg-transparent file:text-sm file:font-medium file:text-foreground placeholder:text-muted-foreground disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50 md:text-sm dark:bg-input/30",
        "focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50",
        "aria-invalid:border-destructive aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40",
        classAttr,
        className
      )}
      {...rest}
    />
  );
}

export function FieldDescription(props: HTMLAttributes & { children?: JSXChild }) {
  const { class: classAttr, className, children, ...rest } = props;
  return (
    <p
      data-slot="field-description"
      class={cn("text-sm text-muted-foreground", classAttr, className)}
      {...rest}
    >
      {children}
    </p>
  );
}

export function FieldError(props: HTMLAttributes & { error?: string | null }) {
  const { error, class: classAttr, className, ...rest } = props;
  if (!error) return null;
  return (
    <p
      data-slot="field-error"
      role="alert"
      class={cn("text-sm font-medium text-destructive", classAttr, className)}
      {...rest}
    >
      {error}
    </p>
  );
}

export interface TextFieldProps extends InputProps {
  id: string;
  name: string;
  label?: string;
  description?: string;
  error?: string | null;
}

/**
 * Labeled input field with description and server-side error display.
 * Pair with `<form novalidate phx-change="validate" phx-submit="submit">`.
 *
 * @example
 * ```tsx
 * <form novalidate phx-change="validate" phx-submit="save">
 *   <TextField id="email" name="email" type="email" label="Email" value={ctx.email} error={ctx.error} />
 * </form>
 * ```
 */
export function TextField(props: TextFieldProps) {
  const { id, name, label, description, error, required = false, ...rest } = props;
  return (
    <div data-slot="field" class="grid gap-2">
      {label ? (
        <Label for={id} required={required}>
          {label}
        </Label>
      ) : null}
      <Input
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
