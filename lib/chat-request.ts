/** Request validation shared by the chat routes (clients send the whole conversation each turn). */
import type { UIMessage } from "ai";

const MAX_MESSAGES = 60;
const MAX_BODY_CHARS = 400_000;
const MAX_USER_TEXT_CHARS = 4_000;

export type ParsedMessages =
  | { ok: true; messages: UIMessage[] }
  | { ok: false; response: Response };

function bad(message: string, status = 400): { ok: false; response: Response } {
  return { ok: false, response: Response.json({ error: message }, { status }) };
}

export async function parseChatMessages(req: Request): Promise<ParsedMessages> {
  let raw: string;
  try {
    raw = await req.text();
  } catch {
    return bad("Could not read the request body.");
  }
  if (raw.length > MAX_BODY_CHARS) return bad("The conversation is too long.", 413);

  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return bad("Request body must be JSON.");
  }

  const messages = (body as { messages?: unknown } | null)?.messages;
  if (!Array.isArray(messages) || messages.length === 0) {
    return bad("`messages` must be a non-empty array.");
  }
  if (messages.length > MAX_MESSAGES) {
    return bad("The conversation is too long. Start a new chat to continue.", 413);
  }

  for (const m of messages as UIMessage[]) {
    if (
      !m ||
      (m.role !== "user" && m.role !== "assistant") ||
      !Array.isArray(m.parts)
    ) {
      return bad("Invalid message format.");
    }
    if (m.role === "user") {
      const text = m.parts
        .map((p) => (p.type === "text" ? p.text : ""))
        .join("");
      if (text.length > MAX_USER_TEXT_CHARS) {
        return bad("That message is too long. Please shorten it.", 413);
      }
    }
  }

  const last = (messages as UIMessage[]).at(-1);
  if (last?.role !== "user") return bad("The last message must be from the user.");

  return { ok: true, messages: messages as UIMessage[] };
}

/** Reject anything that isn't a plausible run id before touching the runtime. */
export function isValidRunId(id: string): boolean {
  return /^wrun_[A-Za-z0-9]{10,64}$/.test(id);
}

export function parseStartIndex(url: string): number | null {
  const raw = new URL(url).searchParams.get("startIndex") ?? "0";
  const n = Number(raw);
  return Number.isSafeInteger(n) && n >= 0 ? n : null;
}

/** Pass our user-safe error strings through; anything else stays generic so internals never leak. */
export const UI_CHUNK_OPTIONS = {
  onError: (error: unknown) =>
    typeof error === "string" ? error : "The assistant ran into a problem. Please try again.",
  // Our tools report failures as `{ ok: false }` results, not thrown errors.
  redactToolErrors: false,
} as const;
