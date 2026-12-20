"use client";

import { Button } from "@/components/ui/button";
import type { CategoriesResult } from "@/lib/agent-types";

type Ok = Extract<CategoriesResult, { ok: true }>;

/** getAllCategories → tappable chips that ask the agent to browse a category. */
export function CategoryList({
  result,
  onPick,
}: {
  result: Ok;
  onPick?: (text: string) => void;
}) {
  if (result.categories.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">The store has no categories right now.</p>
    );
  }
  return (
    <section aria-label="Store categories" className="w-full space-y-2">
      <ul className="flex flex-wrap gap-2">
        {result.categories.map((c) => (
          <li key={c.slug}>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-8 rounded-full px-3 text-xs"
              disabled={!onPick}
              onClick={() => onPick?.(`Show me ${c.name}`)}
            >
              {c.name}
              <span className="text-muted-foreground">{c.productCount}</span>
            </Button>
          </li>
        ))}
      </ul>
    </section>
  );
}
