import { Checkbox, Form, Input, JS, Link, LiveForm, Select, Textarea } from "liveviewjs";
import { MOCK_SHOP_API_URL } from "./api";
import {
  buildShopHref,
  formatMoney,
  formatProductPrice,
  getDefaultVariant,
  getSwatchColor,
  SORT_OPTIONS,
  toDomId,
} from "./cart";
import type {
  CartItem,
  CartTotals,
  CheckoutFormData,
  DemoOrderSummary,
  ShopCollection,
  ShopProduct,
  ShopVariant,
  SortKey,
} from "./types";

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

export interface ShopFiltersBarProps {
  routePath: string;
  collection: string;
  q: string;
  sort: SortKey;
  embedParam: boolean;
  collections: readonly ShopCollection[];
  hasActiveFilters: boolean;
}

export function ShopFiltersBar({
  routePath,
  collection,
  q,
  sort,
  embedParam,
  collections,
  hasActiveFilters,
}: ShopFiltersBarProps) {
  return (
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
            value={q}
            phx-debounce="200"
            autocomplete="off"
            placeholder="Search hoodies, sneakers, sunnies, cotton..."
            class="block w-full rounded-lg border border-slate-300 bg-slate-50/70 px-3.5 py-2 text-sm text-slate-900 shadow-xs transition placeholder:text-slate-400 focus:border-brand focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand/25"
          />
        </form>

        <div class="flex flex-wrap items-center gap-2">
          <span class="text-xs font-semibold tracking-wide text-slate-500 uppercase">Sort:</span>
          <div
            id="shop-sort-controls"
            role="group"
            aria-label="Sort products"
            class="inline-flex flex-wrap gap-1.5">
            {SORT_OPTIONS.map((opt) => {
              const active = sort === opt.key;
              return (
                <Link
                  id={`shop-sort-${opt.key}`}
                  patch={buildShopHref(routePath, {
                    collection,
                    q,
                    sort: opt.key,
                    embed: embedParam,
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
            q,
            sort,
            embed: embedParam,
          })}
          class={
            collection === ""
              ? "rounded-full border border-brand bg-teal-50 px-3.5 py-1 text-xs font-semibold text-brand-dark no-underline ring-1 ring-brand/20"
              : "rounded-full border border-slate-200 bg-slate-50 px-3.5 py-1 text-xs font-medium text-slate-600 no-underline transition hover:border-brand/50 hover:bg-teal-50/50 hover:text-brand-dark"
          }>
          All Products
        </Link>
        {collections.map((col) => {
          const active = collection === col.handle;
          return (
            <Link
              key={col.id}
              id={`shop-collection-${col.handle}`}
              patch={buildShopHref(routePath, {
                collection: col.handle,
                q,
                sort,
                embed: embedParam,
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
  );
}

export interface ShopHeaderProps extends ShopFiltersBarProps {
  totals: CartTotals;
}

export function ShopHeader({
  totals,
  routePath,
  collection,
  q,
  sort,
  embedParam,
  collections,
  hasActiveFilters,
}: ShopHeaderProps) {
  return (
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
              keyed-move (<code class="font-mono text-xs text-brand">km</code>) sorting, variant
              quick-view, and instant JS-command cart drawer.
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

      <ShopFiltersBar
        routePath={routePath}
        collection={collection}
        q={q}
        sort={sort}
        embedParam={embedParam}
        collections={collections}
        hasActiveFilters={hasActiveFilters}
      />
    </section>
  );
}

export function ShopLoadingState() {
  return (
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
          <div key={n} class="overflow-hidden rounded-xl border border-slate-200 bg-slate-50 p-4">
            <div class="mb-3 aspect-square rounded-lg bg-slate-200/70"></div>
            <div class="mb-2 h-4 w-2/3 rounded bg-slate-200/80"></div>
            <div class="h-3 w-1/3 rounded bg-slate-200/60"></div>
          </div>
        ))}
      </div>
    </section>
  );
}

export function ShopErrorBanner({ error }: { error: string }) {
  return (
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
  );
}

export interface ShopProductGridProps {
  products: readonly ShopProduct[];
  activeCollectionTitle: string | null;
  q: string;
  sort: SortKey;
  reloading: boolean;
}

export function ShopProductGrid({
  products,
  activeCollectionTitle,
  q,
  sort,
  reloading,
}: ShopProductGridProps) {
  return (
    <section class="space-y-4">
      <div class="flex flex-wrap items-center justify-between gap-2 px-1">
        <p id="shop-results-meta" class="m-0 text-sm text-slate-600">
          Showing <strong class="font-semibold text-slate-900">{products.length}</strong>{" "}
          {products.length === 1 ? "product" : "products"}
          {activeCollectionTitle ? (
            <>
              {" "}
              in <strong class="text-brand-dark">{activeCollectionTitle}</strong>
            </>
          ) : null}
          {q.trim() ? (
            <>
              {" "}
              matching{" "}
              <code class="rounded bg-slate-200/70 px-1.5 py-0.5 font-mono text-xs text-slate-800">
                {q.trim()}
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
            <span class="font-mono text-[11px] text-slate-400">keyed grid ({sort})</span>
          )}
        </div>
      </div>

      {products.length === 0 ? (
        <div
          id="shop-empty-results"
          class="rounded-2xl border border-slate-200 bg-white px-6 py-12 text-center shadow-xs">
          <h2 class="mb-1 text-base font-semibold text-slate-900">No matching products found</h2>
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
        <div id="shop-product-grid" class="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {products.map((product) => {
            const defaultVariant = getDefaultVariant(product);
            const colorOption = product.options.find((opt) => opt.name.toLowerCase() === "color");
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
  );
}

export interface ShopQuickViewModalProps {
  product: ShopProduct;
  activeVariant: ShopVariant | undefined;
  selectedOptions: Record<string, string>;
  quantity: number;
}

export function ShopQuickViewModal({
  product,
  activeVariant,
  selectedOptions,
  quantity,
}: ShopQuickViewModalProps) {
  return (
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
          {activeVariant?.image ?? product.featuredImage ? (
            <img
              id="shop-quickview-image"
              src={(activeVariant?.image ?? product.featuredImage)!.url}
              alt={(activeVariant?.image ?? product.featuredImage)!.altText}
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
            {product.productType || product.vendor ? (
              <p class="mb-1 font-mono text-[11px] font-semibold tracking-wider text-brand-dark uppercase">
                {[product.vendor, product.productType].filter(Boolean).join(" \u00b7 ")}
              </p>
            ) : null}
            <h2 id="shop-quickview-title" class="m-0 font-display text-xl font-bold text-slate-900">
              {product.title}
            </h2>
            <div class="mt-2 flex flex-wrap items-center gap-2.5">
              <span id="shop-quickview-price" class="font-mono text-lg font-bold text-slate-900">
                {formatMoney(
                  activeVariant?.priceAmount ?? product.minPrice,
                  activeVariant?.currencyCode ?? product.currencyCode
                )}
              </span>
              {activeVariant?.compareAtPriceAmount &&
              activeVariant.compareAtPriceAmount > activeVariant.priceAmount ? (
                <span class="font-mono text-sm text-slate-400 line-through">
                  {formatMoney(activeVariant.compareAtPriceAmount, activeVariant.currencyCode)}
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

          {product.description ? (
            <p class="m-0 text-sm leading-relaxed text-slate-600">{product.description}</p>
          ) : null}

          {/* Variant Option Selectors */}
          {product.options.length > 0 ? (
            <div class="space-y-3 border-t border-slate-100 pt-3">
              {product.options.map((opt) => {
                const chosenValue =
                  selectedOptions[opt.name] ??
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
                  {quantity}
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
                phx-click={buildAddToCartCmd(product.id, activeVariant.id, quantity)}
                class="w-full rounded-xl border-brand bg-brand py-2.5 text-sm font-semibold text-white shadow-xs hover:border-brand-dark hover:bg-brand-dark">
                Add to Cart &middot;{" "}
                {formatMoney(activeVariant.priceAmount * quantity, activeVariant.currencyCode)}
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
  );
}

export function ShopOrderConfirmation({ order }: { order: DemoOrderSummary }) {
  return (
    <section
      id="shop-order-confirmation"
      class="space-y-4 rounded-xl border border-emerald-200 bg-emerald-50/70 p-4">
      <div class="flex items-start justify-between gap-2">
        <div>
          <span class="inline-block rounded-full bg-emerald-100 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-emerald-800">
            Demo Order Confirmed
          </span>
          <h3 class="mt-1.5 mb-0.5 font-display text-base font-bold text-emerald-950">
            Thank you, {order.fullName}!
          </h3>
          <p class="m-0 text-xs text-emerald-900/80">
            Order <strong class="font-mono">{order.orderNumber}</strong> placed at {order.placedAt}.
            No real payment was charged.
          </p>
        </div>
      </div>

      <dl class="m-0 space-y-1.5 border-t border-emerald-200/80 pt-3 text-xs text-emerald-950">
        <div class="flex justify-between gap-2">
          <dt class="text-emerald-800">Confirmation email</dt>
          <dd class="m-0 font-mono font-medium">{order.email}</dd>
        </div>
        <div class="flex justify-between gap-2">
          <dt class="text-emerald-800">Delivery</dt>
          <dd class="m-0 text-right font-medium">
            {order.shippingLabel} ({order.shippingEta})
          </dd>
        </div>
        {order.deliveryNotes ? (
          <div class="flex justify-between gap-2">
            <dt class="text-emerald-800">Notes</dt>
            <dd class="m-0 text-right italic">{order.deliveryNotes}</dd>
          </div>
        ) : null}
      </dl>

      <ul class="m-0 list-none space-y-1.5 border-t border-emerald-200/80 p-0 pt-3 text-xs">
        {order.items.map((item) => (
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
        <span class="font-mono">{formatMoney(order.total, order.currencyCode)}</span>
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
  );
}

export interface ShopCheckoutFormProps {
  checkoutForm: LiveForm<CheckoutFormData>;
  csrfToken: string;
  totals: CartTotals;
}

export function ShopCheckoutForm({ checkoutForm, csrfToken, totals }: ShopCheckoutFormProps) {
  return (
    <section class="space-y-3 border-t border-slate-200 pt-4">
      <div class="flex items-center justify-between">
        <h3 class="m-0 font-display text-sm font-bold text-slate-900">Demo Checkout</h3>
        <span class="rounded-full bg-slate-100 px-2 py-0.5 font-mono text-[10px] font-medium text-slate-600">
          Zod Validated &middot; No Payment
        </span>
      </div>

      <Form
        id="shop-checkout-form"
        for={checkoutForm}
        csrfToken={csrfToken}
        novalidate
        phx-change="validate-checkout"
        phx-auto-recover="validate-checkout"
        phx-submit="submit-checkout"
        class="flex flex-col gap-3">
        <Input for={checkoutForm} name="fullName" label="Full Name" placeholder="Ada Lovelace" />
        <Input
          for={checkoutForm}
          name="email"
          type="email"
          label="Email"
          placeholder="ada@example.com"
        />
        <Select
          for={checkoutForm}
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
          for={checkoutForm}
          name="deliveryNotes"
          label="Delivery Notes (optional)"
          rows={2}
          placeholder="Gate code, gift note, or pickup timing..."
          class="block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 shadow-xs focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/25"
        />
        <Checkbox
          for={checkoutForm}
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
  );
}

export interface ShopCartDrawerProps {
  cart: readonly CartItem[];
  cartOpen: boolean;
  totals: CartTotals;
  checkoutForm: LiveForm<CheckoutFormData>;
  lastOrder: DemoOrderSummary | null;
  csrfToken: string;
}

export function ShopCartDrawer({
  cart,
  cartOpen,
  totals,
  checkoutForm,
  lastOrder,
  csrfToken,
}: ShopCartDrawerProps) {
  return (
    <>
      <div
        id="shop-cart-backdrop"
        style={cartOpen ? "display: block;" : "display: none;"}
        phx-click={closeCartDrawerCmd}
        class="fixed inset-0 z-40 bg-slate-950/50 backdrop-blur-xs"></div>

      <aside
        id="shop-cart-drawer"
        role="dialog"
        aria-label="Shopping Cart"
        aria-hidden={cartOpen ? "false" : "true"}
        style={cartOpen ? "display: flex;" : "display: none;"}
        phx-window-keydown={cartOpen ? closeCartDrawerCmd : undefined}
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
          {lastOrder ? <ShopOrderConfirmation order={lastOrder} /> : null}

          {cart.length === 0 && !lastOrder ? (
            <div
              id="shop-cart-empty"
              class="rounded-xl border border-dashed border-slate-300 bg-slate-50 px-4 py-10 text-center">
              <p class="mb-1 text-sm font-semibold text-slate-800">Your cart is empty</p>
              <p class="m-0 text-xs text-slate-500">
                Add any item from the live Shopify catalog to test server-computed totals and demo
                checkout validation.
              </p>
            </div>
          ) : null}

          {cart.length > 0 ? (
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
                  {cart.map((item) => (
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

              <ShopCheckoutForm checkoutForm={checkoutForm} csrfToken={csrfToken} totals={totals} />
            </>
          ) : null}
        </div>
      </aside>
    </>
  );
}
