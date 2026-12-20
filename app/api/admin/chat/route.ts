/** Admin chat (admin cookie required): reads saved memory, then starts a workflow run. */
import { createModelCallToUIChunkTransform } from "@ai-sdk/workflow";
import { createUIMessageStreamResponse } from "ai";
import { start } from "workflow/api";
import { isAdminRequest, unauthorized } from "@/lib/admin-guard";
import { UI_CHUNK_OPTIONS, parseChatMessages } from "@/lib/chat-request";
import { readAdminMemory } from "@/lib/sandbox";
import { adminChatFlow } from "@/lib/workflows/admin-chat-flow";

export const maxDuration = 300;

export async function POST(req: Request) {
  if (!(await isAdminRequest())) return unauthorized();

  const parsed = await parseChatMessages(req);
  if (!parsed.ok) return parsed.response;

  const { memory, error: memoryError } = await readAdminMemory();
  const today = new Date().toISOString().slice(0, 10);

  try {
    const run = await start(adminChatFlow, [
      { messages: parsed.messages, today, memory, memoryError },
    ]);
    return createUIMessageStreamResponse({
      stream: run.readable.pipeThrough(createModelCallToUIChunkTransform(UI_CHUNK_OPTIONS)),
      headers: { "x-workflow-run-id": run.runId },
    });
  } catch (err) {
    console.error("[admin-chat] failed to start run:", err);
    return Response.json(
      { error: "The admin assistant is unavailable right now. Please try again." },
      { status: 503 },
    );
  }
}
