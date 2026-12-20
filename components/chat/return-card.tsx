"use client";

import { PackageCheck } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import type { ReturnOrderResult } from "@/lib/agent-types";
import { formatPrice } from "@/lib/format";

type Ok = Extract<ReturnOrderResult, { ok: true }>;

/** returnOrder → "filed / processing" (the store's decision comes later, so never "approved"). */
export function ReturnCard({ result }: { result: Ok }) {
  return (
    <section
      aria-label={`Return filed for order ${result.orderId}`}
      className="w-full space-y-3 rounded-lg border border-border bg-card p-4"
    >
      <div className="flex items-start gap-3">
        <PackageCheck aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-foreground" />
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-sm font-semibold text-foreground">Return filed</h3>
            <Badge variant="secondary">Processing</Badge>
          </div>
          <p className="text-xs text-muted-foreground">
            Order #{result.orderId}. We’re notifying you and lining up the refund in the
            background — a decision usually arrives within about a minute.
          </p>
        </div>
      </div>

      <ul className="divide-y divide-border rounded-md border border-border text-sm">
        {result.items.map((item) => (
          <li key={item.productId} className="flex items-center justify-between gap-3 px-3 py-2">
            <span className="min-w-0 truncate text-foreground">
              {item.name}
              {item.quantity > 1 && (
                <span className="text-muted-foreground"> × {item.quantity}</span>
              )}
            </span>
            <span className="shrink-0 text-muted-foreground">
              {formatPrice(item.lineTotal, result.currency)}
            </span>
          </li>
        ))}
      </ul>

      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-xs">
        <dt className="text-muted-foreground">Items value</dt>
        <dd className="text-foreground">{formatPrice(result.itemsTotal, result.currency)}</dd>
        <dt className="text-muted-foreground">Reason</dt>
        <dd className="text-foreground">{result.reason}</dd>
      </dl>
    </section>
  );
}
