import { BoundInputAttrs, fieldAttrs, html, HtmlSafeString, join, LiveForm, safe } from "../server";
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

interface BaseFieldProps<
  T extends Record<string, any>,
  K extends keyof T & string = keyof T & string
> {
  /** Bound `LiveForm<T>` */
  for: LiveForm<T>;
  /** Typed field name on `T` */
  name: K;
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

export interface InputProps<
  T extends Record<string, any>,
  K extends keyof T & string = keyof T & string
> extends Omit<JSX.IntrinsicElements["input"], "name" | "value" | "for" | "children">,
    BaseFieldProps<T, K> {
  /** Input type; defaults to `"text"`. Supports `"textarea"` and `"checkbox"` natively. */
  type?: string;
}

/**
 * Single `<option>` item accepted by `<Select options={...} />`.
 */
export type SelectOption =
  | string
  | {
      label: string;
      value: string | number;
      disabled?: boolean;
    };

/**
 * Flat array of `SelectOption` entries or grouped `{ [optgroupLabel]: SelectOption[] }` map.
 */
export type SelectOptions =
  | readonly SelectOption[]
  | Record<string, readonly SelectOption[]>;

export interface SelectProps<
  T extends Record<string, any>,
  K extends keyof T & string = keyof T & string
> extends Omit<JSX.IntrinsicElements["select"], "name" | "value" | "for" | "children">,
    BaseFieldProps<T, K> {
  /**
   * Flat array of option strings/objects or grouped `{ [group]: SelectOption[] }` map.
   */
  options: SelectOptions;
  /**
   * Optional placeholder `<option value="">...</option>` prepended before all options.
   */
  prompt?: string;
}

export interface TextareaProps<
  T extends Record<string, any>,
  K extends keyof T & string = keyof T & string
> extends Omit<JSX.IntrinsicElements["textarea"], "name" | "value" | "for" | "children">,
    BaseFieldProps<T, K> {}

export interface CheckboxProps<
  T extends Record<string, any>,
  K extends keyof T & string = keyof T & string
> extends Omit<JSX.IntrinsicElements["input"], "name" | "value" | "type" | "for" | "children">,
    BaseFieldProps<T, K> {
  /** Optional explicit checked override (defaults to coercing `form.data[name]`) */
  checked?: boolean;
}

function isCheckboxChecked(raw: unknown): boolean {
  if (typeof raw === "string") {
    const normalized = raw.trim().toLowerCase();
    return normalized !== "" && normalized !== "false" && normalized !== "0";
  }
  return Boolean(raw);
}

function renderTextareaControl(
  attrs: BoundInputAttrs,
  textareaRest: Record<string, unknown>
): HtmlSafeString {
  return html`<textarea${__jsxSpread({
    id: attrs.id,
    name: attrs.name,
    ...textareaRest,
  })}>${attrs.value}</textarea>`;
}

function renderCheckboxControl<T extends Record<string, any>, K extends keyof T & string>(
  form: LiveForm<T>,
  name: K,
  attrs: BoundInputAttrs,
  rest: Record<string, unknown>
): HtmlSafeString {
  const { checked: explicitChecked, ...checkboxRest } = rest;
  const checked =
    explicitChecked !== undefined ? Boolean(explicitChecked) : isCheckboxChecked(form.data[name]);
  return html`<input type="hidden"${__jsxAttr("name", attrs.name)} value="false"><input${__jsxSpread({
    id: attrs.id,
    type: "checkbox",
    name: attrs.name,
    value: "true",
    checked,
    ...checkboxRest,
  })}>`;
}

function buildSelectedMatcher(raw: unknown): (value: string) => boolean {
  if (raw === undefined || raw === null) {
    return () => false;
  }
  if (Array.isArray(raw)) {
    const set = new Set(raw.map((v) => String(v)));
    return (val: string) => set.has(val);
  }
  const target = String(raw);
  return (val: string) => val === target;
}

function renderSelectOption(
  option: SelectOption,
  isSelected: (value: string) => boolean
): HtmlSafeString {
  const label = typeof option === "string" ? option : option.label;
  const value = typeof option === "string" ? option : String(option.value);
  const disabled = typeof option === "string" ? false : Boolean(option.disabled);
  const selected = isSelected(value);
  return html`<option${__jsxSpread({
    value,
    ...(selected ? { selected: true } : {}),
    ...(disabled ? { disabled: true } : {}),
  })}>${label}</option>`;
}

function renderSelectOptions(
  options: SelectOptions,
  isSelected: (value: string) => boolean,
  prompt?: string
): HtmlSafeString {
  const parts: HtmlSafeString[] = [];
  if (prompt !== undefined) {
    parts.push(html`<option value="">${prompt}</option>`);
  }
  if (Array.isArray(options)) {
    for (const opt of options as readonly SelectOption[]) {
      parts.push(renderSelectOption(opt, isSelected));
    }
  } else {
    for (const [groupLabel, groupOptions] of Object.entries(options as Record<string, readonly SelectOption[]>)) {
      const renderedGroupOpts = join(
        groupOptions.map((opt: SelectOption) => renderSelectOption(opt, isSelected))
      );
      parts.push(html`<optgroup${__jsxAttr("label", groupLabel)}>${renderedGroupOpts}</optgroup>`);
    }
  }
  return join(parts);
}

function renderFieldWrapper<T extends Record<string, any>, K extends keyof T & string>(
  form: LiveForm<T>,
  name: K,
  resolvedId: string,
  controlEl: HtmlSafeString,
  opts: {
    label?: string;
    labelClass?: string;
    showError?: boolean;
    alwaysRenderError?: boolean;
    errorId?: string;
    errorClass?: string;
    wrapperClass?: string;
  }
): HtmlSafeString {
  const {
    label,
    labelClass,
    showError = true,
    alwaysRenderError = false,
    errorId,
    errorClass,
    wrapperClass,
  } = opts;

  const labelEl =
    label !== undefined
      ? html`<label${__jsxSpread({
          for: resolvedId,
          ...(labelClass !== undefined ? { class: labelClass } : {}),
        })}>${label}</label>`
      : "";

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

  let controlEl: HtmlSafeString;
  if (type === "textarea") {
    controlEl = renderTextareaControl(attrs, inputRest);
  } else if (type === "checkbox") {
    controlEl = renderCheckboxControl(form, name, attrs, inputRest);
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

  return renderFieldWrapper(form, name, resolvedId, controlEl, {
    label,
    labelClass,
    showError,
    alwaysRenderError,
    errorId,
    errorClass,
    wrapperClass,
  });
}

/**
 * Typed TSX `<select>` component bound to a `LiveForm<T>` field.
 * Supports flat string/object options, grouped `{ [group]: SelectOption[] }` optgroups,
 * optional `prompt`, XSS-safe escaping, `selected` matching against `form.data[name]`,
 * and `<ErrorTag />` validation display.
 * @example
 * ```tsx
 * <Select
 *   for={ctx.form}
 *   name="role"
 *   label="Role"
 *   prompt="Choose a role"
 *   options={[
 *     { label: "Admin", value: "admin" },
 *     { label: "Member", value: "member" },
 *   ]}
 * />
 * ```
 */
export function Select<
  T extends Record<string, any>,
  K extends keyof T & string = keyof T & string
>(props: SelectProps<T, K>): HtmlSafeString {
  const {
    for: form,
    name,
    options,
    prompt,
    id,
    label,
    labelClass,
    showError = true,
    alwaysRenderError = false,
    errorId,
    errorClass,
    wrapperClass,
    ...selectRest
  } = props;

  const attrs = fieldAttrs(form, name, id !== undefined ? { id } : undefined);
  const resolvedId = attrs.id;
  const isSelected = buildSelectedMatcher(form.data[name]);
  const optionsEl = renderSelectOptions(options, isSelected, prompt);

  const controlEl = html`<select${__jsxSpread({
    id: resolvedId,
    name: attrs.name,
    ...selectRest,
  })}>${optionsEl}</select>`;

  return renderFieldWrapper(form, name, resolvedId, controlEl, {
    label,
    labelClass,
    showError,
    alwaysRenderError,
    errorId,
    errorClass,
    wrapperClass,
  });
}

/**
 * Typed TSX `<textarea>` component bound to a `LiveForm<T>` field.
 * Computes `id` and `name` via `fieldAttrs`, safely escapes textarea content,
 * and renders optional `<label>` and `<ErrorTag />`.
 * @example
 * ```tsx
 * <Textarea for={ctx.form} name="bio" label="Bio" rows={4} placeholder="Tell us about yourself" />
 * ```
 */
export function Textarea<
  T extends Record<string, any>,
  K extends keyof T & string = keyof T & string
>(props: TextareaProps<T, K>): HtmlSafeString {
  const {
    for: form,
    name,
    id,
    label,
    labelClass,
    showError = true,
    alwaysRenderError = false,
    errorId,
    errorClass,
    wrapperClass,
    ...textareaRest
  } = props;

  const attrs = fieldAttrs(form, name, id !== undefined ? { id } : undefined);
  const resolvedId = attrs.id;
  const controlEl = renderTextareaControl(attrs, textareaRest);

  return renderFieldWrapper(form, name, resolvedId, controlEl, {
    label,
    labelClass,
    showError,
    alwaysRenderError,
    errorId,
    errorClass,
    wrapperClass,
  });
}

/**
 * Typed TSX `<input type="checkbox">` component bound to a `LiveForm<T>` field.
 * Emits a hidden `value="false"` input immediately before the `value="true"` checkbox
 * so unchecked submissions send `"false"`, matching Phoenix LiveView and `<Input type="checkbox">`.
 * @example
 * ```tsx
 * <Checkbox for={ctx.form} name="agree" label="I accept the terms" />
 * ```
 */
export function Checkbox<
  T extends Record<string, any>,
  K extends keyof T & string = keyof T & string
>(props: CheckboxProps<T, K>): HtmlSafeString {
  const {
    for: form,
    name,
    id,
    label,
    labelClass,
    showError = true,
    alwaysRenderError = false,
    errorId,
    errorClass,
    wrapperClass,
    ...checkboxRest
  } = props;

  const attrs = fieldAttrs(form, name, id !== undefined ? { id } : undefined);
  const resolvedId = attrs.id;
  const controlEl = renderCheckboxControl(form, name, attrs, checkboxRest);

  return renderFieldWrapper(form, name, resolvedId, controlEl, {
    label,
    labelClass,
    showError,
    alwaysRenderError,
    errorId,
    errorClass,
    wrapperClass,
  });
}
