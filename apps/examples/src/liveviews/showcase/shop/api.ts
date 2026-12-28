import { matchesSearchQuery } from "./cart";
import type { ShopCatalogData, ShopCollection, ShopImage, ShopProduct, ShopVariant } from "./types";

export const MOCK_SHOP_API_URL = "https://mock.shop/api";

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

export async function fetchCatalogFromMockShop(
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
