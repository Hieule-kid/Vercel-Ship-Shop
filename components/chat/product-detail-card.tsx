"use client";

import { useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { Check, ExternalLink, ShoppingBag } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useCart } from "@/components/cart-provider";
import type { ProductDetailsResult } from "@/lib/agent-types";
import { formatPrice } from "@/lib/format";
import { cn } from "@/lib/utils";

type Ok = Extract<ProductDetailsResult, { ok: true }>;

function StockBadge({ stock, unavailable }: Pick<Ok, "stock"> & { unavailable?: boolean }) {
  if (!stock || unavailable) {
    return <Badge variant="outline">Stock couldn’t be checked</Badge>;
  }
  if (!stock.inStock) return <Badge variant="destructive">Out of stock</Badge>;
  if (stock.lowStock) {
    return (
      <Badge variant="outline" className="border-amber-500/60 text-amber-700 dark:text-amber-400">
        Only {stock.stock} left
      </Badge>
    );
  }
  return <Badge variant="secondary">In stock · {stock.stock} available</Badge>;
}

/** getProductDetails → a richer card: gallery, price, stock, description, actions. */
export function ProductDetailCard({ result }: { result: Ok }) {
  const { product, stock } = result;
  const { addToCart, openCart } = useCart();
  const [activeImage, setActiveImage] = useState(0);
  const [added, setAdded] = useState(false);

  const image = product.images[activeImage] ?? product.images[0] ?? null;
  const canAdd = Boolean(stock?.inStock);

  const handleAdd = () => {
    addToCart(
      {
        id: product.id,
        name: product.name,
        slug: product.slug,
        description: product.description,
        price: product.price,
        currency: product.currency,
        category: product.category,
        images: product.images,
        featured: product.featured,
        tags: product.tags,
        createdAt: "",
      },
      1,
    );
    setAdded(true);
    window.setTimeout(() => setAdded(false), 2000);
  };

  return (
    <article
      aria-label={product.name}
      className="w-full overflow-hidden rounded-lg border border-border bg-card"
    >
      <div className="relative aspect-[4/3] bg-secondary">
        {image && (
          <Image
            src={image}
            alt={product.name}
            fill
            sizes="(min-width: 640px) 380px, 90vw"
            className="object-cover"
          />
        )}
      </div>

      {product.images.length > 1 && (
        <ul className="flex gap-2 overflow-x-auto border-b border-border p-2" aria-label="Product images">
          {product.images.map((src, i) => (
            <li key={src} className="shrink-0">
              <button
                type="button"
                onClick={() => setActiveImage(i)}
                aria-label={`Show image ${i + 1} of ${product.images.length}`}
                aria-pressed={i === activeImage}
                className={cn(
                  "relative size-12 overflow-hidden rounded-md border bg-secondary focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none",
                  i === activeImage ? "border-foreground" : "border-border",
                )}
              >
                <Image src={src} alt="" fill sizes="48px" className="object-cover" />
              </button>
            </li>
          ))}
        </ul>
      )}

      <div className="space-y-3 p-4">
        <div className="space-y-1">
          <div className="flex items-start justify-between gap-3">
            <h3 className="text-sm font-semibold leading-snug text-foreground">{product.name}</h3>
            <p className="shrink-0 text-sm font-medium text-foreground">
              {formatPrice(product.price, product.currency)}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <Badge variant="outline" className="font-normal capitalize">
              {product.category}
            </Badge>
            <StockBadge stock={stock} unavailable={result.stockUnavailable} />
          </div>
        </div>

        <p className="text-sm leading-relaxed text-muted-foreground">{product.description}</p>

        {product.tags.length > 0 && (
          <ul className="flex flex-wrap gap-1.5" aria-label="Tags">
            {product.tags.map((tag) => (
              <li key={tag}>
                <Badge variant="secondary" className="font-normal">
                  {tag}
                </Badge>
              </li>
            ))}
          </ul>
        )}

        <div className="flex flex-wrap gap-2 pt-1">
          <Button size="sm" onClick={handleAdd} disabled={!canAdd} aria-live="polite">
            {added ? (
              <>
                <Check aria-hidden="true" /> Added
              </>
            ) : (
              <>
                <ShoppingBag aria-hidden="true" /> Add to cart
              </>
            )}
          </Button>
          {added && (
            <Button size="sm" variant="outline" onClick={openCart}>
              View cart
            </Button>
          )}
          <Button size="sm" variant="ghost" asChild>
            <Link href={`/products/${product.id}`}>
              Product page <ExternalLink aria-hidden="true" />
            </Link>
          </Button>
        </div>
      </div>
    </article>
  );
}
