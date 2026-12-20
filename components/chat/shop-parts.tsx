"use client";

import type { UIMessage } from "ai";
import { getToolName, isToolUIPart } from "ai";
import { MessageResponse } from "@/components/ai-elements/message";
import type {
  CategoriesResult,
  ProductDetailsResult,
  ReturnOrderResult,
  SearchProductsResult,
} from "@/lib/agent-types";
import { CategoryList } from "./category-list";
import { ProductDetailCard } from "./product-detail-card";
import { ProductResults } from "./product-results";
import { ReturnCard } from "./return-card";
import { ToolProblem, ToolStatus } from "./tool-feedback";

type Part = UIMessage["parts"][number];

const PROGRESS_LABEL: Record<string, string> = {
  searchProducts: "Searching the catalog…",
  getAllCategories: "Checking our categories…",
  getProductDetails: "Pulling up the product…",
  returnOrder: "Filing your return…",
};

/** One shopping-chat message part: markdown text, or a tool call by name and state. */
export function ShopPart({
  part,
  role,
  onAsk,
}: {
  part: Part;
  role: UIMessage["role"];
  onAsk?: (text: string) => void;
}) {
  if (part.type === "text") {
    if (!part.text) return null;
    return role === "user" ? (
      <p className="whitespace-pre-wrap">{part.text}</p>
    ) : (
      <MessageResponse>{part.text}</MessageResponse>
    );
  }

  if (!isToolUIPart(part)) return null;
  const name = getToolName(part);

  if (part.state === "input-streaming" || part.state === "input-available") {
    return <ToolStatus label={PROGRESS_LABEL[name] ?? "Working on it…"} />;
  }

  if (part.state === "output-error") {
    return <ToolProblem error={{ code: "TOOL_FAILED", message: part.errorText }} />;
  }

  if (part.state !== "output-available") return null;

  switch (name) {
    case "searchProducts": {
      const result = part.output as SearchProductsResult;
      return result.ok ? (
        <ProductResults result={result} />
      ) : (
        <ToolProblem error={result.error} fallbackTitle="Couldn’t search the catalog" />
      );
    }
    case "getAllCategories": {
      const result = part.output as CategoriesResult;
      return result.ok ? (
        <CategoryList result={result} onPick={onAsk} />
      ) : (
        <ToolProblem error={result.error} fallbackTitle="Couldn’t load categories" />
      );
    }
    case "getProductDetails": {
      const result = part.output as ProductDetailsResult;
      return result.ok ? (
        <ProductDetailCard result={result} />
      ) : (
        <ToolProblem error={result.error} fallbackTitle="Couldn’t load that product" />
      );
    }
    case "returnOrder": {
      const result = part.output as ReturnOrderResult;
      return result.ok ? (
        <ReturnCard result={result} />
      ) : (
        <ToolProblem error={result.error} fallbackTitle="Couldn’t file the return" />
      );
    }
    default:
      return null;
  }
}
