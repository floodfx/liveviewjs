import {
  Checkbox,
  createFormFactory,
  createLiveView,
  Form,
  Input,
  type LiveForm,
  Select,
  Textarea,
} from "liveviewjs";
import { z } from "zod";

export type CurrencyCode = "USD" | "EUR" | "GBP" | "CAD";

export interface InvoiceLineItem {
  id: string;
  description: string;
  quantity: string;
  unitPrice: string;
}

export interface InvoiceLineItemErrors {
  description?: string;
  quantity?: string;
  unitPrice?: string;
}

function coerceBoolean(val: unknown): boolean {
  if (Array.isArray(val)) return coerceBoolean(val[val.length - 1]);
  if (typeof val === "boolean") return val;
  if (typeof val === "string") {
    const norm = val.trim().toLowerCase();
    return norm === "true" || norm === "on" || norm === "1";
  }
  return Boolean(val);
}

const invoiceHeaderSchema = z.object({
  clientName: z.string().min(2, "Client name must be at least 2 characters"),
  clientEmail: z.string().refine((val) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(val.trim()), {
    message: "Enter a valid billing email",
  }),
  department: z.string().min(1, "Select a billing department"),
  currency: z.enum(["USD", "EUR", "GBP", "CAD"]),
  taxRate: z.enum(["0", "5", "8.25", "10", "20"]),
  applyDiscount: z.preprocess(coerceBoolean, z.boolean()),
  sendCopy: z.preprocess(coerceBoolean, z.boolean()),
  notes: z.string().max(400, "Notes must be 400 characters or fewer"),
});

export type InvoiceHeaderData = z.infer<typeof invoiceHeaderSchema>;

const lineItemSchema = z.object({
  description: z
    .string()
    .transform((v) => v.trim())
    .refine((v) => v.length >= 2, "Description must be at least 2 characters"),
  quantity: z.preprocess(
    (v) => Number(v),
    z
      .number()
      .refine((n) => Number.isFinite(n) && n >= 1 && n <= 999, "Qty must be between 1 and 999")
  ),
  unitPrice: z.preprocess(
    (v) => Number(v),
    z.number().refine((n) => Number.isFinite(n) && n >= 0, "Unit price must be 0 or greater")
  ),
});

export const invoiceForm = createFormFactory(invoiceHeaderSchema, {
  as: "invoice",
  defaults: {
    clientName: "Acme Realtime Labs",
    clientEmail: "billing@acmerealtimelabs.dev",
    department: "platform-eng",
    currency: "USD",
    taxRate: "8.25",
    applyDiscount: false,
    sendCopy: true,
    notes: "Net 30 terms. Thank you for building with LiveViewJS.",
  },
});

export interface SavedInvoice {
  invoiceNumber: string;
  header: InvoiceHeaderData;
  items: Array<{ id: string; description: string; quantity: number; unitPrice: number }>;
  subtotal: number;
  discountAmount: number;
  taxAmount: number;
  total: number;
}

export interface DynamicFormContext {
  form: LiveForm<InvoiceHeaderData>;
  items: InvoiceLineItem[];
  itemErrors: Record<string, InvoiceLineItemErrors>;
  showAllItemErrors: boolean;
  nextItemId: number;
  savedInvoice?: SavedInvoice;
}

export type DynamicFormEvents =
  | { type: "validate"; invoice?: Record<string, unknown>; items?: Record<string, unknown> }
  | { type: "save"; invoice?: Record<string, unknown>; items?: Record<string, unknown> }
  | { type: "add-item" }
  | { type: "duplicate-item"; id: string }
  | { type: "remove-item"; id: string }
  | { type: "reset-invoice" };

const CURRENCY_SYMBOLS: Record<CurrencyCode, string> = {
  USD: "$",
  EUR: "€",
  GBP: "£",
  CAD: "CA$",
};

const DEPARTMENT_OPTIONS = {
  Engineering: [
    { label: "Platform Engineering", value: "platform-eng" },
    { label: "Realtime Infrastructure", value: "realtime-infra" },
    { label: "Developer Experience", value: "devex" },
  ],
  "Design & Product": [
    { label: "Design Systems", value: "design-systems" },
    { label: "Product Operations", value: "product-ops" },
  ],
} as const;

const CURRENCY_OPTIONS = [
  { label: "USD ($)", value: "USD" },
  { label: "EUR (€)", value: "EUR" },
  { label: "GBP (£)", value: "GBP" },
  { label: "CAD (CA$)", value: "CAD" },
] as const;

