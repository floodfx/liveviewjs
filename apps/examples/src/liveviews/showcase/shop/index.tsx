import { AsyncResult, createLiveView } from "liveviewjs";
import { normalizeBasePath, withBasePath } from "../../../galleryBasePath";
import { fetchCatalogFromMockShop } from "./api";
import {
  addItemToCart,
  buildDemoOrderSummary,
  buildShopSearchParams,
  computeCartTotals,
  findMatchingVariant,
  getDefaultVariant,
  parseSortKey,
  shopCheckoutForm,
  sortProducts,
  updateCartItemQuantity,
} from "./cart";
import {
  ShopCartDrawer,
  ShopErrorBanner,
  ShopHeader,
  ShopLoadingState,
  ShopProductGrid,
  ShopQuickViewModal,
} from "./components";
import type { ShopCatalogData, ShopContext, ShopEvents } from "./types";

export { MOCK_SHOP_API_URL } from "./api";
export { shopCheckoutForm } from "./cart";
export type {
  CartItem,
  CheckoutFormData,
  DemoOrderSummary,
  ShippingMethod,
  ShopCatalogData,
  ShopCollection,
  ShopContext,
  ShopEvents,
  ShopImage,
  ShopProduct,
  ShopProductOption,
  ShopVariant,
  SortKey,
} from "./types";

export const SHOP_ROUTE_PATH = "/showcase/shop";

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

        socket.assign({
          cart: addItemToCart(ctx.cart, product, variant, addQty),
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
        socket.assign({ cart: updateCartItemQuantity(ctx.cart, variantId, delta) });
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
        socket.assign({
          cart: [],
          checkoutForm: shopCheckoutForm.empty(),
          lastOrder: buildDemoOrderSummary(ctx.cart, validated.result),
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
          <ShopHeader
            totals={totals}
            routePath={routePath}
            collection={ctx.collection}
            q={ctx.q}
            sort={ctx.sort}
            embedParam={ctx.embedParam}
            collections={collections}
            hasActiveFilters={hasActiveFilters}
          />

          <AsyncResult
            of={ctx.catalog}
            loading={<ShopLoadingState />}
            failed={(error) => <ShopErrorBanner error={error} />}>
            {(data, { reloading }) => (
              <ShopProductGrid
                products={sortedProducts}
                activeCollectionTitle={data.activeCollectionTitle}
                q={ctx.q}
                sort={ctx.sort}
                reloading={reloading}
              />
            )}
          </AsyncResult>

          {selectedProduct ? (
            <ShopQuickViewModal
              product={selectedProduct}
              activeVariant={activeVariant}
              selectedOptions={ctx.selectedOptions}
              quantity={ctx.quickViewQuantity}
            />
          ) : null}

          <ShopCartDrawer
            cart={ctx.cart}
            cartOpen={ctx.cartOpen}
            totals={totals}
            checkoutForm={ctx.checkoutForm}
            lastOrder={ctx.lastOrder}
            csrfToken={meta.csrfToken}
          />
        </main>
      );
    },
  });
}

export const shopLiveView = createShopLiveView();
