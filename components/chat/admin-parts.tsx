"use client";

import type { UIMessage } from "ai";
import { getToolName, isToolUIPart } from "ai";
import type { ToolUIPart } from "ai";
import { BookmarkCheck } from "lucide-react";
import { CodeBlock } from "@/components/ai-elements/code-block";
import { MessageResponse } from "@/components/ai-elements/message";
import {
  Tool,
  ToolContent,
  ToolHeader,
  ToolInput,
  ToolOutput,
  type ToolPart,
} from "@/components/ai-elements/tool";
import { Badge } from "@/components/ui/badge";
import { Spinner } from "@/components/ui/spinner";
import type {
  BashResult,
  CategoriesResult,
  SaveMemoryResult,
  SearchProductsResult,
} from "@/lib/agent-types";
import { ToolProblem } from "./tool-feedback";

type Part = UIMessage["parts"][number];
type AnyToolPart = Extract<Part, { type: `tool-${string}` | "dynamic-tool" }>;

const TITLES: Record<string, string> = {
  getSupportTickets: "Support tickets",
  getReturnsHistory: "Returns history",
  getInventoryStock: "Inventory stock",
  getSalesAnalytics: "Sales analytics",
  searchProducts: "Product search",
  getAllCategories: "Categories",
  bash: "Sandbox · bash",
  saveMemory: "Memory",
};

interface DatasetLike {
  ok: boolean;
  rowCount?: number;
  file?: string;
  previewTruncated?: boolean;
  meta?: {
    from?: string;
    to?: string;
    count?: number;
    pagesFetched?: number;
    moreAvailable?: boolean;
    pagination?: { total?: number; page?: number; totalPages?: number };
  };
  error?: { code: string; message: string };
}

/** A "completed" tool can still be a failure (ok:false / non-zero exit); show it as an error. */
function effectiveState(part: AnyToolPart): ToolPart["state"] {
  if (part.state === "output-available") {
    const out = part.output as { ok?: boolean; exitCode?: number } | undefined;
    if (out?.ok === false) return "output-error";
    if (typeof out?.exitCode === "number" && out.exitCode !== 0) return "output-error";
  }
  return part.state;
}

function describeDataset(name: string, out: DatasetLike): string {
  const rows = out.rowCount ?? 0;
  const range =
    out.meta?.from && out.meta?.to
      ? ` for ${out.meta.from.slice(0, 10)} → ${out.meta.to.slice(0, 10)}`
      : "";
  const noun =
    {
      getSupportTickets: "support tickets",
      getReturnsHistory: "returns",
      getInventoryStock: "inventory rows",
      getSalesAnalytics: "products with sales",
    }[name] ?? "rows";
  const extra: string[] = [];
  if (out.meta?.pagesFetched && out.meta.pagesFetched > 1) {
    extra.push(`${out.meta.pagesFetched} pages`);
  }
  if (out.meta?.moreAvailable) extra.push("more pages available");
  return `${rows} ${noun}${range}${extra.length ? ` · ${extra.join(", ")}` : ""}`;
}

function BashActivity({ part }: { part: AnyToolPart }) {
  const input = (part.input ?? {}) as { command?: string };
  const out = part.state === "output-available" ? (part.output as BashResult) : null;
  const running = part.state === "input-available" || part.state === "input-streaming";
  const state = effectiveState(part);

  return (
    <Tool defaultOpen>
      <ToolHeader
        type={part.type as ToolUIPart["type"]}
        state={state}
        title={TITLES.bash}
      />
      <ToolContent>
        {input.command && (
          <div className="space-y-2">
            <h4 className="font-medium text-muted-foreground text-xs uppercase tracking-wide">
              Command
            </h4>
            <div className="rounded-md bg-muted/50">
              <CodeBlock code={input.command} language="bash" />
            </div>
          </div>
        )}

        {running && (
          <div role="status" aria-live="polite" className="flex items-center gap-2 text-sm text-muted-foreground">
            <Spinner aria-hidden="true" className="size-4" />
            Running in the sandbox…
          </div>
        )}

        {part.state === "output-error" && (
          <ToolProblem error={{ code: "TOOL_FAILED", message: part.errorText }} />
        )}

        {out && !out.ok && <ToolProblem error={out.error} fallbackTitle="The sandbox command didn’t run" />}

        {out?.ok && (
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant={out.exitCode === 0 ? "secondary" : "destructive"}>
                {out.exitCode === 0 ? "Exit 0" : `Failed · exit ${out.exitCode}`}
              </Badge>
              <span className="text-muted-foreground text-xs">
                {(out.durationMs / 1000).toFixed(1)}s
              </span>
              {out.truncated && (
                <span className="text-muted-foreground text-xs">output truncated</span>
              )}
            </div>
            {out.stdout && (
              <pre
                tabIndex={0}
                aria-label="Command output"
                className="max-h-64 overflow-auto rounded-md bg-muted/50 p-3 text-xs leading-relaxed whitespace-pre-wrap"
              >
                {out.stdout}
              </pre>
            )}
            {out.stderr && (
              <pre
                tabIndex={0}
                aria-label="Command errors"
                className="max-h-48 overflow-auto rounded-md bg-destructive/10 p-3 text-destructive text-xs leading-relaxed whitespace-pre-wrap"
              >
                {out.stderr}
              </pre>
            )}
            {!out.stdout && !out.stderr && (
              <p className="text-muted-foreground text-xs">No output.</p>
            )}
          </div>
        )}
      </ToolContent>
    </Tool>
  );
}

