import type { AsyncResult, LiveForm } from "liveviewjs";

export type SortKey = "featured" | "price-asc" | "price-desc" | "title-asc";

export type ShippingMethod = "standard" | "express" | "pickup";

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

export interface CartTotals {
  itemCount: number;
  subtotal: number;
  shipping: number;
  tax: number;
  total: number;
  currencyCode: string;
  shippingMethod: ShippingMethod;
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

export type CheckoutFormData = {
  fullName: string;
  email: string;
  shippingMethod: ShippingMethod;
  deliveryNotes: string;
  acceptDemoTerms: boolean;
};

export interface ShopQueryParams {
  collection: string;
  q: string;
  sort: SortKey;
  embed: boolean;
}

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
