import { ZodType } from "zod";
import {
  LiveViewChangeset,
  LiveViewChangesetErrors,
  LiveViewChangesetFactory,
  newChangesetFactory,
  visibleErrors,
} from "./changeset";

/**
 * Plain, JSON/`structuredClone`-safe form state derived from a `LiveViewChangeset<T>`.
 * Contains no methods, closures, getters, Proxies, or Symbols so it can live directly
 * in LiveView socket context across Node, Bun, and Cloudflare workerd.
 */
export interface LiveForm<T extends Record<string, any>> {
  /** Optional form namespace (e.g. "profile" -> name="profile[email]", id="profile_email") */
  as?: string;
  /** Changeset action ("validate", "submit", "save", etc.); undefined on initial empty form */
  action?: string;
  /** Current merged field values (defaults + existing + latest form params) */
  data: Partial<T>;
  /**
   * Ready-to-render field errors:
   * - Empty `{}` when `action` is undefined
   * - Filtered by Phoenix 1.2+ `_unused_<field>` keys when `action === "validate"`
   * - Unfiltered (all errors visible) on `"submit"` / `"save"` or any non-validate action
   */
  errors: LiveViewChangesetErrors<T>;
  /** Raw unfiltered schema errors from the underlying changeset */
  allErrors: LiveViewChangesetErrors<T>;
  /** True when `action` is undefined (untouched initial form) OR `changeset.valid` is true */
  valid: boolean;
  /** True when `action === "submit" || action === "save"` and `changeset.valid === true` */
  submitted: boolean;
  /** Populated with `changeset.data as T` ONLY when `changeset.action !== undefined && changeset.valid === true` */
  result?: T;
  /** Underlying LiveViewChangeset<T> for advanced use / backward compatibility */
  changeset: LiveViewChangeset<T>;
}

export interface ToFormOptions {
  /** Optional form namespace (e.g. "profile") */
  as?: string;
  /** Raw form event payload (full event or already-scoped namespace object) for `_unused_*` filtering */
  params?: Record<string, unknown>;
}

export interface CreateFormFactoryOptions<T extends Record<string, any>> {
  /** Optional form namespace (e.g. "profile" -> name="profile[email]", id="profile_email") */
  as?: string;
  /** Explicit default field values merged over inferred non-optional string defaults */
  defaults?: Partial<T>;
}

export interface LiveFormFactory<T extends Record<string, any>> {
  /** Underlying LiveViewChangesetFactory<T> for low-level changeset operations */
  changeset: LiveViewChangesetFactory<T>;
  /** Creates an untouched initial form with `action: undefined`, `errors: {}`, `valid: true`, `submitted: false` */
  empty(initial?: Partial<T>): LiveForm<T>;
  /** Validates incoming `phx-change` / `phx-auto-recover` params, hiding errors on `_unused_*` fields */
  validate(params?: Record<string, unknown>, existing?: Partial<T>): LiveForm<T>;
  /** Validates incoming `phx-submit` params, revealing all errors and populating `submitted` / `result` when valid */
  submit(params?: Record<string, unknown>, existing?: Partial<T>): LiveForm<T>;
}

export interface BoundInputAttrs {
  id: string;
  name: string;
  value: string;
  [attr: string]: unknown;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function unwrapScopedParams(
  params?: Record<string, unknown>,
  as?: string
): Record<string, unknown> | undefined {
  if (!isPlainRecord(params)) {
    return undefined;
  }
  if (as && Object.prototype.hasOwnProperty.call(params, as)) {
    const nested = params[as];
    if (isPlainRecord(nested)) {
      return nested;
    }
    if (nested === undefined || nested === null) {
      return {};
    }
  }
  return params;
}

function stripInternalFormParams(params?: Record<string, unknown>): Record<string, unknown> {
  if (!params) {
    return {};
  }
  const clean: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(params)) {
    if (key === "_target" || key === "_csrf_token" || key.startsWith("_unused_")) {
      continue;
    }
    clean[key] = value;
  }
  return clean;
}

function extractObjectShape(schema: unknown): Record<string, unknown> | undefined {
  let current: any = schema;
  const visited = new Set<unknown>();
  while (current && typeof current === "object" && !visited.has(current)) {
    visited.add(current);
    const def = current._def ?? current.def;
    if (!def || typeof def !== "object") {
      return undefined;
    }
    const typeName: string | undefined = def.typeName ?? def.type;
    if (typeName === "ZodObject" || typeName === "object") {
      if (typeof def.shape === "function") {
        return def.shape();
      }
      if (current.shape && typeof current.shape === "object") {
        return current.shape;
      }
      if (def.shape && typeof def.shape === "object") {
        return def.shape;
      }
      return undefined;
    }
    if (typeName === "ZodEffects" && def.schema) {
      current = def.schema;
      continue;
    }
    return undefined;
  }
  return undefined;
}

function isNonOptionalStringSchema(schema: unknown): boolean {
  let current: any = schema;
  const visited = new Set<unknown>();
  while (current && typeof current === "object" && !visited.has(current)) {
    visited.add(current);
    const def = current._def ?? current.def;
    if (!def || typeof def !== "object") {
      return false;
    }
    const typeName: string | undefined = def.typeName ?? def.type;
    if (typeName === "ZodOptional" || typeName === "optional") {
      return false;
    }
    if (typeName === "ZodString" || typeName === "string") {
      return true;
    }
    if (typeName === "ZodEffects" && def.schema) {
      current = def.schema;
      continue;
    }
    if (
      (typeName === "ZodDefault" ||
        typeName === "default" ||
        typeName === "ZodNullable" ||
        typeName === "nullable") &&
      def.innerType
    ) {
      current = def.innerType;
      continue;
    }
    return false;
  }
  return false;
}

