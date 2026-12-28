import {
  AsyncResult,
  Checkbox,
  createFormFactory,
  createLiveView,
  Form,
  Input,
  JS,
  Link,
  LiveForm,
  Select,
  Textarea,
} from "liveviewjs";
import { z } from "zod";
import { normalizeBasePath, withBasePath } from "../../galleryBasePath";

export const MOCK_SHOP_API_URL = "https://mock.shop/api";
export const SHOP_ROUTE_PATH = "/showcase/shop";

const TAX_RATE = 0.0825;

export type SortKey = "featured" | "price-asc" | "price-desc" | "title-asc";

const SORT_OPTIONS: readonly { key: SortKey; label: string }[] = [
  { key: "featured", label: "Featured" },
  { key: "price-asc", label: "Price: Low \u2192 High" },
  { key: "price-desc", label: "Price: High \u2192 Low" },
  { key: "title-asc", label: "Title A\u2013Z" },
];

export type ShippingMethod = "standard" | "express" | "pickup";

const SHIPPING_METHODS: Record<ShippingMethod, { label: string; cost: number; eta: string }> = {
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

export interface ShopImage {
  url: string;
  altText: string;
}

export interface ShopCollection {
  id: string;
  handle: string;
  title: string;
  description: string;
}

export interface ShopProductOption {
  name: string;
  values: string[];
}

export interface ShopVariant {
  id: string;
  title: string;
  availableForSale: boolean;
  priceAmount: number;
  compareAtPriceAmount: number | null;
  currencyCode: string;
  image: ShopImage | null;
  selectedOptions: Record<string, string>;
}

export interface ShopProduct {
  id: string;
  handle: string;
  title: string;
  description: string;
  productType: string;
  vendor: string;
  tags: string[];
  availableForSale: boolean;
  minPrice: number;
  maxPrice: number;
  currencyCode: string;
  featuredImage: ShopImage | null;
  options: ShopProductOption[];
  variants: ShopVariant[];
}

export interface ShopCatalogData {
  collections: ShopCollection[];
  products: ShopProduct[];
  activeCollectionTitle: string | null;
  fetchedAt: string;
}

export interface CartItem {
  variantId: string;
  productId: string;
  productTitle: string;
  variantTitle: string;
  priceAmount: number;
  currencyCode: string;
  imageUrl: string | null;
  quantity: number;
}

export interface DemoOrderSummary {
  orderNumber: string;
  placedAt: string;
  fullName: string;
  email: string;
  shippingMethod: ShippingMethod;
  shippingLabel: string;
  shippingEta: string;
  deliveryNotes: string;
  items: CartItem[];
  subtotal: number;
  shipping: number;
  tax: number;
  total: number;
  currencyCode: string;
}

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

export type CheckoutFormData = z.infer<typeof checkoutSchema>;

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

export type ShopContext = {
  catalog: AsyncResult<ShopCatalogData>;
  collection: string;
  q: string;
  sort: SortKey;
  loadedFetchKey: string | null;
  selectedProductId: string | null;
  selectedOptions: Record<string, string>;
  quickViewQuantity: number;
  cart: CartItem[];
  cartOpen: boolean;
  checkoutForm: LiveForm<CheckoutFormData>;
  lastOrder: DemoOrderSummary | null;
  embedParam: boolean;
};

export type ShopEvents =
  | { type: "search"; q?: string }
  | { type: "clear-filters" }
  | { type: "retry-catalog" }
  | { type: "open-product"; product_id?: string }
  | { type: "close-product" }
  | { type: "select-option"; option?: string; value?: string }
  | { type: "quick-qty"; delta?: string }
  | { type: "add-to-cart"; product_id?: string; variant_id?: string; quantity?: string }
  | { type: "cart-qty"; variant_id?: string; delta?: string }
  | { type: "cart-remove"; variant_id?: string }
  | { type: "cart-clear" }
  | { type: "set-cart-open"; open?: string }
  | { type: "validate-checkout"; checkout?: Record<string, unknown> }
  | { type: "submit-checkout"; checkout?: Record<string, unknown> }
  | { type: "dismiss-order" };

const PRODUCT_FIELDS = `
  id
  handle
  title
  description
  productType
  vendor
  tags
  availableForSale
  featuredImage {
    url
    altText
  }
  priceRange {
    minVariantPrice {
      amount
      currencyCode
    }
    maxVariantPrice {
      amount
      currencyCode
    }
  }
  options {
    name
    values
  }
  variants(first: 25) {
    edges {
      node {
        id
        title
        availableForSale
        price {
          amount
          currencyCode
        }
        compareAtPrice {
          amount
          currencyCode
        }
        image {
          url
          altText
        }
        selectedOptions {
          name
          value
        }
      }
    }
  }
`;

const ALL_PRODUCTS_QUERY = `
  query ShopAllProducts($query: String) {
    collections(first: 8) {
      edges {
        node {
          id
          handle
          title
          description
        }
      }
    }
    products(first: 24, query: $query) {
      edges {
        node {
          ${PRODUCT_FIELDS}
        }
      }
    }
  }
`;

const COLLECTION_PRODUCTS_QUERY = `
  query ShopCollectionProducts($handle: String!) {
    collections(first: 8) {
      edges {
        node {
          id
          handle
          title
          description
        }
      }
    }
    collection(handle: $handle) {
      id
      handle
      title
      description
      products(first: 24) {
        edges {
          node {
            ${PRODUCT_FIELDS}
          }
        }
      }
    }
  }
`;

interface RawImageNode {
  url?: string;
  altText?: string | null;
}

interface RawMoneyNode {
  amount?: string;
  currencyCode?: string;
}

interface RawVariantNode {
  id: string;
  title: string;
  availableForSale?: boolean;
  price?: RawMoneyNode;
  compareAtPrice?: RawMoneyNode | null;
  image?: RawImageNode | null;
  selectedOptions?: Array<{ name: string; value: string }>;
}

interface RawProductNode {
  id: string;
  handle: string;
  title: string;
  description?: string;
  productType?: string;
  vendor?: string;
  tags?: string[];
  availableForSale?: boolean;
  featuredImage?: RawImageNode | null;
  priceRange?: {
    minVariantPrice?: RawMoneyNode;
    maxVariantPrice?: RawMoneyNode;
  };
  options?: Array<{ name: string; values: string[] }>;
  variants?: { edges: Array<{ node: RawVariantNode }> };
}

interface RawCollectionNode {
  id: string;
  handle: string;
  title: string;
  description?: string;
  products?: { edges: Array<{ node: RawProductNode }> };
}

interface RawGraphQlResponse {
  data?: {
    collections?: { edges: Array<{ node: RawCollectionNode }> };
    products?: { edges: Array<{ node: RawProductNode }> };
    collection?: RawCollectionNode | null;
  };
  errors?: Array<{ message?: string }>;
}

function parseAmount(raw?: string): number {
  const parsed = Number.parseFloat(raw ?? "0");
  return Number.isFinite(parsed) ? parsed : 0;
}

function normalizeImage(
  raw: RawImageNode | null | undefined,
  fallbackAlt: string
): ShopImage | null {
  if (!raw?.url) {
    return null;
  }
  return {
    url: raw.url,
    altText: raw.altText && raw.altText.trim().length > 0 ? raw.altText : fallbackAlt,
  };
}

function normalizeProduct(raw: RawProductNode): ShopProduct {
  const fallbackCurrency = raw.priceRange?.minVariantPrice?.currencyCode ?? "USD";
  const variants: ShopVariant[] = (raw.variants?.edges ?? []).map(({ node }) => {
    const selectedOptions: Record<string, string> = {};
    for (const opt of node.selectedOptions ?? []) {
      selectedOptions[opt.name] = opt.value;
    }
    return {
      id: node.id,
      title: node.title,
      availableForSale: Boolean(node.availableForSale),
      priceAmount: parseAmount(node.price?.amount),
      compareAtPriceAmount: node.compareAtPrice?.amount
        ? parseAmount(node.compareAtPrice.amount)
        : null,
      currencyCode: node.price?.currencyCode ?? fallbackCurrency,
      image: normalizeImage(node.image, `${raw.title} - ${node.title}`),
      selectedOptions,
    };
  });

  const prices = variants.map((v) => v.priceAmount).filter((n) => n >= 0);
  const minPrice =
    raw.priceRange?.minVariantPrice?.amount !== undefined
      ? parseAmount(raw.priceRange.minVariantPrice.amount)
      : prices.length > 0
      ? Math.min(...prices)
      : 0;
  const maxPrice =
    raw.priceRange?.maxVariantPrice?.amount !== undefined
      ? parseAmount(raw.priceRange.maxVariantPrice.amount)
      : prices.length > 0
      ? Math.max(...prices)
      : minPrice;

  return {
    id: raw.id,
    handle: raw.handle,
    title: raw.title,
    description: raw.description ?? "",
    productType: raw.productType ?? "",
    vendor: raw.vendor ?? "",
    tags: raw.tags ?? [],
    availableForSale: raw.availableForSale ?? variants.some((v) => v.availableForSale),
    minPrice,
    maxPrice,
    currencyCode: fallbackCurrency,
    featuredImage: normalizeImage(raw.featuredImage, raw.title) ?? variants[0]?.image ?? null,
    options: (raw.options ?? []).filter(
      (opt) => opt.values.length > 0 && !(opt.name === "Title" && opt.values[0] === "Default Title")
    ),
    variants,
  };
}

function matchesSearchQuery(product: ShopProduct, rawQuery: string): boolean {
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

async function fetchCatalogFromMockShop(
  collection: string,
  q: string,
  signal: AbortSignal
): Promise<ShopCatalogData> {
  const useCollection = collection.trim().length > 0;
  const query = useCollection ? COLLECTION_PRODUCTS_QUERY : ALL_PRODUCTS_QUERY;
  const variables = useCollection
    ? { handle: collection.trim() }
    : q.trim().length > 0
    ? { query: q.trim() }
    : { query: null };

  const response = await fetch(MOCK_SHOP_API_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: JSON.stringify({ query, variables }),
    signal,
  });

  if (!response.ok) {
    throw new Error(`mock.shop returned HTTP ${response.status} ${response.statusText}`.trim());
  }

  const payload = (await response.json()) as RawGraphQlResponse;
  if (payload.errors && payload.errors.length > 0) {
    throw new Error(payload.errors[0]?.message ?? "GraphQL error from mock.shop");
  }

  const collections: ShopCollection[] = (payload.data?.collections?.edges ?? []).map(
    ({ node }) => ({
      id: node.id,
      handle: node.handle,
      title: node.title,
      description: node.description ?? "",
    })
  );

  const rawProducts = useCollection
    ? payload.data?.collection?.products?.edges ?? []
    : payload.data?.products?.edges ?? [];

  const products = rawProducts
    .map(({ node }) => normalizeProduct(node))
    .filter((product) => matchesSearchQuery(product, q));

  return {
    collections,
    products,
    activeCollectionTitle: useCollection ? payload.data?.collection?.title ?? collection : null,
    fetchedAt: new Date().toISOString(),
  };
}

function parseSortKey(raw: string | null): SortKey {
  if (raw === "price-asc" || raw === "price-desc" || raw === "title-asc" || raw === "featured") {
    return raw;
  }
  return "featured";
}

function sortProducts(products: readonly ShopProduct[], sort: SortKey): ShopProduct[] {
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

function formatMoney(amount: number, currencyCode: string = "CAD"): string {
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

function formatProductPrice(product: ShopProduct): string {
  if (product.maxPrice > product.minPrice) {
    return `${formatMoney(product.minPrice, product.currencyCode)} \u2013 ${formatMoney(
      product.maxPrice,
      product.currencyCode
    )}`;
  }
  return formatMoney(product.minPrice, product.currencyCode);
}

function getDefaultVariant(product: ShopProduct): ShopVariant | undefined {
  return product.variants.find((v) => v.availableForSale) ?? product.variants[0];
}

function findMatchingVariant(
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

function getSwatchColor(value: string): string | null {
  return COLOR_SWATCH_MAP[value.trim().toLowerCase()] ?? null;
}

function toDomId(prefix: string, rawId: string): string {
  const suffix = rawId.replace(/[^a-zA-Z0-9_-]/g, "-").slice(-28);
  return `${prefix}-${suffix}`;
}

function buildShopSearchParams(opts: {
  collection: string;
  q: string;
  sort: SortKey;
  embed: boolean;
}): URLSearchParams {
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

function buildShopHref(
  routePath: string,
  opts: { collection: string; q: string; sort: SortKey; embed: boolean }
): string {
  const qs = buildShopSearchParams(opts).toString();
  return qs ? `${routePath}?${qs}` : routePath;
}

function computeCartTotals(cart: readonly CartItem[], shippingMethodRaw: unknown) {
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

const openCartDrawerCmd = JS.pushFocus()
  .show({
    to: "#shop-cart-backdrop",
    transition: ["transition-opacity duration-200 ease-out", "opacity-0", "opacity-100"],
  })
  .show({
    to: "#shop-cart-drawer",
    display: "flex",
    transition: ["transition-transform duration-200 ease-out", "translate-x-full", "translate-x-0"],
  })
  .setAttribute(["aria-hidden", "false"], { to: "#shop-cart-drawer" })
  .focusFirst({ to: "#shop-cart-drawer" })
  .push("set-cart-open", { value: { open: "true" } });

const closeCartDrawerCmd = JS.hide({
  to: "#shop-cart-drawer",
  transition: ["transition-transform duration-150 ease-in", "translate-x-0", "translate-x-full"],
})
  .hide({
    to: "#shop-cart-backdrop",
    transition: ["transition-opacity duration-150 ease-in", "opacity-100", "opacity-0"],
  })
  .setAttribute(["aria-hidden", "true"], { to: "#shop-cart-drawer" })
  .popFocus()
  .push("set-cart-open", { value: { open: "false" } });

function buildAddToCartCmd(productId: string, variantId: string, quantity: number = 1) {
  return JS.pushFocus()
    .show({
      to: "#shop-cart-backdrop",
      transition: ["transition-opacity duration-200 ease-out", "opacity-0", "opacity-100"],
    })
    .show({
      to: "#shop-cart-drawer",
      display: "flex",
      transition: [
        "transition-transform duration-200 ease-out",
        "translate-x-full",
        "translate-x-0",
      ],
    })
    .setAttribute(["aria-hidden", "false"], { to: "#shop-cart-drawer" })
    .push("add-to-cart", {
      value: {
        product_id: productId,
        variant_id: variantId,
        quantity: String(quantity),
      },
    });
}

export function createShopLiveView(basePath: string = "") {
  const normalizedBase = normalizeBasePath(basePath);
  const routePath = withBasePath(normalizedBase, SHOP_ROUTE_PATH);

  return createLiveView<ShopContext, ShopEvents>({
    mount(socket) {
      socket.pageTitle("Shopify Storefront");
      socket.assign({
        catalog: AsyncResult.loading<ShopCatalogData>(),
        collection: "",
        q: "",
        sort: "featured",
        loadedFetchKey: null,
        selectedProductId: null,
        selectedOptions: {},
        quickViewQuantity: 1,
        cart: [],
        cartOpen: false,
        checkoutForm: shopCheckoutForm.empty(),
        lastOrder: null,
        embedParam: socket.url.searchParams.get("embed") === "1",
      });
    },

    handleParams(url, socket) {
      const collection = (url.searchParams.get("collection") ?? "").trim();
      const q = (url.searchParams.get("q") ?? "").trim();
      const sort = parseSortKey(url.searchParams.get("sort"));
      const embedParam = url.searchParams.get("embed") === "1";
      const fetchKey = `${collection}|${q}`;

      const shouldFetch =
        socket.context.loadedFetchKey !== fetchKey || socket.context.catalog.status === "idle";

      socket.assign({
        collection,
        q,
        sort,
        embedParam,
        ...(shouldFetch ? { loadedFetchKey: fetchKey } : {}),
      });

      const titleParts = ["Shopify Storefront"];
      if (collection) {
        titleParts.push(collection.charAt(0).toUpperCase() + collection.slice(1));
      }
      if (q) {
        titleParts.push(`"${q}"`);
      }
      socket.pageTitle(titleParts.join(" \u00b7 "));

      if (shouldFetch) {
        socket.assignAsync("catalog", (signal) => fetchCatalogFromMockShop(collection, q, signal));
      }
    },

    async handleEvent(event, socket) {
      const ctx = socket.context;

      if (event.type === "search") {
        const nextQ = typeof event.q === "string" ? event.q : "";
        await socket.pushPatch(
          routePath,
          buildShopSearchParams({
            collection: ctx.collection,
            q: nextQ,
            sort: ctx.sort,
            embed: ctx.embedParam,
          }),
          true
        );
        return;
      }

      if (event.type === "clear-filters") {
        await socket.pushPatch(
          routePath,
          buildShopSearchParams({
            collection: "",
            q: "",
            sort: "featured",
            embed: ctx.embedParam,
          })
        );
        return;
      }

      if (event.type === "retry-catalog") {
        const { collection, q } = ctx;
        socket.assignAsync("catalog", (signal) => fetchCatalogFromMockShop(collection, q, signal));
        return;
      }

      if (event.type === "open-product") {
        const productId = event.product_id ?? "";
        const products = ctx.catalog.result?.products ?? [];
        const product = products.find((p) => p.id === productId);
        if (!product) {
          return;
        }
        const defaultVariant = getDefaultVariant(product);
        socket.assign({
          selectedProductId: product.id,
          selectedOptions: { ...(defaultVariant?.selectedOptions ?? {}) },
          quickViewQuantity: 1,
          cartOpen: false,
        });
        return;
      }

      if (event.type === "close-product") {
        socket.assign({ selectedProductId: null });
        return;
      }

      if (event.type === "select-option") {
        if (!event.option || !event.value) {
          return;
        }
        socket.assign({
          selectedOptions: {
            ...ctx.selectedOptions,
            [event.option]: event.value,
          },
        });
        return;
      }

      if (event.type === "quick-qty") {
        const delta = Number.parseInt(event.delta ?? "0", 10);
        if (!Number.isFinite(delta)) {
          return;
        }
        const nextQty = Math.max(1, Math.min(20, ctx.quickViewQuantity + delta));
        socket.assign({ quickViewQuantity: nextQty });
        return;
      }

      if (event.type === "add-to-cart") {
        const products = ctx.catalog.result?.products ?? [];
        const product = products.find((p) => p.id === event.product_id);
        if (!product) {
          return;
        }
        const variant =
          product.variants.find((v) => v.id === event.variant_id) ?? getDefaultVariant(product);
        if (!variant || !variant.availableForSale) {
          return;
        }
        const parsedQty = Number.parseInt(event.quantity ?? "1", 10);
        const addQty = Number.isFinite(parsedQty) && parsedQty > 0 ? Math.min(20, parsedQty) : 1;

        const existingIndex = ctx.cart.findIndex((item) => item.variantId === variant.id);
        const nextCart =
          existingIndex >= 0
            ? ctx.cart.map((item, idx) =>
                idx === existingIndex
                  ? { ...item, quantity: Math.min(99, item.quantity + addQty) }
                  : item
              )
            : [
                ...ctx.cart,
                {
                  variantId: variant.id,
                  productId: product.id,
                  productTitle: product.title,
                  variantTitle: variant.title === "Default Title" ? "Standard" : variant.title,
                  priceAmount: variant.priceAmount,
                  currencyCode: variant.currencyCode,
                  imageUrl: variant.image?.url ?? product.featuredImage?.url ?? null,
                  quantity: addQty,
                },
              ];

        socket.assign({
          cart: nextCart,
          cartOpen: true,
          selectedProductId: null,
          lastOrder: null,
        });
        return;
      }

      if (event.type === "cart-qty") {
        const variantId = event.variant_id;
        const delta = Number.parseInt(event.delta ?? "0", 10);
        if (!variantId || !Number.isFinite(delta)) {
          return;
        }
        const nextCart = ctx.cart
          .map((item) =>
            item.variantId === variantId
              ? { ...item, quantity: Math.min(99, item.quantity + delta) }
              : item
          )
          .filter((item) => item.quantity > 0);
        socket.assign({ cart: nextCart });
        return;
      }

      if (event.type === "cart-remove") {
        const variantId = event.variant_id;
        if (!variantId) {
          return;
        }
        socket.assign({
          cart: ctx.cart.filter((item) => item.variantId !== variantId),
        });
        return;
      }

      if (event.type === "cart-clear") {
        socket.assign({ cart: [], lastOrder: null });
        return;
      }

      if (event.type === "set-cart-open") {
        const open = event.open === "true";
        socket.assign({
          cartOpen: open,
          ...(open ? { selectedProductId: null } : {}),
        });
        return;
      }

      if (event.type === "validate-checkout") {
        socket.assign({
          checkoutForm: shopCheckoutForm.validate(event, ctx.checkoutForm.data),
        });
        return;
      }

      if (event.type === "submit-checkout") {
        if (ctx.cart.length === 0) {
          return;
        }
        const validated = shopCheckoutForm.submit(event, ctx.checkoutForm.data);
        if (!validated.result) {
          socket.assign({ checkoutForm: validated });
          return;
        }
        const totals = computeCartTotals(ctx.cart, validated.result.shippingMethod);
        const shippingInfo = SHIPPING_METHODS[totals.shippingMethod];
        const orderNumber = `LV-${String(Date.now()).slice(-6)}`;
        const summary: DemoOrderSummary = {
          orderNumber,
          placedAt: new Date().toLocaleTimeString("en-US", {
            hour: "numeric",
            minute: "2-digit",
          }),
          fullName: validated.result.fullName,
          email: validated.result.email,
          shippingMethod: totals.shippingMethod,
          shippingLabel: shippingInfo.label,
          shippingEta: shippingInfo.eta,
          deliveryNotes: validated.result.deliveryNotes.trim(),
          items: ctx.cart.map((item) => ({ ...item })),
          subtotal: totals.subtotal,
          shipping: totals.shipping,
          tax: totals.tax,
          total: totals.total,
          currencyCode: totals.currencyCode,
        };
        socket.assign({
          cart: [],
          checkoutForm: shopCheckoutForm.empty(),
          lastOrder: summary,
          cartOpen: true,
        });
        return;
      }

      if (event.type === "dismiss-order") {
        socket.assign({ lastOrder: null, cartOpen: false });
      }
    },

    render(ctx, meta) {
      const catalogData = ctx.catalog.result;
      const collections = catalogData?.collections ?? [];
      const products = catalogData?.products ?? [];
      const sortedProducts = sortProducts(products, ctx.sort);

      const selectedProduct = ctx.selectedProductId
        ? products.find((p) => p.id === ctx.selectedProductId) ?? null
        : null;
      const activeVariant = selectedProduct
        ? findMatchingVariant(selectedProduct, ctx.selectedOptions)
        : undefined;

      const totals = computeCartTotals(ctx.cart, ctx.checkoutForm.data.shippingMethod);
      const hasActiveFilters =
        ctx.collection.length > 0 || ctx.q.trim().length > 0 || ctx.sort !== "featured";

      return (
        <main id="showcase-shop" class="space-y-6">
          {/* Storefront Hero & Cart Trigger */}
          <section class="overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-xs">
            <div class="border-b border-slate-200/80 bg-gradient-to-r from-slate-950 via-slate-900 to-slate-950 px-6 py-5 text-white">
              <div class="flex flex-wrap items-center justify-between gap-4">
                <div class="space-y-1">
                  <div class="flex flex-wrap items-center gap-2">
                    <span class="inline-flex items-center gap-1.5 rounded-full border border-brand/40 bg-brand/15 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-brand">
                      <span class="h-1.5 w-1.5 rounded-full bg-brand"></span>
                      mock.shop GraphQL
                    </span>
                    <span class="rounded-full border border-slate-700 bg-slate-800/80 px-2.5 py-0.5 font-mono text-[11px] text-slate-300">
                      Zero-Auth Storefront
                    </span>
                  </div>
                  <h1 class="m-0 font-display text-2xl font-bold tracking-tight text-white">
                    LiveViewJS <span class="text-brand">Catalog Storefront</span>
                  </h1>
                  <p class="m-0 max-w-2xl text-sm text-slate-300">
                    Real-time Shopify Storefront GraphQL catalog with debounced URL-synced search,
                    keyed-move (<code class="font-mono text-xs text-brand">km</code>) sorting,
                    variant quick-view, and instant JS-command cart drawer.
                  </p>
                </div>

                <button
                  id="shop-open-cart-btn"
                  type="button"
                  phx-click={openCartDrawerCmd}
                  class="inline-flex items-center gap-3 rounded-xl border border-brand/50 bg-brand px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:border-brand-dark hover:bg-brand-dark">
                  <span>Cart</span>
                  <span
                    id="shop-cart-badge"
                    class="inline-flex min-w-6 items-center justify-center rounded-full bg-slate-950/30 px-2 py-0.5 font-mono text-xs font-bold text-white">
                    {totals.itemCount}
                  </span>
                  {totals.itemCount > 0 ? (
                    <span class="border-l border-white/25 pl-2.5 font-mono text-xs font-medium text-white/95">
                      {formatMoney(totals.subtotal, totals.currencyCode)}
                    </span>
                  ) : null}
                </button>
              </div>
            </div>

            {/* Search, Sort & Collection Controls */}
            <div class="space-y-4 px-6 py-4">
              <div class="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
                <form
                  id="shop-search-form"
                  phx-change="search"
                  phx-submit="search"
                  class="relative flex-1 md:max-w-md">
                  <label for="shop-search-input" class="sr-only">
                    Search products
                  </label>
                  <input
                    id="shop-search-input"
                    type="search"
                    name="q"
                    value={ctx.q}
                    phx-debounce="200"
                    autocomplete="off"
                    placeholder="Search hoodies, sneakers, sunnies, cotton..."
                    class="block w-full rounded-lg border border-slate-300 bg-slate-50/70 px-3.5 py-2 text-sm text-slate-900 shadow-xs transition placeholder:text-slate-400 focus:border-brand focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand/25"
                  />
                </form>

                <div class="flex flex-wrap items-center gap-2">
                  <span class="text-xs font-semibold tracking-wide text-slate-500 uppercase">
                    Sort:
                  </span>
                  <div
                    id="shop-sort-controls"
                    role="group"
                    aria-label="Sort products"
                    class="inline-flex flex-wrap gap-1.5">
                    {SORT_OPTIONS.map((opt) => {
                      const active = ctx.sort === opt.key;
                      return (
                        <Link
                          id={`shop-sort-${opt.key}`}
                          patch={buildShopHref(routePath, {
                            collection: ctx.collection,
                            q: ctx.q,
                            sort: opt.key,
                            embed: ctx.embedParam,
                          })}
                          class={
                            active
                              ? "rounded-lg border border-brand bg-brand px-3 py-1.5 text-xs font-semibold text-white no-underline shadow-xs"
                              : "rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 no-underline transition hover:border-brand hover:text-brand-dark"
                          }>
                          {opt.label}
                        </Link>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Collection Filter Pills */}
              <nav
                id="shop-collection-pills"
                aria-label="Filter by collection"
                class="flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3">
                <Link
                  id="shop-collection-all"
                  patch={buildShopHref(routePath, {
                    collection: "",
                    q: ctx.q,
                    sort: ctx.sort,
                    embed: ctx.embedParam,
                  })}
                  class={
                    ctx.collection === ""
                      ? "rounded-full border border-brand bg-teal-50 px-3.5 py-1 text-xs font-semibold text-brand-dark no-underline ring-1 ring-brand/20"
                      : "rounded-full border border-slate-200 bg-slate-50 px-3.5 py-1 text-xs font-medium text-slate-600 no-underline transition hover:border-brand/50 hover:bg-teal-50/50 hover:text-brand-dark"
                  }>
                  All Products
                </Link>
                {collections.map((col) => {
                  const active = ctx.collection === col.handle;
                  return (
                    <Link
                      key={col.id}
                      id={`shop-collection-${col.handle}`}
                      patch={buildShopHref(routePath, {
                        collection: col.handle,
                        q: ctx.q,
                        sort: ctx.sort,
                        embed: ctx.embedParam,
                      })}
                      class={
                        active
                          ? "rounded-full border border-brand bg-teal-50 px-3.5 py-1 text-xs font-semibold text-brand-dark no-underline ring-1 ring-brand/20"
                          : "rounded-full border border-slate-200 bg-slate-50 px-3.5 py-1 text-xs font-medium text-slate-600 no-underline transition hover:border-brand/50 hover:bg-teal-50/50 hover:text-brand-dark"
                      }>
                      {col.title}
                    </Link>
                  );
                })}
                {hasActiveFilters ? (
                  <button
                    id="shop-clear-filters-btn"
                    type="button"
                    phx-click="clear-filters"
                    class="ml-auto rounded-full border-slate-200 bg-white px-3 py-1 text-xs font-medium text-slate-600 hover:border-slate-300 hover:text-slate-900">
                    Reset filters
                  </button>
                ) : null}
              </nav>
            </div>
          </section>

          {/* Catalog Results via AsyncResult */}
          <AsyncResult
            of={ctx.catalog}
            loading={
              <section
                id="shop-loading-state"
                aria-busy="true"
                class="space-y-4 rounded-2xl border border-slate-200/90 bg-white p-6 shadow-xs">
                <div class="flex items-center justify-between">
                  <p class="m-0 text-sm font-medium text-slate-600">
                    Loading live catalog from{" "}
                    <code class="font-mono text-xs text-brand-dark">mock.shop/api</code>...
                  </p>
                  <span class="h-2.5 w-2.5 animate-pulse rounded-full bg-brand"></span>
                </div>
                <div class="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
                  {[1, 2, 3, 4, 5, 6].map((n) => (
                    <div
                      key={n}
                      class="overflow-hidden rounded-xl border border-slate-200 bg-slate-50 p-4">
                      <div class="mb-3 aspect-square rounded-lg bg-slate-200/70"></div>
                      <div class="mb-2 h-4 w-2/3 rounded bg-slate-200/80"></div>
                      <div class="h-3 w-1/3 rounded bg-slate-200/60"></div>
                    </div>
                  ))}
                </div>
              </section>
            }
            failed={(error) => (
              <section
                id="shop-api-error-banner"
                role="alert"
                class="rounded-2xl border border-rose-200 bg-rose-50/90 p-6 shadow-xs">
                <div class="flex flex-wrap items-center justify-between gap-4">
                  <div class="space-y-1">
                    <h2 class="m-0 font-display text-base font-bold text-rose-950">
                      Live API unavailable &mdash; check connection
                    </h2>
                    <p class="m-0 text-sm text-rose-800">
                      Could not load products from{" "}
                      <code class="rounded bg-rose-100 px-1.5 py-0.5 font-mono text-xs">
                        {MOCK_SHOP_API_URL}
                      </code>
                      : {error}
                    </p>
                  </div>
                  <button
                    id="shop-retry-btn"
                    type="button"
                    phx-click="retry-catalog"
                    class="rounded-lg border-rose-300 bg-white px-4 py-2 text-sm font-semibold text-rose-900 shadow-xs hover:border-rose-400 hover:bg-rose-100">
                    Retry
                  </button>
                </div>
              </section>
            )}>
            {(data, { reloading }) => (
              <section class="space-y-4">
                <div class="flex flex-wrap items-center justify-between gap-2 px-1">
                  <p id="shop-results-meta" class="m-0 text-sm text-slate-600">
                    Showing{" "}
                    <strong class="font-semibold text-slate-900">{sortedProducts.length}</strong>{" "}
                    {sortedProducts.length === 1 ? "product" : "products"}
                    {data.activeCollectionTitle ? (
                      <>
                        {" "}
                        in <strong class="text-brand-dark">{data.activeCollectionTitle}</strong>
                      </>
                    ) : null}
                    {ctx.q.trim() ? (
                      <>
                        {" "}
                        matching{" "}
                        <code class="rounded bg-slate-200/70 px-1.5 py-0.5 font-mono text-xs text-slate-800">
                          {ctx.q.trim()}
                        </code>
                      </>
                    ) : null}
                  </p>
                  <div class="flex items-center gap-2 text-xs text-slate-500">
                    {reloading ? (
                      <span
                        id="shop-reloading-indicator"
                        class="inline-flex items-center gap-1.5 rounded-full bg-teal-50 px-2.5 py-0.5 font-medium text-brand-dark">
                        <span class="h-1.5 w-1.5 animate-pulse rounded-full bg-brand"></span>
                        Syncing catalog...
                      </span>
                    ) : (
                      <span class="font-mono text-[11px] text-slate-400">
                        keyed grid ({ctx.sort})
                      </span>
                    )}
                  </div>
                </div>

                {sortedProducts.length === 0 ? (
                  <div
                    id="shop-empty-results"
                    class="rounded-2xl border border-slate-200 bg-white px-6 py-12 text-center shadow-xs">
                    <h2 class="mb-1 text-base font-semibold text-slate-900">
                      No matching products found
                    </h2>
                    <p class="mx-auto mb-4 max-w-md text-sm text-slate-600">
                      Try clearing your search query or switching to another collection.
                    </p>
                    <button
                      type="button"
                      phx-click="clear-filters"
                      class="border-brand bg-brand text-white hover:border-brand-dark hover:bg-brand-dark">
                      Show All Products
                    </button>
                  </div>
                ) : (
                  <div
                    id="shop-product-grid"
                    class="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
                    {sortedProducts.map((product) => {
                      const defaultVariant = getDefaultVariant(product);
                      const colorOption = product.options.find(
                        (opt) => opt.name.toLowerCase() === "color"
                      );
                      const inStock = Boolean(defaultVariant?.availableForSale);

                      return (
                        <article
                          key={product.id}
                          id={toDomId("shop-card", product.id)}
                          data-product-id={product.id}
                          class="group flex flex-col overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-xs transition hover:-translate-y-0.5 hover:border-brand hover:shadow-md">
                          <button
                            type="button"
                            phx-click="open-product"
                            phx-value-product_id={product.id}
                            class="relative block aspect-square w-full overflow-hidden rounded-none border-0 bg-slate-100 p-0 text-left shadow-none hover:bg-slate-100">
                            {product.featuredImage ? (
                              <img
                                src={product.featuredImage.url}
                                alt={product.featuredImage.altText}
                                loading="lazy"
                                class="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                              />
                            ) : (
                              <div class="flex h-full w-full items-center justify-center text-xs text-slate-400">
                                No image
                              </div>
                            )}
                            <span
                              class={
                                inStock
                                  ? "absolute top-3 left-3 rounded-full bg-white/90 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700 shadow-xs backdrop-blur-xs"
                                  : "absolute top-3 left-3 rounded-full bg-rose-50/95 px-2.5 py-0.5 text-[11px] font-semibold text-rose-700 shadow-xs"
                              }>
                              {inStock ? "In Stock" : "Sold Out"}
                            </span>
                            {product.variants.length > 1 ? (
                              <span class="absolute right-3 bottom-3 rounded-full bg-slate-950/75 px-2.5 py-0.5 font-mono text-[11px] font-medium text-white backdrop-blur-xs">
                                {product.variants.length} variants
                              </span>
                            ) : null}
                          </button>

                          <div class="flex flex-1 flex-col gap-3 p-4">
                            <div class="flex items-start justify-between gap-2">
                              <h2 class="m-0 font-display text-base leading-snug font-semibold text-slate-900">
                                <button
                                  type="button"
                                  phx-click="open-product"
                                  phx-value-product_id={product.id}
                                  class="border-0 bg-transparent p-0 text-left font-display text-base font-semibold text-slate-900 shadow-none hover:bg-transparent hover:text-brand-dark">
                                  {product.title}
                                </button>
                              </h2>
                              <span class="shrink-0 font-mono text-sm font-bold text-brand-dark">
                                {formatProductPrice(product)}
                              </span>
                            </div>

                            {product.description ? (
                              <p class="m-0 line-clamp-2 text-xs leading-relaxed text-slate-600">
                                {product.description}
                              </p>
                            ) : null}

                            {colorOption && colorOption.values.length > 0 ? (
                              <div class="flex flex-wrap items-center gap-1.5">
                                {colorOption.values.slice(0, 6).map((colorName) => {
                                  const hex = getSwatchColor(colorName);
                                  return (
                                    <span
                                      key={colorName}
                                      title={colorName}
                                      class="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] text-slate-600">
                                      {hex ? (
                                        <span
                                          class="h-2.5 w-2.5 rounded-full border border-slate-300"
                                          style={`background-color: ${hex};`}></span>
                                      ) : null}
                                      {colorName}
                                    </span>
                                  );
                                })}
                              </div>
                            ) : null}

                            <div class="mt-auto flex items-center gap-2 pt-2">
                              <button
                                type="button"
                                phx-click="open-product"
                                phx-value-product_id={product.id}
                                class="flex-1 rounded-lg border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:border-brand hover:text-brand-dark">
                                Quick View
                              </button>
                              {defaultVariant && defaultVariant.availableForSale ? (
                                <button
                                  type="button"
                                  phx-click={buildAddToCartCmd(product.id, defaultVariant.id, 1)}
                                  class="flex-1 rounded-lg border-brand bg-brand px-3 py-1.5 text-xs font-semibold text-white hover:border-brand-dark hover:bg-brand-dark">
                                  Add to Cart
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  disabled
                                  class="flex-1 cursor-not-allowed rounded-lg border-slate-200 bg-slate-100 px-3 py-1.5 text-xs font-semibold text-slate-400">
                                  Sold Out
                                </button>
                              )}
                            </div>
                          </div>
                        </article>
                      );
                    })}
                  </div>
                )}
              </section>
            )}
          </AsyncResult>

          {/* Product Quick-View & Variant Selector Modal */}
          {selectedProduct ? (
            <div
              id="shop-quickview-modal"
              role="dialog"
              aria-modal="true"
              aria-labelledby="shop-quickview-title"
              phx-window-keydown="close-product"
              phx-key="escape"
              class="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs">
              <div
                phx-click-away="close-product"
                class="relative grid max-h-[90vh] w-full max-w-3xl grid-cols-1 overflow-y-auto rounded-2xl border border-slate-200 bg-white shadow-2xl md:grid-cols-2">
                <button
                  id="shop-quickview-close"
                  type="button"
                  aria-label="Close product quick view"
                  phx-click="close-product"
                  class="absolute top-3 right-3 z-10 h-8 w-8 rounded-full border-slate-200 bg-white/90 p-0 text-sm font-bold text-slate-600 shadow-xs hover:border-slate-300 hover:text-slate-900">
                  &times;
                </button>

                <div class="relative bg-slate-100">
                  {activeVariant?.image ?? selectedProduct.featuredImage ? (
                    <img
                      id="shop-quickview-image"
                      src={(activeVariant?.image ?? selectedProduct.featuredImage)!.url}
                      alt={(activeVariant?.image ?? selectedProduct.featuredImage)!.altText}
                      class="h-full max-h-[460px] w-full object-cover"
                    />
                  ) : (
                    <div class="flex h-64 items-center justify-center text-sm text-slate-400">
                      No image available
                    </div>
                  )}
                </div>

                <div class="flex flex-col gap-4 p-6">
                  <div>
                    {selectedProduct.productType || selectedProduct.vendor ? (
                      <p class="mb-1 font-mono text-[11px] font-semibold tracking-wider text-brand-dark uppercase">
                        {[selectedProduct.vendor, selectedProduct.productType]
                          .filter(Boolean)
                          .join(" \u00b7 ")}
                      </p>
                    ) : null}
                    <h2
                      id="shop-quickview-title"
                      class="m-0 font-display text-xl font-bold text-slate-900">
                      {selectedProduct.title}
                    </h2>
                    <div class="mt-2 flex flex-wrap items-center gap-2.5">
                      <span
                        id="shop-quickview-price"
                        class="font-mono text-lg font-bold text-slate-900">
                        {formatMoney(
                          activeVariant?.priceAmount ?? selectedProduct.minPrice,
                          activeVariant?.currencyCode ?? selectedProduct.currencyCode
                        )}
                      </span>
                      {activeVariant?.compareAtPriceAmount &&
                      activeVariant.compareAtPriceAmount > activeVariant.priceAmount ? (
                        <span class="font-mono text-sm text-slate-400 line-through">
                          {formatMoney(
                            activeVariant.compareAtPriceAmount,
                            activeVariant.currencyCode
                          )}
                        </span>
                      ) : null}
                      <span
                        id="shop-quickview-availability"
                        class={
                          activeVariant?.availableForSale
                            ? "rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700 ring-1 ring-emerald-200"
                            : "rounded-full bg-rose-50 px-2.5 py-0.5 text-xs font-semibold text-rose-700 ring-1 ring-rose-200"
                        }>
                        {activeVariant?.availableForSale ? "In Stock" : "Out of Stock"}
                      </span>
                    </div>
                  </div>

                  {selectedProduct.description ? (
                    <p class="m-0 text-sm leading-relaxed text-slate-600">
                      {selectedProduct.description}
                    </p>
                  ) : null}

                  {/* Variant Option Selectors */}
                  {selectedProduct.options.length > 0 ? (
                    <div class="space-y-3 border-t border-slate-100 pt-3">
                      {selectedProduct.options.map((opt) => {
                        const chosenValue =
                          ctx.selectedOptions[opt.name] ??
                          activeVariant?.selectedOptions[opt.name] ??
                          opt.values[0];
                        return (
                          <div key={opt.name} class="space-y-1.5">
                            <div class="flex items-center justify-between text-xs">
                              <span class="font-semibold text-slate-700">{opt.name}</span>
                              <span class="font-mono text-slate-500">{chosenValue}</span>
                            </div>
                            <div class="flex flex-wrap gap-1.5">
                              {opt.values.map((val) => {
                                const isSelected = chosenValue === val;
                                const swatch =
                                  opt.name.toLowerCase() === "color" ? getSwatchColor(val) : null;
                                return (
                                  <button
                                    key={val}
                                    type="button"
                                    phx-click="select-option"
                                    phx-value-option={opt.name}
                                    phx-value-value={val}
                                    aria-pressed={isSelected ? "true" : "false"}
                                    class={
                                      isSelected
                                        ? "inline-flex items-center gap-1.5 rounded-lg border-brand bg-teal-50 px-3 py-1.5 text-xs font-semibold text-brand-dark ring-1 ring-brand/30"
                                        : "inline-flex items-center gap-1.5 rounded-lg border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:border-slate-400"
                                    }>
                                    {swatch ? (
                                      <span
                                        class="h-3 w-3 rounded-full border border-slate-300"
                                        style={`background-color: ${swatch};`}></span>
                                    ) : null}
                                    {val}
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  ) : null}

                  {/* Quantity & Add to Cart */}
                  <div class="mt-auto space-y-3 border-t border-slate-100 pt-4">
                    <div class="flex items-center justify-between">
                      <span class="text-xs font-semibold text-slate-700">Quantity</span>
                      <div class="inline-flex items-center gap-2">
                        <button
                          id="shop-quickview-qty-dec"
                          type="button"
                          phx-click="quick-qty"
                          phx-value-delta="-1"
                          class="h-8 w-8 rounded-lg p-0 font-mono text-sm">
                          &minus;
                        </button>
                        <span
                          id="shop-quickview-qty"
                          class="w-7 text-center font-mono text-sm font-semibold text-slate-900">
                          {ctx.quickViewQuantity}
                        </span>
                        <button
                          id="shop-quickview-qty-inc"
                          type="button"
                          phx-click="quick-qty"
                          phx-value-delta="1"
                          class="h-8 w-8 rounded-lg p-0 font-mono text-sm">
                          +
                        </button>
                      </div>
                    </div>

                    {activeVariant && activeVariant.availableForSale ? (
                      <button
                        id="shop-quickview-add-btn"
                        type="button"
                        phx-click={buildAddToCartCmd(
                          selectedProduct.id,
                          activeVariant.id,
                          ctx.quickViewQuantity
                        )}
                        class="w-full rounded-xl border-brand bg-brand py-2.5 text-sm font-semibold text-white shadow-xs hover:border-brand-dark hover:bg-brand-dark">
                        Add to Cart &middot;{" "}
                        {formatMoney(
                          activeVariant.priceAmount * ctx.quickViewQuantity,
                          activeVariant.currencyCode
                        )}
                      </button>
                    ) : (
                      <button
                        id="shop-quickview-add-btn"
                        type="button"
                        disabled
                        class="w-full cursor-not-allowed rounded-xl border-slate-200 bg-slate-100 py-2.5 text-sm font-semibold text-slate-400">
                        Selected Variant Sold Out
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </div>
          ) : null}

          {/* Instant JS-Command Slide-Over Shopping Cart Drawer */}
          <div
            id="shop-cart-backdrop"
            style={ctx.cartOpen ? "display: block;" : "display: none;"}
            phx-click={closeCartDrawerCmd}
            class="fixed inset-0 z-40 bg-slate-950/50 backdrop-blur-xs"></div>

          <aside
            id="shop-cart-drawer"
            role="dialog"
            aria-label="Shopping Cart"
            aria-hidden={ctx.cartOpen ? "false" : "true"}
            style={ctx.cartOpen ? "display: flex;" : "display: none;"}
            phx-window-keydown={ctx.cartOpen ? closeCartDrawerCmd : undefined}
            phx-key="escape"
            class="fixed inset-y-0 right-0 z-50 w-full max-w-md flex-col border-l border-slate-200 bg-white shadow-2xl">
            <div class="flex items-center justify-between border-b border-slate-200 px-5 py-4">
              <div class="flex items-center gap-2.5">
                <h2 class="m-0 font-display text-lg font-bold text-slate-900">Your Cart</h2>
                <span class="rounded-full bg-teal-50 px-2.5 py-0.5 font-mono text-xs font-semibold text-brand-dark">
                  {totals.itemCount} {totals.itemCount === 1 ? "item" : "items"}
                </span>
              </div>
              <button
                id="shop-close-cart-btn"
                type="button"
                aria-label="Close shopping cart"
                phx-click={closeCartDrawerCmd}
                class="h-8 w-8 rounded-full border-slate-200 p-0 text-sm font-bold text-slate-600 hover:text-slate-900">
                &times;
              </button>
            </div>

            <div class="flex-1 space-y-5 overflow-y-auto px-5 py-4">
              {ctx.lastOrder ? (
                <section
                  id="shop-order-confirmation"
                  class="space-y-4 rounded-xl border border-emerald-200 bg-emerald-50/70 p-4">
                  <div class="flex items-start justify-between gap-2">
                    <div>
                      <span class="inline-block rounded-full bg-emerald-100 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-emerald-800">
                        Demo Order Confirmed
                      </span>
                      <h3 class="mt-1.5 mb-0.5 font-display text-base font-bold text-emerald-950">
                        Thank you, {ctx.lastOrder.fullName}!
                      </h3>
                      <p class="m-0 text-xs text-emerald-900/80">
                        Order <strong class="font-mono">{ctx.lastOrder.orderNumber}</strong> placed
                        at {ctx.lastOrder.placedAt}. No real payment was charged.
                      </p>
                    </div>
                  </div>

                  <dl class="m-0 space-y-1.5 border-t border-emerald-200/80 pt-3 text-xs text-emerald-950">
                    <div class="flex justify-between gap-2">
                      <dt class="text-emerald-800">Confirmation email</dt>
                      <dd class="m-0 font-mono font-medium">{ctx.lastOrder.email}</dd>
                    </div>
                    <div class="flex justify-between gap-2">
                      <dt class="text-emerald-800">Delivery</dt>
                      <dd class="m-0 text-right font-medium">
                        {ctx.lastOrder.shippingLabel} ({ctx.lastOrder.shippingEta})
                      </dd>
                    </div>
                    {ctx.lastOrder.deliveryNotes ? (
                      <div class="flex justify-between gap-2">
                        <dt class="text-emerald-800">Notes</dt>
                        <dd class="m-0 text-right italic">{ctx.lastOrder.deliveryNotes}</dd>
                      </div>
                    ) : null}
                  </dl>

                  <ul class="m-0 list-none space-y-1.5 border-t border-emerald-200/80 p-0 pt-3 text-xs">
                    {ctx.lastOrder.items.map((item) => (
                      <li key={item.variantId} class="flex justify-between gap-2 text-emerald-950">
                        <span>
                          {item.quantity}&times; {item.productTitle}{" "}
                          <span class="text-emerald-800/80">({item.variantTitle})</span>
                        </span>
                        <span class="font-mono font-medium">
                          {formatMoney(item.priceAmount * item.quantity, item.currencyCode)}
                        </span>
                      </li>
                    ))}
                  </ul>

                  <div class="flex items-center justify-between border-t border-emerald-200/80 pt-2.5 text-sm font-bold text-emerald-950">
                    <span>Demo Total Paid</span>
                    <span class="font-mono">
                      {formatMoney(ctx.lastOrder.total, ctx.lastOrder.currencyCode)}
                    </span>
                  </div>

                  <button
                    id="shop-continue-shopping-btn"
                    type="button"
                    phx-click={JS.push("dismiss-order").hide({ to: "#shop-cart-drawer" }).hide({
                      to: "#shop-cart-backdrop",
                    })}
                    class="w-full rounded-lg border-emerald-300 bg-white py-2 text-xs font-semibold text-emerald-900 hover:bg-emerald-100">
                    Continue Shopping
                  </button>
                </section>
              ) : null}

              {ctx.cart.length === 0 && !ctx.lastOrder ? (
                <div
                  id="shop-cart-empty"
                  class="rounded-xl border border-dashed border-slate-300 bg-slate-50 px-4 py-10 text-center">
                  <p class="mb-1 text-sm font-semibold text-slate-800">Your cart is empty</p>
                  <p class="m-0 text-xs text-slate-500">
                    Add any item from the live Shopify catalog to test server-computed totals and
                    demo checkout validation.
                  </p>
                </div>
              ) : null}

              {ctx.cart.length > 0 ? (
                <>
                  <div class="space-y-3">
                    <div class="flex items-center justify-between">
                      <span class="text-xs font-semibold tracking-wide text-slate-500 uppercase">
                        Line Items
                      </span>
                      <button
                        id="shop-cart-clear-btn"
                        type="button"
                        phx-click="cart-clear"
                        class="border-0 bg-transparent p-0 text-xs font-medium text-rose-600 shadow-none hover:bg-transparent hover:underline">
                        Clear cart
                      </button>
                    </div>
                    <ul id="shop-cart-items" class="m-0 list-none space-y-2.5 p-0">
                      {ctx.cart.map((item) => (
                        <li
                          key={item.variantId}
                          class="flex gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3">
                          {item.imageUrl ? (
                            <img
                              src={item.imageUrl}
                              alt={item.productTitle}
                              class="h-16 w-16 shrink-0 rounded-lg border border-slate-200 object-cover"
                            />
                          ) : (
                            <div class="h-16 w-16 shrink-0 rounded-lg bg-slate-200"></div>
                          )}
                          <div class="flex min-w-0 flex-1 flex-col gap-1">
                            <div class="flex items-start justify-between gap-2">
                              <div class="min-w-0">
                                <p class="m-0 truncate text-sm font-semibold text-slate-900">
                                  {item.productTitle}
                                </p>
                                <p class="m-0 text-xs text-slate-500">{item.variantTitle}</p>
                              </div>
                              <button
                                type="button"
                                aria-label={`Remove ${item.productTitle}`}
                                phx-click="cart-remove"
                                phx-value-variant_id={item.variantId}
                                class="border-0 bg-transparent px-1 py-0 text-xs text-slate-400 shadow-none hover:bg-transparent hover:text-rose-600">
                                Remove
                              </button>
                            </div>
                            <div class="mt-auto flex items-center justify-between pt-1">
                              <div class="inline-flex items-center gap-1.5">
                                <button
                                  type="button"
                                  aria-label="Decrease quantity"
                                  phx-click="cart-qty"
                                  phx-value-variant_id={item.variantId}
                                  phx-value-delta="-1"
                                  class="h-6 w-6 rounded border-slate-300 bg-white p-0 font-mono text-xs">
                                  &minus;
                                </button>
                                <span class="w-5 text-center font-mono text-xs font-semibold text-slate-800">
                                  {item.quantity}
                                </span>
                                <button
                                  type="button"
                                  aria-label="Increase quantity"
                                  phx-click="cart-qty"
                                  phx-value-variant_id={item.variantId}
                                  phx-value-delta="1"
                                  class="h-6 w-6 rounded border-slate-300 bg-white p-0 font-mono text-xs">
                                  +
                                </button>
                              </div>
                              <span class="font-mono text-xs font-bold text-slate-900">
                                {formatMoney(item.priceAmount * item.quantity, item.currencyCode)}
                              </span>
                            </div>
                          </div>
                        </li>
                      ))}
                    </ul>
                  </div>

                  {/* Server-Computed Totals */}
                  <dl
                    id="shop-cart-totals"
                    class="m-0 space-y-1.5 rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm">
                    <div class="flex justify-between text-slate-600">
                      <dt>Subtotal</dt>
                      <dd id="shop-cart-subtotal" class="m-0 font-mono font-medium text-slate-900">
                        {formatMoney(totals.subtotal, totals.currencyCode)}
                      </dd>
                    </div>
                    <div class="flex justify-between text-slate-600">
                      <dt>Shipping</dt>
                      <dd id="shop-cart-shipping" class="m-0 font-mono font-medium text-slate-900">
                        {totals.shipping === 0
                          ? "Free"
                          : formatMoney(totals.shipping, totals.currencyCode)}
                      </dd>
                    </div>
                    <div class="flex justify-between text-slate-600">
                      <dt>Estimated Tax (8.25%)</dt>
                      <dd id="shop-cart-tax" class="m-0 font-mono font-medium text-slate-900">
                        {formatMoney(totals.tax, totals.currencyCode)}
                      </dd>
                    </div>
                    <div class="flex justify-between border-t border-slate-200 pt-2 text-base font-bold text-slate-900">
                      <dt>Total</dt>
                      <dd id="shop-cart-total" class="m-0 font-mono text-brand-dark">
                        {formatMoney(totals.total, totals.currencyCode)}
                      </dd>
                    </div>
                  </dl>

                  {/* Zod-Validated Demo Checkout Form */}
                  <section class="space-y-3 border-t border-slate-200 pt-4">
                    <div class="flex items-center justify-between">
                      <h3 class="m-0 font-display text-sm font-bold text-slate-900">
                        Demo Checkout
                      </h3>
                      <span class="rounded-full bg-slate-100 px-2 py-0.5 font-mono text-[10px] font-medium text-slate-600">
                        Zod Validated &middot; No Payment
                      </span>
                    </div>

                    <Form
                      id="shop-checkout-form"
                      for={ctx.checkoutForm}
                      csrfToken={meta.csrfToken}
                      novalidate
                      phx-change="validate-checkout"
                      phx-auto-recover="validate-checkout"
                      phx-submit="submit-checkout"
                      class="flex flex-col gap-3">
                      <Input
                        for={ctx.checkoutForm}
                        name="fullName"
                        label="Full Name"
                        placeholder="Ada Lovelace"
                      />
                      <Input
                        for={ctx.checkoutForm}
                        name="email"
                        type="email"
                        label="Email"
                        placeholder="ada@example.com"
                      />
                      <Select
                        for={ctx.checkoutForm}
                        name="shippingMethod"
                        label="Shipping Method"
                        prompt="Choose delivery method..."
                        class="block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 shadow-xs focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/25"
                        options={[
                          {
                            label: "Standard Shipping (3\u20135 days) \u2014 Free",
                            value: "standard",
                          },
                          {
                            label: "Express Courier (1\u20132 days) \u2014 $15.00",
                            value: "express",
                          },
                          { label: "In-Store Pickup \u2014 Free", value: "pickup" },
                        ]}
                      />
                      <Textarea
                        for={ctx.checkoutForm}
                        name="deliveryNotes"
                        label="Delivery Notes (optional)"
                        rows={2}
                        placeholder="Gate code, gift note, or pickup timing..."
                        class="block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 shadow-xs focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/25"
                      />
                      <Checkbox
                        for={ctx.checkoutForm}
                        name="acceptDemoTerms"
                        label="I understand this is a demo checkout — no real payment is processed."
                        wrapperClass="flex flex-wrap items-start gap-2.5 pt-1"
                        labelClass="order-2 mb-0 flex-1 cursor-pointer text-xs leading-snug font-medium text-slate-700"
                        errorClass="invalid-feedback order-3 w-full"
                        class="order-1 mt-0.5 h-4 w-4 cursor-pointer rounded border-slate-300 accent-brand"
                      />
                      <button
                        id="shop-place-order-btn"
                        type="submit"
                        class="mt-1 w-full rounded-xl border-brand bg-brand py-2.5 text-sm font-semibold text-white shadow-xs hover:border-brand-dark hover:bg-brand-dark">
                        Place Demo Order &middot; {formatMoney(totals.total, totals.currencyCode)}
                      </button>
                    </Form>
                  </section>
                </>
              ) : null}
            </div>
          </aside>
        </main>
      );
    },
  });
}

export const shopLiveView = createShopLiveView();