function GenericTool({ part, name }: { part: AnyToolPart; name: string }) {
  const state = effectiveState(part);
  const out = part.state === "output-available" ? (part.output as DatasetLike) : undefined;
  const failed = state === "output-error";
  const errorText =
    part.state === "output-error" ? part.errorText : out?.ok === false ? out.error?.message : undefined;

  let summary: string | null = null;
  if (out?.ok) {
    if (name === "searchProducts") {
      const r = part.output as Extract<SearchProductsResult, { ok: true }>;
      summary = `${r.products.length} of ${r.total} products${r.hasMore ? " (more available)" : ""}`;
    } else if (name === "getAllCategories") {
      const r = part.output as Extract<CategoriesResult, { ok: true }>;
      summary = `${r.categories.length} categories`;
    } else {
      summary = describeDataset(name, out);
      if (out.previewTruncated) summary += " · full set saved to the sandbox";
    }
  }

  return (
    <div className="w-full">
      <Tool>
        <ToolHeader
          type={part.type as ToolUIPart["type"]}
          state={state}
          title={TITLES[name] ?? name}
        />
        <ToolContent>
          <ToolInput input={part.input} />
          {(part.state === "output-available" || part.state === "output-error") && (
            <ToolOutput
              output={failed ? undefined : (part.output as ToolPart["output"])}
              errorText={errorText as ToolPart["errorText"]}
            />
          )}
        </ToolContent>
      </Tool>
      {summary && <p className="-mt-2 mb-3 px-1 text-muted-foreground text-xs">{summary}</p>}
      {failed && errorText && (
        <p role="alert" className="-mt-2 mb-3 px-1 text-destructive text-xs">
          {errorText}
        </p>
      )}
    </div>
  );
}

function MemoryNote({ part }: { part: AnyToolPart }) {
  if (part.state === "input-streaming" || part.state === "input-available") {
    return (
      <div role="status" aria-live="polite" className="flex items-center gap-2 text-sm text-muted-foreground">
        <Spinner aria-hidden="true" className="size-4" />
        Saving to memory…
      </div>
    );
  }
  if (part.state === "output-error") {
    return <ToolProblem error={{ code: "TOOL_FAILED", message: part.errorText }} fallbackTitle="Couldn’t save to memory" />;
  }
  if (part.state !== "output-available") return null;
  const out = part.output as SaveMemoryResult;
  if (!out.ok) return <ToolProblem error={out.error} fallbackTitle="Couldn’t save to memory" />;
  return (
    <div className="flex w-full items-start gap-2 rounded-md border border-border bg-secondary/50 px-3 py-2 text-sm">
      <BookmarkCheck aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
      <p className="min-w-0">
        <span className="font-medium">Saved to memory</span>
        <span className="text-muted-foreground"> · {out.savedNote}</span>
      </p>
    </div>
  );
}

/** One part of an admin message: markdown text, or a tool call's live activity. */
export function AdminPart({ part }: { part: Part }) {
  if (part.type === "text") {
    if (!part.text) return null;
    return <MessageResponse>{part.text}</MessageResponse>;
  }
  if (!isToolUIPart(part)) return null;
  const name = getToolName(part);
  const toolPart = part as AnyToolPart;

  if (name === "bash") return <BashActivity part={toolPart} />;
  if (name === "saveMemory") return <MemoryNote part={toolPart} />;
  return <GenericTool part={toolPart} name={name} />;
}
