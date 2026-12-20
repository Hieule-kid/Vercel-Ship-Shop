"use client";

import { AlertCircle } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Spinner } from "@/components/ui/spinner";
import type { ToolError } from "@/lib/agent-types";

/** In-progress indicator for a tool call ("Searching the catalog…"). */
export function ToolStatus({ label }: { label: string }) {
  return (
    <div
      role="status"
      aria-live="polite"
      className="flex w-fit items-center gap-2 rounded-full border border-border bg-secondary/60 px-3 py-1.5 text-xs text-muted-foreground"
    >
      <Spinner aria-hidden="true" className="size-3.5" />
      <span>{label}</span>
    </div>
  );
}

const FRIENDLY_TITLES: Record<string, string> = {
  NOT_FOUND: "Not found",
  ORDER_NOT_FOUND: "Order not found",
  ORDER_NOT_ELIGIBLE: "Not eligible for return",
  RETURN_ALREADY_FILED: "Return already filed",
  INVALID_CATEGORY: "Unknown category",
  SERVICE_UNAVAILABLE: "Service unavailable",
};

/** Explains a failed/missing lookup without inventing a result. */
export function ToolProblem({
  error,
  fallbackTitle = "Something went wrong",
}: {
  error?: ToolError | null;
  fallbackTitle?: string;
}) {
  const title = (error && FRIENDLY_TITLES[error.code]) ?? fallbackTitle;
  return (
    <Alert variant="destructive" className="w-full">
      <AlertCircle aria-hidden="true" />
      <AlertTitle>{title}</AlertTitle>
      <AlertDescription>
        {error?.message ?? "The request didn't complete. Please try again."}
      </AlertDescription>
    </Alert>
  );
}
