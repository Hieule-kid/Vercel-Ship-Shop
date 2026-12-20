/** Step functions behind the shopping tools (durable, retried, server-only). */
import {
  ApiRequestError,
  getCategories,
  getOrder,
  getProductById,
  getProductStock,
  getProductsPage,
} from "@/lib/api";
import type {
  CategoriesResult,
  ProductDetailsResult,
  ProductSummary,
  SearchProductsResult,
} from "@/lib/agent-types";
import { ToolInputError, toolStep } from "@/lib/tool-helpers";
import type { Order, OrderItem, Product } from "@/lib/types";

const DEFAULT_LIMIT = 8;

function toSummary(p: Product): ProductSummary {
  return {
    id: p.id,
    name: p.name,
    slug: p.slug,
    price: p.price,
    currency: p.currency,
    category: p.category,
    image: p.images?.[0] ?? null,
    featured: p.featured,
    tags: p.tags ?? [],
  };
}

export async function searchProductsStep(input: {
  query?: string;
  category?: string;
  page?: number;
  limit?: number;
}): Promise<SearchProductsResult> {
  "use step";
  return toolStep(async () => {
    const query = input.query?.trim() || null;
    let category: string | null = null;

    if (input.category?.trim()) {
      const wanted = input.category.trim().toLowerCase();
      const categories = await getCategories();
      const match = categories.find(
        (c) => c.slug.toLowerCase() === wanted || c.name.toLowerCase() === wanted,
      );
      if (!match) {
        throw new ToolInputError(
          "INVALID_CATEGORY",
          `Unknown category "${input.category}". Valid categories: ${categories
            .map((c) => c.slug)
            .join(", ")}.`,
          422,
        );
      }
      category = match.slug;
    }

    const { data, meta } = await getProductsPage({
      search: query ?? undefined,
      category: category ?? undefined,
      page: input.page,
      limit: input.limit ?? DEFAULT_LIMIT,
    });

    return {
      ok: true as const,
      query,
      category,
      page: meta.pagination.page,
      totalPages: meta.pagination.totalPages,
      total: meta.pagination.total,
      hasMore: meta.pagination.hasNextPage,
      products: data.map(toSummary),
    };
  });
}

export async function getAllCategoriesStep(): Promise<CategoriesResult> {
  "use step";
  return toolStep(async () => {
    const categories = await getCategories();
    return {
      ok: true as const,
      categories: categories.map((c) => ({
        slug: c.slug,
        name: c.name,
        productCount: c.productCount,
      })),
    };
  });
}

export async function getProductDetailsStep(input: {
  product: string;
}): Promise<ProductDetailsResult> {
  "use step";
  return toolStep(async () => {
    let product: Product;
    try {
      product = await getProductById(input.product.trim());
    } catch (err) {
      if (err instanceof ApiRequestError && err.status === 404) {
        throw new ToolInputError(
          "NOT_FOUND",
          `No product found for "${input.product}". Try searchProducts to find the right one.`,
          404,
        );
      }
      throw err;
    }

    // Best-effort: a stock outage must not hide the product or imply availability.
    let stock: { stock: number; inStock: boolean; lowStock: boolean } | null = null;
    let stockUnavailable = false;
    try {
      const s = await getProductStock(product.id);
      stock = { stock: s.stock, inStock: s.inStock, lowStock: s.lowStock };
    } catch {
      stockUnavailable = true;
    }

    return {
      ok: true as const,
      product: {
        ...toSummary(product),
        description: product.description,
        images: product.images ?? [],
      },
      stock,
      ...(stockUnavailable ? { stockUnavailable } : {}),
    };
  });
}

type OrderItemWithProduct = OrderItem & { product?: { name?: string } };

export interface ReturnableOrder {
  ok: true;
  orderId: string;
  email: string;
  currency: string;
  subtotal: number;
  items: { productId: string; name: string; quantity: number; lineTotal: number }[];
}

/** Pre-check before filing, so unknown or ineligible orders are rejected immediately. */
export async function lookupReturnableOrderStep(input: {
  orderId: string;
}): Promise<ReturnableOrder | { ok: false; error: { code: string; message: string; status?: number } }> {
  "use step";
  return toolStep(async () => {
    let order: Order;
    try {
      order = await getOrder(input.orderId);
    } catch (err) {
      if (err instanceof ApiRequestError && err.status === 404) {
        throw new ToolInputError(
          "ORDER_NOT_FOUND",
          `I couldn't find an order with ID ${input.orderId}. Please double-check the order number.`,
          404,
        );
      }
      throw err;
    }

    if (order.status !== "fulfilled") {
      throw new ToolInputError(
        "ORDER_NOT_ELIGIBLE",
        `Order ${order.id} is "${order.status}", and only fulfilled (delivered) orders can be returned.`,
        422,
      );
    }

    return {
      ok: true as const,
      orderId: order.id,
      email: order.email,
      currency: order.currency,
      subtotal: order.subtotal,
      items: order.items.map((i) => ({
        productId: i.productId,
        name: (i as OrderItemWithProduct).product?.name ?? i.productId,
        quantity: i.quantity,
        lineTotal: i.lineTotal,
      })),
    };
  });
}
