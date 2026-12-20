/** Re-attach to an existing admin-chat run (admin session required). */
import { createModelCallToUIChunkTransform } from "@ai-sdk/workflow";
import { createUIMessageStreamResponse } from "ai";
import { getRun } from "workflow/api";
import { isAdminRequest, unauthorized } from "@/lib/admin-guard";
import { UI_CHUNK_OPTIONS, isValidRunId, parseStartIndex } from "@/lib/chat-request";

export const maxDuration = 300;

export async function GET(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  if (!(await isAdminRequest())) return unauthorized();

  const { id } = await params;
  if (!isValidRunId(id)) {
    return Response.json({ error: "Invalid run id." }, { status: 400 });
  }
  const startIndex = parseStartIndex(req.url);
  if (startIndex === null) {
    return Response.json(
      { error: "startIndex must be a non-negative integer." },
      { status: 400 },
    );
  }

  try {
    const run = getRun(id);
    if (!(await run.exists)) {
      return Response.json({ error: "That conversation could not be found." }, { status: 404 });
    }
    const stream = run
      .getReadable({ startIndex: 0 })
      .pipeThrough(createModelCallToUIChunkTransform({ ...UI_CHUNK_OPTIONS, uiStartIndex: startIndex }));
    return createUIMessageStreamResponse({
      stream,
      headers: { "x-workflow-run-id": id },
    });
  } catch (err) {
    console.error("[admin-chat] failed to resume run:", err);
    return Response.json({ error: "That conversation could not be resumed." }, { status: 404 });
  }
}
