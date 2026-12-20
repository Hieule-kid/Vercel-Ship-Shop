/** Shopping chat: starts a workflow run; its id is returned in `x-workflow-run-id` for reconnects. */
import { createModelCallToUIChunkTransform } from "@ai-sdk/workflow";
import { createUIMessageStreamResponse } from "ai";
import { start } from "workflow/api";
import { UI_CHUNK_OPTIONS, parseChatMessages } from "@/lib/chat-request";
import { shopChatFlow } from "@/lib/workflows/chat-flow";

export const maxDuration = 300;

export async function POST(req: Request) {
  const parsed = await parseChatMessages(req);
  if (!parsed.ok) return parsed.response;

  try {
    const run = await start(shopChatFlow, [parsed.messages]);
    return createUIMessageStreamResponse({
      stream: run.readable.pipeThrough(createModelCallToUIChunkTransform(UI_CHUNK_OPTIONS)),
      headers: { "x-workflow-run-id": run.runId },
    });
  } catch (err) {
    console.error("[chat] failed to start run:", err);
    return Response.json(
      { error: "The shopping assistant is unavailable right now. Please try again." },
      { status: 503 },
    );
  }
}