function inferStringDefaults<T extends Record<string, any>>(schema: ZodType<T, any, any>): Partial<T> {
  const shape = extractObjectShape(schema);
  if (!shape) {
    return {};
  }
  const defaults: Record<string, unknown> = {};
  for (const [key, fieldSchema] of Object.entries(shape)) {
    if (isNonOptionalStringSchema(fieldSchema)) {
      defaults[key] = "";
    }
  }
  return defaults as Partial<T>;
}

function clonePlainChangeset<T extends Record<string, any>>(
  changeset: LiveViewChangeset<T>
): LiveViewChangeset<T> {
  const cloned: LiveViewChangeset<T> = {
    action: changeset.action,
    changes: { ...(changeset.changes ?? {}) },
    data: { ...(changeset.data ?? {}) },
    valid: Boolean(changeset.valid),
  };
  if (changeset.errors) {
    cloned.errors = { ...changeset.errors };
  }
  return cloned;
}

/**
 * Converts a `LiveViewChangeset<T>` into a plain, `structuredClone`-safe `LiveForm<T>`
 * with pre-filtered `errors` honoring Phoenix 1.2+ `_unused_*` tracking on `"validate"`.
 */
export function toForm<T extends Record<string, any>>(
  changeset: LiveViewChangeset<T>,
  options?: ToFormOptions
): LiveForm<T> {
  const as = options?.as;
  const scopedParams = unwrapScopedParams(options?.params, as);
  const allErrors: LiveViewChangesetErrors<T> = changeset.errors ? { ...changeset.errors } : {};
  const data: Partial<T> = { ...(changeset.data ?? {}) };
  const clonedChangeset = clonePlainChangeset(changeset);

  if (!changeset.action) {
    return {
      ...(as !== undefined ? { as } : {}),
      action: undefined,
      data,
      errors: {},
      allErrors,
      valid: true,
      submitted: false,
      result: undefined,
      changeset: clonedChangeset,
    };
  }

  const isValidate = changeset.action === "validate";
  const errors: LiveViewChangesetErrors<T> = isValidate
    ? visibleErrors(changeset, scopedParams)
    : ({ ...allErrors } as LiveViewChangesetErrors<T>);
  const valid = Boolean(changeset.valid);
  const submitted =
    (changeset.action === "submit" || changeset.action === "save") && valid;
  const result = valid ? ({ ...data } as T) : undefined;

  return {
    ...(as !== undefined ? { as } : {}),
    action: changeset.action,
    data,
    errors,
    allErrors,
    valid,
    submitted,
    result,
    changeset: clonedChangeset,
  };
}

/**
 * Creates a typed form factory around a Zod schema that produces plain `LiveForm<T>`
 * values via `.empty()`, `.validate()`, and `.submit()`.
 */
export function createFormFactory<T extends Record<string, any>>(
  schema: ZodType<T, any, any>,
  options?: CreateFormFactoryOptions<T>
): LiveFormFactory<T> {
  const changeset = newChangesetFactory<T>(schema);
  const inferredStringDefaults = inferStringDefaults(schema);
  const baseDefaults: Partial<T> = {
    ...inferredStringDefaults,
    ...(options?.defaults ?? {}),
  };
  const as = options?.as;

  return {
    changeset,
    empty(initial?: Partial<T>): LiveForm<T> {
      const existingData: Partial<T> = { ...baseDefaults, ...(initial ?? {}) };
      const cs = changeset(existingData, {});
      return toForm(cs, { as });
    },
    validate(params?: Record<string, unknown>, existing?: Partial<T>): LiveForm<T> {
      const scopedParams = unwrapScopedParams(params, as);
      const cleanParams = stripInternalFormParams(scopedParams);
      const existingData: Partial<T> = { ...baseDefaults, ...(existing ?? {}) };
      const cs = changeset(existingData, cleanParams as Partial<T>, "validate");
      return toForm(cs, { as, params });
    },
    submit(params?: Record<string, unknown>, existing?: Partial<T>): LiveForm<T> {
      const scopedParams = unwrapScopedParams(params, as);
      const cleanParams = stripInternalFormParams(scopedParams);
      const existingData: Partial<T> = { ...baseDefaults, ...(existing ?? {}) };
      const cs = changeset(existingData, cleanParams as Partial<T>, "submit");
      return toForm(cs, { as, params });
    },
  };
}

/**
 * Computes HTML input attributes (`id`, `name`, `value`, plus optional overrides) for a
 * typed field on a `LiveForm<T>`. Merging `overrides` before spreading avoids duplicate
 * attributes in compiled TSX templates.
 */
export function fieldAttrs<T extends Record<string, any>, K extends keyof T & string>(
  form: LiveForm<T>,
  field: K,
  overrides?: Record<string, unknown>
): BoundInputAttrs {
  const raw = form.data[field];
  const value = raw === undefined || raw === null ? "" : String(raw);
  return {
    id: form.as ? `${form.as}_${field}` : field,
    name: form.as ? `${form.as}[${field}]` : field,
    value,
    ...overrides,
  };
}

/**
 * Returns a typed attribute binder curried over a `LiveForm<T>` for headless inputs:
 * `const input = bindInputs(ctx.form); <input type="email" {...input("email")} />`
 */
export function bindInputs<T extends Record<string, any>>(form: LiveForm<T>) {
  return <K extends keyof T & string>(
    field: K,
    overrides?: Record<string, unknown>
  ): BoundInputAttrs => fieldAttrs(form, field, overrides);
}
