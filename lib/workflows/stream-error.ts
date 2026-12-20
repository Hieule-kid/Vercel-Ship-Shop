/**
 * `agent.stream` runs with `preventClose`, so we can write a user-facing error part before
 * closing the stream if the run fails. Details are logged server-side only.
 */
import type { ModelCallStreamPart } from "@ai-sdk/workflow";
import { getWritable } from "workflow";
import { redact } from "@/lib/tool-helpers";

/** Optionally write a user-facing error part, then close the run's stream. */
export async function finishStream(failure?: { userMessage: string; detail: string }) {
  "use step";
  const writable = getWritable<ModelCallStreamPart>();
  if (failure) {
    console.error("[agent] run failed:", redact(failure.detail).slice(0, 500));
    const writer = writable.getWriter();
    try {
      await writer.write({ type: "error", error: failure.userMessage } as ModelCallStreamPart);
    } finally {
      writer.releaseLock();
    }
  }
  await writable.close();
}

export function describeError(err: unknown): string {
  return err instanceof Error ? `${err.name}: ${err.message}` : String(err);
}
