"use client";

import Image from "next/image";
import Link from "next/link";
import { SearchX } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import type { ProductSummary, SearchProductsResult } from "@/lib/agent-types";
import { formatPrice } from "@/lib/format";

type Ok = Extract<SearchProductsResult, { ok: true }>;

function ResultCard({ product }: { product: ProductSummary }) {
  return (
    <Link
      href={`/products/${product.id}`}
      className="group block overflow-hidden rounded-lg border border-border bg-card transition-colors hover:border-foreground/20 focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none"
    >
      <div className="relative aspect-square overflow-hidden bg-secondary">
        {product.image && (
          <Image
            src={product.image}
            alt={product.name}
            fill
            sizes="160px"
            className="object-cover transition-transform duration-300 group-hover:scale-105"
          />
        )}
      </div>
      <div className="space-y-0.5 p-2.5">
        <h4 className="line-clamp-2 text-xs font-medium leading-snug text-foreground">
          {product.name}
        </h4>
        <p className="text-xs text-muted-foreground">
          {formatPrice(product.price, product.currency)}
        </p>
      </div>
    </Link>
  );
}

/** searchProducts → a browsable row of product cards linking to product pages. */
export function ProductResults({ result }: { result: Ok }) {
  const filters = [
    result.query ? `“${result.query}”` : null,
    result.category ? result.category : null,
  ].filter(Boolean);

  if (result.products.length === 0) {
    return (
      <div className="flex w-full items-start gap-3 rounded-lg border border-dashed border-border bg-card p-4 text-sm">
        <SearchX aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
        <div className="space-y-1">
          <p className="font-medium text-foreground">
            No products matched{filters.length ? ` ${filters.join(" in ")}` : ""}.
          </p>
          <p className="text-muted-foreground">
            Try a broader search or ask me what categories we have.
          </p>
        </div>
      </div>
    );
  }

  return (
    <section aria-label="Product results" className="w-full min-w-0 space-y-2">
      <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
        <span>
          Showing {result.products.length} of {result.total}{" "}
          {result.total === 1 ? "product" : "products"}
        </span>
        {filters.map((f) => (
          <Badge key={String(f)} variant="secondary" className="font-normal">
            {f}
          </Badge>
        ))}
      </div>
      <ul className="-mx-1 flex snap-x snap-mandatory gap-3 overflow-x-auto px-1 pb-2">
        {result.products.map((product) => (
          <li key={product.id} className="w-36 shrink-0 snap-start">
            <ResultCard product={product} />
          </li>
        ))}
      </ul>
      {result.hasMore && (
        <p className="text-xs text-muted-foreground">
          There’s more — ask me to show the next page or narrow it down.
        </p>
      )}
    </section>
  );
}
