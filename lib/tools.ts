/** Tool factories for the two agents; the shopping and admin toolsets are disjoint. */
import { tool } from "ai";
import { z } from "zod";
import { start } from "workflow/api";
import { HookConflictError } from "workflow/errors";
import type { ReturnOrderResult } from "@/lib/agent-types";
import {
  bashStep,
  getInventoryStockStep,
  getReturnsHistoryStep,
  getSalesAnalyticsStep,
  getSupportTicketsStep,
  saveMemoryStep,
} from "@/lib/steps/admin-steps";
import {
  getAllCategoriesStep,
  getProductDetailsStep,
  lookupReturnableOrderStep,
  searchProductsStep,
} from "@/lib/steps/shop-steps";
import { returnFlow } from "@/lib/workflows/return-flow";

// Shared schemas

const dateString = z
  .string()
  .regex(
    /^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})?)?$/,
    "Use YYYY-MM-DD or an ISO 8601 datetime",
  );

const searchProductsInput = (maxLimit: number) =>
  z.object({
    query: z
      .string()
      .max(100)
      .optional()
      .describe("Text to search for in product names/descriptions/tags. Omit to browse the whole catalog."),
    category: z
      .string()
      .max(50)
      .optional()
      .describe("Category slug from getAllCategories (e.g. 'hoodies'). Omit for all categories."),
    page: z.number().int().min(1).optional().describe("1-based page number for more results."),
    limit: z
      .number()
      .int()
      .min(1)
      .max(maxLimit)
      .optional()
      .describe(`Results per page (max ${maxLimit}).`),
  });

const categoriesDescription =
  "List the store's current product categories (slug, name, product count) straight from store data. Call this to discover valid category filters instead of guessing.";

// Shopping agent

export function createShopTools() {
  return {
    searchProducts: tool({
      description:
        "Search the product catalog by text and/or category, or browse everything by omitting both. Results are shown to the customer as product cards with images, prices and links.",
      inputSchema: searchProductsInput(12),
      execute: searchProductsStep,
    }),

    getAllCategories: tool({
      description: categoriesDescription,
      inputSchema: z.object({}),
      execute: getAllCategoriesStep,
    }),

    getProductDetails: tool({
      description:
        "Get the full details of ONE product: description, price, images, category, tags and live stock. Accepts the product id or slug (from searchProducts). Shown to the customer as a detailed product card.",
      inputSchema: z.object({
        product: z
          .string()
          .min(1)
          .max(100)
          .describe("Product id (e.g. 'hoodie_001') or slug (e.g. 'black-pullover-hoodie')."),
      }),
      execute: getProductDetailsStep,
    }),

    returnOrder: tool({
      description:
        "File a return for a fulfilled order. Requires the order ID and the customer's reason. It looks up the order, then starts a background process that notifies the customer, pre-authorizes the refund and files the return — it returns immediately once the return is filed; the store's decision arrives later. Only call once you have BOTH the order ID and a reason.",
      inputSchema: z.object({
        orderId: z
          .string()
          .regex(/^[A-Za-z0-9_-]{1,64}$/, "Order IDs are letters, digits, '-' or '_'")
          .describe("The customer's order ID, e.g. '11111'."),
        reason: z
          .string()
          .trim()
          .min(3)
          .max(500)
          .describe("Why the customer is returning the order, in their own words."),
      }),
      // Workflow-level (no "use step"): `start()` is step-backed, so a retry can't launch the return twice.
      execute: async ({ orderId, reason }): Promise<ReturnOrderResult> => {
        const order = await lookupReturnableOrderStep({ orderId });
        if (!order.ok) return order;

        try {
          const run = await start(
            returnFlow,
            [{ orderId: order.orderId, reason }],
            {
              // One return per order: duplicates are refused, not doubled.
              hook: {
                token: `return:${order.orderId}`,
                minRetention: "1 day",
                metadata: { orderId: order.orderId },
              },
            },
          );
          return {
            ok: true,
            status: "filed",
            runId: run.runId,
            orderId: order.orderId,
            reason,
            currency: order.currency,
            items: order.items,
            itemsTotal: order.subtotal,
          };
        } catch (err) {
          if (HookConflictError.is(err)) {
            return {
              ok: false,
              error: {
                code: "RETURN_ALREADY_FILED",
                message: `A return for order ${order.orderId} has already been filed and is being processed, so I didn't file another.`,
              },
            };
          }
          throw err;
        }
      },
    }),
  };
}

// Store admin agent

