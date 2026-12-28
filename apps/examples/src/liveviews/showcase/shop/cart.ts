import { createFormFactory } from "liveviewjs";
import { z } from "zod";
import type {
  CartItem,
  CartTotals,
  CheckoutFormData,
  DemoOrderSummary,
  ShippingMethod,
  ShopProduct,
  ShopQueryParams,
  ShopVariant,
  SortKey,
} from "./types";

const TAX_RATE = 0.0825;

export const SORT_OPTIONS: readonly { key: SortKey; label: string }[] = [
  { key: "featured", label: "Featured" },
  { key: "price-asc", label: "Price: Low \u2192 High" },
  { key: "price-desc", label: "Price: High \u2192 Low" },
  { key: "title-asc", label: "Title A\u2013Z" },
];

export const SHIPPING_METHODS: Record<
  ShippingMethod,
  { label: string; cost: number; eta: string }
> = {
  standard: { label: "Standard Shipping (3\u20135 days)", cost: 0, eta: "3\u20135 business days" },
  express: { label: "Express Courier (1\u20132 days)", cost: 15, eta: "1\u20132 business days" },
  pickup: { label: "In-Store Pickup", cost: 0, eta: "Ready in 2 hours" },
};

const COLOR_SWATCH_MAP: Record<string, string> = {
  green: "#2f7d57",
  olive: "#5d6c45",
  ocean: "#0cafba",
  blue: "#2563eb",
  purple: "#7c3aed",
  violet: "#6d28d9",
  red: "#dc2626",
  jam: "#881337",
  clay: "#b45309",
  black: "#0f172a",
  white: "#f8fafc",
  gray: "#64748b",
  grey: "#64748b",
  clear: "#e2e8f0",
  navy: "#1e3a8a",
  cream: "#fef3c7",
  sand: "#d6c3a5",
};

const checkboxBoolean = z.preprocess(
  (value) => value === true || value === "true" || value === "1" || value === "on",
  z.boolean()
);

const checkoutSchema = z.object({
  fullName: z.string().trim().min(2, "Please enter your full name (at least 2 characters)"),
  email: z
    .string()
    .trim()
    .refine((val) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(val), "Please enter a valid email address"),
  shippingMethod: z.enum(["standard", "express", "pickup"], {
    errorMap: () => ({ message: "Please select a shipping method" }),
  }),
  deliveryNotes: z.string().max(240, "Delivery notes must be 240 characters or fewer"),
  acceptDemoTerms: checkboxBoolean.refine(
    (val) => val === true,
    "Please acknowledge this is a demo checkout (no real payment)"
  ),
});

export const shopCheckoutForm = createFormFactory(checkoutSchema, {
  as: "checkout",
  defaults: {
    fullName: "",
    email: "",
    shippingMethod: "standard",
    deliveryNotes: "",
    acceptDemoTerms: false,
  },
});

export function matchesSearchQuery(product: ShopProduct, rawQuery: string): boolean {
  const needle = rawQuery.trim().toLowerCase();
  if (!needle) {
    return true;
  }
  const tokens = needle.split(/\s+/).filter(Boolean);
  const haystack = [
    product.title,
    product.description,
    product.productType,
    product.vendor,
    ...product.tags,
    ...product.options.flatMap((opt) => opt.values),
  ]
    .join(" ")
    .toLowerCase();
  return tokens.every((token) => haystack.includes(token));
}

export function parseSortKey(raw: string | null): SortKey {
  if (raw === "price-asc" || raw === "price-desc" || raw === "title-asc" || raw === "featured") {
    return raw;
  }
  return "featured";
}

export function sortProducts(products: readonly ShopProduct[], sort: SortKey): ShopProduct[] {
  const copy = [...products];
  if (sort === "price-asc") {
    copy.sort((a, b) => a.minPrice - b.minPrice || a.title.localeCompare(b.title));
  } else if (sort === "price-desc") {
    copy.sort((a, b) => b.minPrice - a.minPrice || a.title.localeCompare(b.title));
  } else if (sort === "title-asc") {
    copy.sort((a, b) => a.title.localeCompare(b.title));
  }
  return copy;
}

export function formatMoney(amount: number, currencyCode: string = "CAD"): string {
  try {
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: currencyCode,
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(amount);
  } catch {
    return `$${amount.toFixed(2)} ${currencyCode}`;
  }
}

export function formatProductPrice(product: ShopProduct): string {
  if (product.maxPrice > product.minPrice) {
    return `${formatMoney(product.minPrice, product.currencyCode)} \u2013 ${formatMoney(
      product.maxPrice,
      product.currencyCode
    )}`;
  }
  return formatMoney(product.minPrice, product.currencyCode);
}

