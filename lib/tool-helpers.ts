import { FatalError, RetryableError, getStepMetadata } from "workflow";
import { ApiRequestError } from "./api";
import type { Failure, ToolError } from "./agent-types";

/**
 * Helpers for tool steps. Permanent problems return `{ ok: false }` immediately;
 * transient ones (network, 5xx, 429) are retried, then reported as SERVICE_UNAVAILABLE.
 */

/** A deterministic, user-explainable failure (not retried). */
export class ToolInputError extends Error {
  code: string;
  status?: number;
  constructor(code: string, message: string, status?: number) {
    super(message);
    this.name = "ToolInputError";
    this.code = code;
    this.status = status;
  }
}

/** Never let the store-API bypass secret reach a tool result or chat message. */
export function redact(text: string): string {
  const secret = process.env.BYPASS_SECRET;
  return secret ? text.split(secret).join("[redacted]") : text;
}

function isTransientStatus(status: number): boolean {
  return status === 0 || status === 408 || status === 425 || status === 429 || status >= 500;
}

export function isTransientError(err: unknown): boolean {
  if (err instanceof ToolInputError) return false;
  if (err instanceof ApiRequestError) return isTransientStatus(err.status);
  // Unknown errors (network blips in other clients, sandbox hiccups) are
  // treated as transient; the last attempt still reports a failure.
  return true;
}

export function toToolError(err: unknown): ToolError {
  if (err instanceof ToolInputError) {
    return { code: err.code, message: redact(err.message), status: err.status };
  }
  if (err instanceof ApiRequestError) {
    if (isTransientStatus(err.status)) {
      return {
        code: "SERVICE_UNAVAILABLE",
        message:
          "The store service is temporarily unavailable. Nothing was changed — please try again shortly.",
        status: err.status || undefined,
      };
    }
    return {
      code: err.code ?? (err.status === 404 ? "NOT_FOUND" : "REQUEST_REJECTED"),
      message: redact(err.message),
      status: err.status,
    };
  }
  return {
    code: "TOOL_FAILED",
    message: redact(err instanceof Error ? err.message : "Unexpected tool failure."),
  };
}

/** Run a tool body with the failure policy above; call from inside a "use step" function. */
export async function toolStep<T extends { ok: true }>(
  body: () => Promise<T>,
): Promise<T | Failure> {
  try {
    return await body();
  } catch (err) {
    const { attempt, maxAttempts } = getStepMetadata();
    if (isTransientError(err) && attempt < maxAttempts) {
      throw new RetryableError(
        redact(err instanceof Error ? err.message : "Transient failure"),
        { retryAfter: attempt * 1000 },
      );
    }
    return { ok: false, error: toToolError(err) };
  }
}

/** For return-flow steps: permanent rejections stop the run (FatalError); everything else is retried. */
export function flowStepError(err: unknown): never {
  if (
    err instanceof ApiRequestError &&
    !isTransientStatus(err.status)
  ) {
    throw new FatalError(redact(`${err.code ?? err.status}: ${err.message}`));
  }
  if (err instanceof ToolInputError) {
    throw new FatalError(redact(err.message));
  }
  throw err;
}
