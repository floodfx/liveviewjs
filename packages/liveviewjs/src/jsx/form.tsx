import { fieldAttrs, html, HtmlSafeString, LiveForm, safe } from "../server";
import { __jsxAttr, __jsxChild, __jsxSpread, CsrfInput } from "./helpers";
import type { JSX } from "./types";

export interface FormProps<T extends Record<string, any> = Record<string, any>>
  extends Omit<JSX.IntrinsicElements["form"], "for"> {
  /** Optional typed `LiveForm<T>` bound to this form (never emitted as an HTML `for` attribute) */
  for?: LiveForm<T>;
  /** When provided, prepends a hidden `<CsrfInput token={csrfToken} />` inside `<form>` */
  csrfToken?: string;
}

/**
 * Typed TSX `<form>` component that strips the `for` prop before rendering HTML
 * and optionally prepends `<CsrfInput />` when `csrfToken` is supplied.
 * @example
 * ```tsx
 * <Form for={ctx.form} csrfToken={meta.csrfToken} phx-change="validate" phx-submit="save">
 *   <Input for={ctx.form} name="email" />
 *   <ErrorTag for={ctx.form} name="email" />
 *   <button type="submit">Save</button>
 * </Form>
 * ```
 */
export function Form<T extends Record<string, any> = Record<string, any>>(
  props: FormProps<T>
): HtmlSafeString {
  const { for: _form, csrfToken, children, ...rest } = props;
  const csrf = csrfToken !== undefined ? CsrfInput({ token: csrfToken }) : "";
  return html`<form${__jsxSpread(rest)}>${csrf}${__jsxChild(children)}</form>`;
}

export interface ErrorTagProps<
  T extends Record<string, any>,
  K extends keyof T & string = keyof T & string
> extends Omit<JSX.IntrinsicElements["span"], "children" | "for" | "name"> {
  /** Bound `LiveForm<T>` whose pre-filtered `errors` are rendered */
  for: LiveForm<T>;
  /** Typed field name on `T` */
  name: K;
  /** When `true`, renders an empty `<span>` even when there is no error (default `false`) */
  alwaysRender?: boolean;
}

/**
 * Renders the pre-filtered validation error for a single typed field on `LiveForm<T>`.
 * Returns empty safe HTML when no error is present unless `alwaysRender` is `true`.
 */
export function ErrorTag<
  T extends Record<string, any>,
  K extends keyof T & string = keyof T & string
>(props: ErrorTagProps<T, K>): HtmlSafeString {
  const { for: form, name, alwaysRender = false, ...rest } = props;
  const message = form.errors[name];
  if (!alwaysRender && !message) {
    return safe("");
  }
  return html`<span${__jsxSpread(rest)}>${message ?? ""}</span>`;
}

export interface InputProps<
  T extends Record<string, any>,
  K extends keyof T & string = keyof T & string
> extends Omit<JSX.IntrinsicElements["input"], "name" | "value" | "for" | "children"> {
  /** Bound `LiveForm<T>` */
  for: LiveForm<T>;
  /** Typed field name on `T` */
  name: K;
  /** Input type; defaults to `"text"`. Supports `"textarea"` and `"checkbox"` natively. */
  type?: string;
  /** Optional label text rendered with `for={resolvedId}` */
  label?: string;
  /** Optional CSS class applied to `<label>` */
  labelClass?: string;
  /** Whether to render `<ErrorTag />` below the control (default `true`) */
  showError?: boolean;
  /** When `true`, renders the error `<span>` even when empty (default `false`) */
  alwaysRenderError?: boolean;
  /** Optional `id` attribute for the error `<span>` */
  errorId?: string;
  /** CSS class for the error `<span>` (default `"invalid-feedback"`) */
  errorClass?: string;
  /** Optional CSS class applied to the wrapper `<div>` */
  wrapperClass?: string;
}

function isCheckboxChecked(raw: unknown): boolean {
  if (typeof raw === "string") {
    const normalized = raw.trim().toLowerCase();
    return normalized !== "" && normalized !== "false" && normalized !== "0";
  }
  return Boolean(raw);
}

/**
 * Typed TSX form control bound to a `LiveForm<T>` field. Computes `id`, `name`, and `value`
 * via `fieldAttrs`, renders an optional `<label>`, supports `"textarea"` and `"checkbox"`,
 * and renders `<ErrorTag />` honoring Phoenix 1.2+ `_unused_*` suppression.
 */
export function Input<
  T extends Record<string, any>,
  K extends keyof T & string = keyof T & string
>(props: InputProps<T, K>): HtmlSafeString {
  const {
    for: form,
    name,
    type,
    id,
    label,
    labelClass,
    showError = true,
    alwaysRenderError = false,
    errorId,
    errorClass,
    wrapperClass,
    ...inputRest
  } = props;

  const attrs = fieldAttrs(form, name, id !== undefined ? { id } : undefined);
  const resolvedId = attrs.id;

  const labelEl =
    label !== undefined
      ? html`<label${__jsxSpread({
          for: resolvedId,
          ...(labelClass !== undefined ? { class: labelClass } : {}),
        })}>${label}</label>`
      : "";

  let controlEl: HtmlSafeString;
  if (type === "textarea") {
    controlEl = html`<textarea${__jsxSpread({
      id: resolvedId,
      name: attrs.name,
      ...inputRest,
    })}>${attrs.value}</textarea>`;
  } else if (type === "checkbox") {
    const { checked: explicitChecked, ...checkboxRest } = inputRest;
    const checked =
      explicitChecked !== undefined ? Boolean(explicitChecked) : isCheckboxChecked(form.data[name]);
    controlEl = html`<input type="hidden"${__jsxAttr("name", attrs.name)} value="false"><input${__jsxSpread({
      id: resolvedId,
      type: "checkbox",
      name: attrs.name,
      value: "true",
      checked,
      ...checkboxRest,
    })}>`;
  } else {
    const inputType = type ?? "text";
    controlEl = html`<input${__jsxSpread({
      id: resolvedId,
      type: inputType,
      name: attrs.name,
      value: attrs.value,
      ...inputRest,
    })}>`;
  }

  const resolvedErrorClass = errorClass === undefined ? "invalid-feedback" : errorClass || undefined;
  const errorEl = showError
    ? ErrorTag({
        for: form,
        name,
        alwaysRender: alwaysRenderError,
        ...(errorId !== undefined ? { id: errorId } : {}),
        ...(resolvedErrorClass !== undefined ? { class: resolvedErrorClass } : {}),
      })
    : "";

  return html`<div${__jsxSpread(wrapperClass !== undefined ? { class: wrapperClass } : {})}>${labelEl}${controlEl}${errorEl}</div>`;
}
