/** Durable workflow behind the /admin chat; memory is read by the route and passed in as data. */
import { WorkflowAgent, type ModelCallStreamPart } from "@ai-sdk/workflow";
import { convertToModelMessages, isStepCount, type UIMessage } from "ai";
import { getWritable } from "workflow";
import {
  ADMIN_MAX_STEPS,
  ADMIN_MODEL,
  buildAdminInstructions,
} from "@/lib/agent";
import { DATA_DIR, MEMORY_FILE } from "@/lib/sandbox-paths";
import { createAdminTools } from "@/lib/tools";
import { describeError, finishStream } from "./stream-error";

export interface AdminChatInput {
  messages: UIMessage[];
  /** YYYY-MM-DD (UTC), computed by the route. */
  today: string;
  /** Memory file contents at the start of this turn; null if none saved yet. */
  memory: string | null;
  /** Why memory couldn't be loaded, if it couldn't. */
  memoryError: string | null;
}

export async function adminChatFlow(input: AdminChatInput) {
  "use workflow";

  const modelMessages = await convertToModelMessages(input.messages);

  const agent = new WorkflowAgent({
    model: ADMIN_MODEL,
    instructions: buildAdminInstructions({
      today: input.today,
      memory: input.memory,
      memoryError: input.memoryError,
      dataDir: DATA_DIR,
      memoryFile: MEMORY_FILE,
    }),
    tools: createAdminTools({ today: input.today }),
    includeMessagesInToolExecution: false,
  });

  try {
    const result = await agent.stream({
      messages: modelMessages,
      writable: getWritable<ModelCallStreamPart>(),
      stopWhen: isStepCount(ADMIN_MAX_STEPS),
      preventClose: true,
    });
    await finishStream();
    return {
      steps: result.steps.length,
      finishReason: result.finishReason,
    };
  } catch (err) {
    await finishStream({
      userMessage:
        "The admin assistant ran into a problem and couldn't finish that. Nothing was changed — please try again.",
      detail: describeError(err),
    });
    return { steps: 0, finishReason: "error" as const };
  }
}