export function createAdminTools(ctx: { today: string }) {
  return {
    getSupportTickets: tool({
      description:
        "Fetch support tickets (read-only). Filters: date range, status, priority, category, assignee, result limit. Defaults to the 30 days before `to` and 25 rows. Saves ALL rows to a JSON file in the sandbox for analysis with bash.",
      inputSchema: z.object({
        from: dateString.optional().describe("Start of range, YYYY-MM-DD or ISO datetime."),
        to: dateString.optional().describe("End of range, YYYY-MM-DD or ISO datetime. Defaults to now."),
        status: z.enum(["open", "pending", "resolved", "closed"]).optional(),
        priority: z.enum(["low", "normal", "high", "urgent"]).optional(),
        category: z
          .enum(["shipping", "returns", "product_quality", "sizing", "billing", "payment", "account", "other"])
          .optional(),
        assignee: z
          .string()
          .max(50)
          .optional()
          .describe("Staff username, e.g. 'alex'. Excludes unassigned tickets when set."),
        limit: z.number().int().min(1).max(500).optional().describe("1–500, default 25."),
      }),
      execute: getSupportTicketsStep,
    }),

    getReturnsHistory: tool({
      description:
        "Fetch historical returns (read-only) with their order summary, decision and refund amount (cents). Filters: date range, status, decision, result limit. Defaults to the 30 days before `to` and 25 rows. Saves ALL rows to a JSON file in the sandbox.",
      inputSchema: z.object({
        from: dateString.optional(),
        to: dateString.optional(),
        status: z.enum(["pending", "processing", "completed"]).optional(),
        decision: z.enum(["approved", "rejected", "needs_info"]).optional(),
        limit: z.number().int().min(1).max(500).optional().describe("1–500, default 25."),
      }),
      execute: getReturnsHistoryStep,
    }),

    getInventoryStock: tool({
      description:
        "Fetch current inventory stock levels (read-only), paginated. Filters: product ids, lowStock (1–5 units), inStock. Set fetchAllPages to pull every page (needed for catalog-wide analysis). Saves ALL rows to a JSON file in the sandbox.",
      inputSchema: z.object({
        productIds: z
          .array(z.string().min(1).max(100))
          .max(100)
          .optional()
          .describe("Restrict to these product ids (from searchProducts)."),
        lowStock: z.boolean().optional().describe("true = only low-stock (1–5 units); false = exclude them."),
        inStock: z.boolean().optional().describe("true = only products with at least one unit; false = only out-of-stock."),
        page: z.number().int().min(1).optional().describe("1-based page (ignored data-wise when fetchAllPages is true, which starts there)."),
        limit: z.number().int().min(1).max(200).optional().describe("Rows per page, 1–200, default 50."),
        fetchAllPages: z
          .boolean()
          .optional()
          .describe("Fetch every page (up to a safety cap) instead of just one."),
      }),
      execute: getInventoryStockStep,
    }),

    getSalesAnalytics: tool({
      description:
        "Fetch per-product sales and revenue (cents) for a date range (read-only), with overall totals in meta. Optionally restrict to one product. Defaults to the 30 days before `to`. Saves ALL rows to a JSON file in the sandbox.",
      inputSchema: z.object({
        from: dateString.optional(),
        to: dateString.optional(),
        productId: z.string().min(1).max(100).optional().describe("Restrict to a single product id."),
      }),
      execute: getSalesAnalyticsStep,
    }),

    searchProducts: tool({
      description:
        "Search the product catalog by text/category to identify product ids and names before combining back-office datasets.",
      inputSchema: searchProductsInput(50),
      execute: searchProductsStep,
    }),

    getAllCategories: tool({
      description: categoriesDescription,
      inputSchema: z.object({}),
      execute: getAllCategoriesStep,
    }),

    bash: tool({
      description:
        "Run a bash command in the isolated admin sandbox (no network; python3 and jq available). Use it for ALL arithmetic, aggregation, sorting and joins over the JSON files saved by the data tools. Working directory is the sandbox root; saved datasets are under data/. Prefer small scripts that print concise results.",
      inputSchema: z.object({
        command: z
          .string()
          .min(1)
          .max(20_000)
          .describe("The bash command or script to run."),
      }),
      execute: bashStep,
    }),

    saveMemory: tool({
      description:
        "Append one durable note to the admin memory file in the sandbox so it is available in future conversations. Use only for employee preferences, corrections, or business context the employee wants remembered. One short, self-contained sentence.",
      inputSchema: z.object({
        note: z
          .string()
          .trim()
          .min(3)
          .max(500)
          .describe("The fact or preference to remember, written so it makes sense out of context."),
      }),
      execute: async ({ note }) => saveMemoryStep({ note, today: ctx.today }),
    }),
  };
}

export type ShopTools = ReturnType<typeof createShopTools>;
export type AdminTools = ReturnType<typeof createAdminTools>;
