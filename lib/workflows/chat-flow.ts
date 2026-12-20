/** Durable workflow behind the storefront shopping chat. */
import { WorkflowAgent, type ModelCallStreamPart } from "@ai-sdk/workflow";
import { convertToModelMessages, isStepCount, type UIMessage } from "ai";
import { getWritable } from "workflow";
import { SHOP_INSTRUCTIONS, SHOP_MAX_STEPS, SHOP_MODEL } from "@/lib/agent";
import { createShopTools } from "@/lib/tools";
import { describeError, finishStream } from "./stream-error";

export async function shopChatFlow(messages: UIMessage[]) {
  "use workflow";

  const modelMessages = await convertToModelMessages(messages);

  const agent = new WorkflowAgent({
    model: SHOP_MODEL,
    instructions: SHOP_INSTRUCTIONS,
    tools: createShopTools(),
    includeMessagesInToolExecution: false,
  });

  try {
    const result = await agent.stream({
      messages: modelMessages,
      writable: getWritable<ModelCallStreamPart>(),
      stopWhen: isStepCount(SHOP_MAX_STEPS),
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
        "The shopping assistant ran into a problem and couldn't finish that. Please try again in a moment.",
      detail: describeError(err),
    });
    return { steps: 0, finishReason: "error" as const };
  }
}