export function getDefaultVariant(product: ShopProduct): ShopVariant | undefined {
  return product.variants.find((v) => v.availableForSale) ?? product.variants[0];
}

export function findMatchingVariant(
  product: ShopProduct,
  selectedOptions: Record<string, string>
): ShopVariant | undefined {
  if (product.variants.length === 0) {
    return undefined;
  }
  const exact = product.variants.find((variant) =>
    product.options.every(
      (opt) =>
        selectedOptions[opt.name] === undefined ||
        variant.selectedOptions[opt.name] === selectedOptions[opt.name]
    )
  );
  return exact ?? getDefaultVariant(product);
}

export function getSwatchColor(value: string): string | null {
  return COLOR_SWATCH_MAP[value.trim().toLowerCase()] ?? null;
}

export function toDomId(prefix: string, rawId: string): string {
  const suffix = rawId.replace(/[^a-zA-Z0-9_-]/g, "-").slice(-28);
  return `${prefix}-${suffix}`;
}

export function buildShopSearchParams(opts: ShopQueryParams): URLSearchParams {
  const params = new URLSearchParams();
  if (opts.collection) {
    params.set("collection", opts.collection);
  }
  if (opts.q.trim()) {
    params.set("q", opts.q.trim());
  }
  if (opts.sort !== "featured") {
    params.set("sort", opts.sort);
  }
  if (opts.embed) {
    params.set("embed", "1");
  }
  return params;
}

export function buildShopHref(routePath: string, opts: ShopQueryParams): string {
  const qs = buildShopSearchParams(opts).toString();
  return qs ? `${routePath}?${qs}` : routePath;
}

export function computeCartTotals(
  cart: readonly CartItem[],
  shippingMethodRaw: unknown
): CartTotals {
  const shippingMethod: ShippingMethod =
    shippingMethodRaw === "express" || shippingMethodRaw === "pickup"
      ? shippingMethodRaw
      : "standard";
  const itemCount = cart.reduce((sum, item) => sum + item.quantity, 0);
  const subtotal = cart.reduce((sum, item) => sum + item.priceAmount * item.quantity, 0);
  const shipping = cart.length > 0 ? SHIPPING_METHODS[shippingMethod].cost : 0;
  const tax = Math.round(subtotal * TAX_RATE * 100) / 100;
  const total = Math.round((subtotal + shipping + tax) * 100) / 100;
  const currencyCode = cart[0]?.currencyCode ?? "CAD";
  return { itemCount, subtotal, shipping, tax, total, currencyCode, shippingMethod };
}

export function addItemToCart(
  cart: readonly CartItem[],
  product: ShopProduct,
  variant: ShopVariant,
  quantity: number
): CartItem[] {
  const existingIndex = cart.findIndex((item) => item.variantId === variant.id);
  if (existingIndex >= 0) {
    return cart.map((item, idx) =>
      idx === existingIndex ? { ...item, quantity: Math.min(99, item.quantity + quantity) } : item
    );
  }
  return [
    ...cart,
    {
      variantId: variant.id,
      productId: product.id,
      productTitle: product.title,
      variantTitle: variant.title === "Default Title" ? "Standard" : variant.title,
      priceAmount: variant.priceAmount,
      currencyCode: variant.currencyCode,
      imageUrl: variant.image?.url ?? product.featuredImage?.url ?? null,
      quantity,
    },
  ];
}

export function updateCartItemQuantity(
  cart: readonly CartItem[],
  variantId: string,
  delta: number
): CartItem[] {
  return cart
    .map((item) =>
      item.variantId === variantId
        ? { ...item, quantity: Math.min(99, item.quantity + delta) }
        : item
    )
    .filter((item) => item.quantity > 0);
}

export function buildDemoOrderSummary(
  cart: readonly CartItem[],
  formData: CheckoutFormData
): DemoOrderSummary {
  const totals = computeCartTotals(cart, formData.shippingMethod);
  const shippingInfo = SHIPPING_METHODS[totals.shippingMethod];
  const orderNumber = `LV-${String(Date.now()).slice(-6)}`;
  return {
    orderNumber,
    placedAt: new Date().toLocaleTimeString("en-US", {
      hour: "numeric",
      minute: "2-digit",
    }),
    fullName: formData.fullName,
    email: formData.email,
    shippingMethod: totals.shippingMethod,
    shippingLabel: shippingInfo.label,
    shippingEta: shippingInfo.eta,
    deliveryNotes: formData.deliveryNotes.trim(),
    items: cart.map((item) => ({ ...item })),
    subtotal: totals.subtotal,
    shipping: totals.shipping,
    tax: totals.tax,
    total: totals.total,
    currencyCode: totals.currencyCode,
  };
}