const TAX_OPTIONS = [
  { label: "0% (Tax Exempt)", value: "0" },
  { label: "5% (Standard Low)", value: "5" },
  { label: "8.25% (US Sales)", value: "8.25" },
  { label: "10% (GST)", value: "10" },
  { label: "20% (EU VAT)", value: "20" },
] as const;

function createSeedItems(): InvoiceLineItem[] {
  return [
    {
      id: "line-1",
      description: "LiveViewJS Architecture & TSX Migration Sprint",
      quantity: "2",
      unitPrice: "1450",
    },
    {
      id: "line-2",
      description: "Zero-Host WASM Edge Preview Setup",
      quantity: "1",
      unitPrice: "850",
    },
  ];
}

function normalizeHeaderParams(raw?: Record<string, unknown>): Record<string, unknown> {
  if (!raw || typeof raw !== "object") return {};
  const out: Record<string, unknown> = { ...raw };
  if ("applyDiscount" in out) {
    out.applyDiscount = coerceBoolean(out.applyDiscount);
  }
  if ("sendCopy" in out) {
    out.sendCopy = coerceBoolean(out.sendCopy);
  }
  return out;
}

function mergeIncomingItems(
  current: InvoiceLineItem[],
  incoming?: Record<string, unknown>
): InvoiceLineItem[] {
  if (!incoming || typeof incoming !== "object") return current;
  return current.map((item) => {
    const rawRow = incoming[item.id];
    if (!rawRow || typeof rawRow !== "object") return item;
    const row = rawRow as Record<string, unknown>;
    return {
      ...item,
      description: typeof row.description === "string" ? row.description : item.description,
      quantity: typeof row.quantity === "string" ? row.quantity : item.quantity,
      unitPrice: typeof row.unitPrice === "string" ? row.unitPrice : item.unitPrice,
    };
  });
}

function validateLineItems(items: InvoiceLineItem[]): {
  valid: boolean;
  errors: Record<string, InvoiceLineItemErrors>;
  parsed: Array<{ id: string; description: string; quantity: number; unitPrice: number }>;
} {
  const errors: Record<string, InvoiceLineItemErrors> = {};
  const parsed: Array<{ id: string; description: string; quantity: number; unitPrice: number }> =
    [];
  let valid = items.length > 0;

  for (const item of items) {
    const res = lineItemSchema.safeParse(item);
    if (res.success) {
      parsed.push({
        id: item.id,
        description: res.data.description,
        quantity: res.data.quantity,
        unitPrice: res.data.unitPrice,
      });
    } else {
      valid = false;
      const rowErrors: InvoiceLineItemErrors = {};
      for (const issue of res.error.issues) {
        const field = issue.path[0];
        if (field === "description" || field === "quantity" || field === "unitPrice") {
          rowErrors[field] = issue.message;
        }
      }
      errors[item.id] = rowErrors;
    }
  }

  return { valid, errors, parsed };
}

function computeTotals(
  items: InvoiceLineItem[],
  taxRateRaw: unknown,
  applyDiscountRaw: unknown
): {
  subtotal: number;
  discountAmount: number;
  taxAmount: number;
  total: number;
} {
  let subtotal = 0;
  for (const item of items) {
    const qty = Number(item.quantity);
    const price = Number(item.unitPrice);
    if (Number.isFinite(qty) && qty > 0 && Number.isFinite(price) && price >= 0) {
      subtotal += qty * price;
    }
  }
  const applyDiscount = coerceBoolean(applyDiscountRaw);
  const discountAmount = applyDiscount ? subtotal * 0.1 : 0;
  const taxable = Math.max(0, subtotal - discountAmount);
  const taxRate = Number(taxRateRaw ?? 0);
  const taxAmount = Number.isFinite(taxRate) ? taxable * (taxRate / 100) : 0;
  const total = taxable + taxAmount;
  return { subtotal, discountAmount, taxAmount, total };
}

