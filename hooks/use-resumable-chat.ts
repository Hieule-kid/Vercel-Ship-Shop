"use client";

/**
 * `useChat` wired to a durable workflow run: completed messages and the run id live in
 * `sessionStorage`, so a refresh or dropped connection re-attaches to the same run.
 */
import { useChat } from "@ai-sdk/react";
import { WorkflowChatTransport } from "@ai-sdk/workflow/client";
import type { UIMessage } from "ai";
import { useCallback, useEffect, useMemo, useState } from "react";

const MAX_STORED_MESSAGES = 60;

function readJson<T>(key: string): T | null {
  try {
    const raw = window.sessionStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

function writeRaw(key: string, value: string | null) {
  try {
    if (value === null) window.sessionStorage.removeItem(key);
    else window.sessionStorage.setItem(key, value);
  } catch {
    // Storage unavailable/full: recovery degrades, the chat keeps working.
  }
}

export interface ChatBoot {
  messages: UIMessage[];
  runId: string | null;
}

/** Read persisted chat state after mount (null until then, so SSR and hydration agree). */
export function useChatBoot(storageKey: string): ChatBoot | null {
  const [boot, setBoot] = useState<ChatBoot | null>(null);
  useEffect(() => {
    setBoot({
      messages: readJson<UIMessage[]>(`${storageKey}:messages`) ?? [],
      runId: window.sessionStorage.getItem(`${storageKey}:run`),
    });
  }, [storageKey]);
  return boot;
}

export function useResumableChat<M extends UIMessage = UIMessage>({
  api,
  storageKey,
  boot,
}: {
  /** Chat endpoint, e.g. `/api/chat` (reconnects to `${api}/{runId}/stream`). */
  api: string;
  storageKey: string;
  boot: ChatBoot;
}) {
  const runKey = `${storageKey}:run`;
  const messagesKey = `${storageKey}:messages`;

  const transport = useMemo(
    () =>
      new WorkflowChatTransport({
        api,
        maxConsecutiveErrors: 5,
        onChatSendMessage: (response) => {
          const runId = response.headers.get("x-workflow-run-id");
          if (runId) writeRaw(runKey, runId);
        },
        // The response finished: there's nothing left to reconnect to.
        onChatEnd: () => writeRaw(runKey, null),
        // After a page refresh the transport only knows the chat id, so point
        // it at the run we stored when the message was sent.
        prepareReconnectToStreamRequest: (request) => {
          const runId = window.sessionStorage.getItem(runKey);
          return runId
            ? { ...request, api: `${api}/${encodeURIComponent(runId)}/stream` }
            : request;
        },
      }),
    [api, runKey],
  );

  const chat = useChat<M>({
    id: storageKey,
    messages: boot.messages as M[],
    transport,
    // Only try to re-attach when a run was in flight at refresh time.
    resume: boot.runId !== null,
  });

  const { messages, status, setMessages, stop, error } = chat;

  // A failed run can't be resumed; forget it so a refresh doesn't retry it forever.
  useEffect(() => {
    if (error) writeRaw(runKey, null);
  }, [error, runKey]);

  // Persist completed messages (never the assistant message still streaming).
  useEffect(() => {
    const inFlight = status === "submitted" || status === "streaming";
    const last = messages.at(-1);
    const stable =
      inFlight && last?.role === "assistant" ? messages.slice(0, -1) : messages;
    const trimmed = stable.slice(-MAX_STORED_MESSAGES);
    try {
      window.sessionStorage.setItem(messagesKey, JSON.stringify(trimmed));
    } catch {
      // Over quota: keep only the most recent turns.
      try {
        window.sessionStorage.setItem(messagesKey, JSON.stringify(trimmed.slice(-6)));
      } catch {
        /* ignore */
      }
    }
  }, [messages, status, messagesKey]);

  /** Clear the conversation and forget any in-flight run. */
  const reset = useCallback(() => {
    stop();
    writeRaw(runKey, null);
    writeRaw(messagesKey, null);
    setMessages([]);
  }, [stop, setMessages, runKey, messagesKey]);

  return { ...chat, reset };
}
