/**
 * Background return workflow: loadOrder → notifyCustomer → authorizeRefund → fileReturn → await decision.
 * Each side effect is its own step, so a retry never repeats completed ones.
 */
import { FatalError, createWebhook, sleep } from "workflow";
import {
  createReturn,
  getOrder,
  getReturn,
  notifyReturnInProcess,
  preauthorizeRefund,
} from "@/lib/api";
import { flowStepError } from "@/lib/tool-helpers";

export interface ReturnFlowInput {
  orderId: string;
  reason: string;
}

export interface ReturnFlowResult {
  orderId: string;
  returnId: string;
  refundAuthorizationId: string;
  /** Where the final decision came from. */
  decisionSource: "webhook" | "polling" | "pending";
  status: string;
  decision: string | null;
  refundAmount: number | null;
  notes: string | null;
}

interface CallbackPayload {
  event?: string;
  returnId?: string;
  decision?: string;
  refundAmount?: number;
  notes?: string;
}

// How long to wait for the store API's callback before polling for the result.
const CALLBACK_TIMEOUT = "2m";

async function loadOrder(orderId: string) {
  "use step";
  try {
    const order = await getOrder(orderId);
    return {
      id: order.id,
      email: order.email,
      status: order.status,
      items: order.items.map((i) => ({
        productId: i.productId,
        quantity: i.quantity,
      })),
    };
  } catch (err) {
    return flowStepError(err);
  }
}
loadOrder.maxRetries = 5;

async function notifyCustomer(orderId: string) {
  "use step";
  await notifyReturnInProcess(orderId);
  return { notified: true };
}
notifyCustomer.maxRetries = 5;

async function authorizeRefund(orderId: string) {
  "use step";
  try {
    const auth = await preauthorizeRefund(orderId);
    return { id: auth.id, amount: auth.amount, currency: auth.currency };
  } catch (err) {
    return flowStepError(err);
  }
}
authorizeRefund.maxRetries = 5;

async function fileReturn(input: {
  orderId: string;
  items: { productId: string; quantity: number }[];
  reason: string;
  callback: string;
}) {
  "use step";
  try {
    const ret = await createReturn(input);
    return { id: ret.id, status: ret.status };
  } catch (err) {
    return flowStepError(err);
  }
}
fileReturn.maxRetries = 5;

/** Read the store API's callback in a step (needs the request body stream). */
async function readCallback(request: Request): Promise<CallbackPayload | null> {
  "use step";
  try {
    return (await request.json()) as CallbackPayload;
  } catch {
    return null;
  }
}

async function pollReturn(returnId: string) {
  "use step";
  try {
    const ret = await getReturn(returnId);
    return {
      status: ret.status,
      decision: ret.decision,
      refundAmount: ret.refundAmount,
      notes: ret.notes,
    };
  } catch (err) {
    return flowStepError(err);
  }
}
pollReturn.maxRetries = 5;

export async function returnFlow(
  input: ReturnFlowInput,
): Promise<ReturnFlowResult> {
  "use workflow";

  const order = await loadOrder(input.orderId);
  if (order.status !== "fulfilled") {
    throw new FatalError(
      `Order ${order.id} is "${order.status}" and cannot be returned.`,
    );
  }

  await notifyCustomer(order.id);

  const refund = await authorizeRefund(order.id);

  const webhook = createWebhook();
  const filed = await fileReturn({
    orderId: order.id,
    items: order.items,
    reason: input.reason,
    callback: webhook.url,
  });

  // Webhook first; poll if the callback never arrives (e.g. unreachable local URL).
  const callback = await Promise.race([
    (async () => {
      for await (const request of webhook) {
        const payload = await readCallback(request);
        // Unauthenticated URL: only trust a payload naming the return we filed.
        if (payload?.returnId === filed.id) return payload;
      }
      return null;
    })(),
    sleep(CALLBACK_TIMEOUT).then(() => null),
  ]);

  if (callback) {
    return {
      orderId: order.id,
      returnId: filed.id,
      refundAuthorizationId: refund.id,
      decisionSource: "webhook",
      status: "completed",
      decision: callback.decision ?? null,
      refundAmount: callback.refundAmount ?? null,
      notes: callback.notes ?? null,
    };
  }

  const latest = await pollReturn(filed.id);
  return {
    orderId: order.id,
    returnId: filed.id,
    refundAuthorizationId: refund.id,
    decisionSource: latest.decision ? "polling" : "pending",
    status: latest.status,
    decision: latest.decision,
    refundAmount: latest.refundAmount,
    notes: latest.notes,
  };
}
