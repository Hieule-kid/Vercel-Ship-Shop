/** Serializable tool-result shapes shared by the agent tools (server) and the chat UIs (client). Failures are `{ ok: false, error }`. */

export interface ToolError {
  code: string;
  message: string;
  status?: number;
}

export interface Failure {
  ok: false;
  error: ToolError;
}

// Shopping agent

export interface ProductSummary {
  id: string;
  name: string;
  slug: string;
  /** Integer cents — format with `formatPrice`. */
  price: number;
  currency: string;
  category: string;
  image: string | null;
  featured: boolean;
  tags: string[];
}

export interface ProductDetail extends ProductSummary {
  description: string;
  images: string[];
}

export type SearchProductsResult =
  | {
      ok: true;
      query: string | null;
      category: string | null;
      page: number;
      totalPages: number;
      total: number;
      hasMore: boolean;
      products: ProductSummary[];
    }
  | Failure;

export type CategoriesResult =
  | {
      ok: true;
      categories: { slug: string; name: string; productCount: number }[];
    }
  | Failure;

export interface StockSummary {
  stock: number;
  inStock: boolean;
  lowStock: boolean;
}

export type ProductDetailsResult =
  | {
      ok: true;
      product: ProductDetail;
      /** `null` when live stock could not be fetched (see `stockUnavailable`). */
      stock: StockSummary | null;
      stockUnavailable?: boolean;
    }
  | Failure;

export type ReturnOrderResult =
  | {
      ok: true;
      status: "filed";
      /** Durable workflow run handling the return in the background. */
      runId: string;
      orderId: string;
      reason: string;
      currency: string;
      items: {
        productId: string;
        name: string;
        quantity: number;
        lineTotal: number;
      }[];
      /** Order subtotal in cents (what a full refund of these items would be). */
      itemsTotal: number;
    }
  | Failure;

// Admin agent

/** Shared by the back-office tools: the model sees a preview, the sandbox the full set. */
export interface DatasetResult<Row = unknown, Meta = unknown> {
  ok: true;
  /** Total rows fetched from the store API. */
  rowCount: number;
  /** Rows returned to the model (capped); the full set lives in `file`. */
  preview: Row[];
  previewTruncated: boolean;
  /** JSON file in the admin sandbox holding ALL fetched rows, for bash analysis. */
  file: string;
  meta: Meta;
}

export type AdminDatasetResult<Row = unknown, Meta = unknown> =
  | DatasetResult<Row, Meta>
  | Failure;

export type BashResult =
  | {
      ok: true;
      command: string;
      exitCode: number;
      stdout: string;
      stderr: string;
      truncated: boolean;
      durationMs: number;
    }
  | Failure;

export type SaveMemoryResult =
  | { ok: true; file: string; savedNote: string; totalNotes: number }
  | Failure;