function formatMoney(amount: number, currency: unknown): string {
  const code: CurrencyCode =
    currency === "EUR" || currency === "GBP" || currency === "CAD" ? currency : "USD";
  const symbol = CURRENCY_SYMBOLS[code];
  return `${symbol}${amount.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export const tsxDynamicFormLiveView = createLiveView<DynamicFormContext, DynamicFormEvents>({
  mount(socket) {
    socket.assign({
      form: invoiceForm.empty(),
      items: createSeedItems(),
      itemErrors: {},
      showAllItemErrors: false,
      nextItemId: 3,
      savedInvoice: undefined,
    });
  },
  handleEvent(event, socket) {
    const ctx = socket.context;
    switch (event.type) {
      case "validate": {
        const normalizedHeader = normalizeHeaderParams(event.invoice);
        const form = invoiceForm.validate({ invoice: normalizedHeader }, ctx.form.data);
        const items = mergeIncomingItems(ctx.items, event.items);
        const { errors } = validateLineItems(items);
        socket.assign({
          form,
          items,
          itemErrors: ctx.showAllItemErrors ? errors : {},
        });
        break;
      }
      case "save": {
        const normalizedHeader = normalizeHeaderParams(event.invoice);
        const form = invoiceForm.submit({ invoice: normalizedHeader }, ctx.form.data);
        const items = mergeIncomingItems(ctx.items, event.items);
        const itemValidation = validateLineItems(items);

        if (form.result && itemValidation.valid) {
          const totals = computeTotals(items, form.result.taxRate, form.result.applyDiscount);
          const seq = String(1000 + ctx.nextItemId * 17);
          socket.assign({
            form,
            items,
            itemErrors: {},
            showAllItemErrors: false,
            savedInvoice: {
              invoiceNumber: `INV-2026-${seq}`,
              header: form.result,
              items: itemValidation.parsed,
              ...totals,
            },
          });
        } else {
          socket.assign({
            form,
            items,
            itemErrors: itemValidation.errors,
            showAllItemErrors: true,
            savedInvoice: undefined,
          });
        }
        break;
      }
      case "add-item": {
        const id = `line-${ctx.nextItemId}`;
        socket.assign({
          items: [...ctx.items, { id, description: "", quantity: "1", unitPrice: "250" }],
          nextItemId: ctx.nextItemId + 1,
        });
        break;
      }
      case "duplicate-item": {
        const source = ctx.items.find((i) => i.id === event.id);
        if (!source) return;
        const id = `line-${ctx.nextItemId}`;
        const idx = ctx.items.findIndex((i) => i.id === event.id);
        const nextItems = [...ctx.items];
        nextItems.splice(idx + 1, 0, {
          ...source,
          id,
          description: source.description ? `${source.description} (copy)` : "",
        });
        socket.assign({
          items: nextItems,
          nextItemId: ctx.nextItemId + 1,
        });
        break;
      }
      case "remove-item": {
        if (ctx.items.length <= 1) return;
        const nextErrors = { ...ctx.itemErrors };
        delete nextErrors[event.id];
        socket.assign({
          items: ctx.items.filter((i) => i.id !== event.id),
          itemErrors: nextErrors,
        });
        break;
      }
      case "reset-invoice": {
        socket.assign({
          form: invoiceForm.empty(),
          items: createSeedItems(),
          itemErrors: {},
          showAllItemErrors: false,
          nextItemId: 3,
          savedInvoice: undefined,
        });
        break;
      }
    }
  },
  render(ctx, meta) {
    const currency = ctx.form.data.currency ?? "USD";
    const totals = computeTotals(
      ctx.items,
      ctx.form.data.taxRate ?? "0",
      ctx.form.data.applyDiscount ?? false
    );
    const selectClass =
      "block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 shadow-xs focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/25";
    const textareaClass =
      "block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 shadow-xs focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/25";

    return (
      <section
        id="tsx-dynamic-form"
        className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="mb-1">Dynamic Invoice Builder</h1>
            <p className="m-0 text-sm text-slate-600">
              Typed <code className="text-xs">&lt;Select&gt;</code>,{" "}
              <code className="text-xs">&lt;Textarea&gt;</code>, and{" "}
              <code className="text-xs">&lt;Checkbox&gt;</code> form helpers combined with nested
              dynamic line items and live Zod totals.
            </p>
          </div>
          <span
            id="invoice-live-total-pill"
            className="inline-flex items-center rounded-full border border-brand/25 bg-teal-50 px-3.5 py-1 font-mono text-sm font-bold text-brand-dark">
            Total: {formatMoney(totals.total, currency)}
          </span>
        </div>

        <Form
          id="invoice-builder-form"
          for={ctx.form}
          csrfToken={meta.csrfToken}
          novalidate
          phx-change="validate"
          phx-auto-recover="validate"
          phx-submit="save"
          className="mt-6 space-y-6">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Input
              for={ctx.form}
              name="clientName"
              label="Client / Organization"
              placeholder="Acme Corp"
            />
            <Input
              for={ctx.form}
              name="clientEmail"
              type="email"
              label="Billing Email"
              placeholder="billing@example.com"
            />
            <Select
              for={ctx.form}
              name="department"
              label="Department"
              prompt="Choose a department..."
              options={DEPARTMENT_OPTIONS}
              className={selectClass}
            />
            <div className="grid grid-cols-2 gap-3">
              <Select
                for={ctx.form}
                name="currency"
                label="Currency"
                options={CURRENCY_OPTIONS}
                className={selectClass}
              />
              <Select
                for={ctx.form}
                name="taxRate"
                label="Tax Rate"
                options={TAX_OPTIONS}
                className={selectClass}
              />
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="m-0 text-base font-semibold text-slate-900">
                  Line Items ({ctx.items.length})
                </h2>
                <p className="m-0 text-xs text-slate-500">
                  Add, duplicate, or remove nested expense rows with instant recalculation.
                </p>
              </div>
              <button
                id="invoice-add-item-btn"
                type="button"
                phx-click="add-item"
                className="border-brand/40 bg-teal-50 text-xs font-semibold text-brand-dark hover:bg-teal-100">
                + Add line item
              </button>
            </div>

            <div id="invoice-line-items" className="space-y-3">
              {ctx.items.map((item, idx) => {
                const rowErrors = ctx.itemErrors[item.id];
                const qty = Number(item.quantity);
                const price = Number(item.unitPrice);
                const lineSubtotal =
                  Number.isFinite(qty) && Number.isFinite(price) && qty > 0 && price >= 0
                    ? qty * price
                    : 0;

                return (
                  <div
                    key={item.id}
                    id={`row-${item.id}`}
                    className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-white p-3.5 sm:grid-cols-12">
                    <div className="sm:col-span-5">
                      <label htmlFor={`desc-${item.id}`} className="text-xs">
                        Item #{idx + 1} Description
                      </label>
                      <input
                        id={`desc-${item.id}`}
                        type="text"
                        name={`items[${item.id}][description]`}
                        value={item.description}
                        placeholder="Consulting, hosting, license..."
                      />
                      {rowErrors?.description && (
                        <span className="invalid-feedback">{rowErrors.description}</span>
                      )}
                    </div>

                    <div className="sm:col-span-2">
                      <label htmlFor={`qty-${item.id}`} className="text-xs">
                        Qty
                      </label>
                      <input
                        id={`qty-${item.id}`}
                        type="number"
                        name={`items[${item.id}][quantity]`}
                        min={1}
                        max={999}
                        value={item.quantity}
                        className="block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm text-slate-900 shadow-xs focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/25"
                      />
                      {rowErrors?.quantity && (
                        <span className="invalid-feedback">{rowErrors.quantity}</span>
                      )}
                    </div>

                    <div className="sm:col-span-2">
                      <label htmlFor={`price-${item.id}`} className="text-xs">
                        Unit Price
                      </label>
                      <input
                        id={`price-${item.id}`}
                        type="number"
                        name={`items[${item.id}][unitPrice]`}
                        min={0}
                        step="0.01"
                        value={item.unitPrice}
                        className="block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm text-slate-900 shadow-xs focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/25"
                      />
                      {rowErrors?.unitPrice && (
                        <span className="invalid-feedback">{rowErrors.unitPrice}</span>
                      )}
                    </div>

                    <div className="flex flex-col justify-between sm:col-span-3 sm:items-end">
                      <span className="font-mono text-sm font-semibold text-slate-900">
                        {formatMoney(lineSubtotal, currency)}
                      </span>
                      <div className="mt-2 flex items-center gap-1.5">
                        <button
                          type="button"
                          phx-click="duplicate-item"
                          phx-value-id={item.id}
                          className="px-2 py-1 text-xs text-slate-600">
                          Duplicate
                        </button>
                        <button
                          type="button"
                          phx-click="remove-item"
                          phx-value-id={item.id}
                          disabled={ctx.items.length <= 1}
                          className={
                            ctx.items.length <= 1
                              ? "cursor-not-allowed px-2 py-1 text-xs opacity-40"
                              : "border-rose-200 px-2 py-1 text-xs text-rose-600 hover:bg-rose-50"
                          }>
                          Remove
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <div className="space-y-4 lg:col-span-7">
              <div className="space-y-2.5 rounded-xl border border-slate-200 bg-slate-50 p-4">
                <Checkbox
                  for={ctx.form}
                  name="applyDiscount"
                  label="Apply 10% loyal-partner discount"
                  wrapperClass="flex flex-row-reverse items-center justify-end gap-2.5"
                  labelClass="mb-0 cursor-pointer text-sm font-medium text-slate-800"
                  className="h-4 w-4 rounded border-slate-300 accent-brand"
                />
                <Checkbox
                  for={ctx.form}
                  name="sendCopy"
                  label="Email a PDF receipt copy to accounting"
                  wrapperClass="flex flex-row-reverse items-center justify-end gap-2.5"
                  labelClass="mb-0 cursor-pointer text-sm font-medium text-slate-800"
                  className="h-4 w-4 rounded border-slate-300 accent-brand"
                />
              </div>

              <Textarea
                for={ctx.form}
                name="notes"
                label="Payment Terms & Notes"
                rows={3}
                placeholder="Add PO number, wire instructions, or thank-you note..."
                className={textareaClass}
              />
            </div>

            <div className="flex flex-col justify-between rounded-xl border border-slate-200 bg-slate-900 p-5 text-white lg:col-span-5">
              <div>
                <h2 className="m-0 text-sm font-semibold tracking-wide text-brand uppercase">
                  Live Summary
                </h2>
                <dl className="mt-4 mb-0 space-y-2.5 text-sm">
                  <div className="flex items-center justify-between text-slate-300">
                    <dt>Subtotal</dt>
                    <dd id="invoice-subtotal" className="m-0 font-mono">
                      {formatMoney(totals.subtotal, currency)}
                    </dd>
                  </div>
                  {totals.discountAmount > 0 && (
                    <div className="flex items-center justify-between text-emerald-400">
                      <dt>Partner Discount (10%)</dt>
                      <dd id="invoice-discount" className="m-0 font-mono">
                        -{formatMoney(totals.discountAmount, currency)}
                      </dd>
                    </div>
                  )}
                  <div className="flex items-center justify-between text-slate-300">
                    <dt>Tax ({ctx.form.data.taxRate ?? "0"}%)</dt>
                    <dd id="invoice-tax" className="m-0 font-mono">
                      {formatMoney(totals.taxAmount, currency)}
                    </dd>
                  </div>
                  <div className="flex items-baseline justify-between border-t border-slate-700 pt-3 text-base font-bold text-white">
                    <dt>Grand Total</dt>
                    <dd id="invoice-grand-total" className="m-0 font-mono text-xl text-brand">
                      {formatMoney(totals.total, currency)}
                    </dd>
                  </div>
                </dl>
              </div>

              <div className="mt-5 flex flex-wrap gap-2">
                <button id="invoice-submit-btn" type="submit" className="flex-1">
                  Generate Invoice
                </button>
                <button
                  id="invoice-reset-btn"
                  type="button"
                  phx-click="reset-invoice"
                  className="border-slate-700 bg-slate-800 text-slate-200 hover:border-slate-600 hover:bg-slate-700">
                  Reset
                </button>
              </div>
            </div>
          </div>
        </Form>

        {ctx.savedInvoice && (
          <div
            id="invoice-saved-banner"
            role="status"
            className="mt-6 rounded-xl border border-emerald-200 bg-emerald-50 p-5 text-emerald-950">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <span className="font-mono text-xs font-bold text-emerald-700">
                  {ctx.savedInvoice.invoiceNumber}
                </span>
                <h3 className="m-0 text-base font-bold text-emerald-950">
                  Invoice issued to {ctx.savedInvoice.header.clientName} (
                  {ctx.savedInvoice.header.clientEmail})
                </h3>
              </div>
              <span className="rounded-full bg-emerald-600 px-3 py-1 font-mono text-sm font-bold text-white">
                {formatMoney(ctx.savedInvoice.total, ctx.savedInvoice.header.currency)}
              </span>
            </div>
            <p className="mt-2 mb-0 text-xs text-emerald-800">
              {ctx.savedInvoice.items.length} line item
              {ctx.savedInvoice.items.length === 1 ? "" : "s"} · Department:{" "}
              {ctx.savedInvoice.header.department} ·{" "}
              {ctx.savedInvoice.header.sendCopy
                ? "Accounting receipt queued"
                : "No accounting copy"}
            </p>
          </div>
        )}
      </section>
    );
  },
});
