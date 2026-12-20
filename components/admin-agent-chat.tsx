"use client";

/** Store-admin chat at /admin (talks to /api/admin/chat). */
import { useState } from "react";
import { AlertCircle, ShieldCheck, SquarePen } from "lucide-react";
import {
  Conversation,
  ConversationContent,
  ConversationEmptyState,
  ConversationScrollButton,
} from "@/components/ai-elements/conversation";
import { Message, MessageContent } from "@/components/ai-elements/message";
import {
  PromptInput,
  PromptInputBody,
  PromptInputFooter,
  type PromptInputMessage,
  PromptInputSubmit,
  PromptInputTextarea,
  PromptInputTools,
} from "@/components/ai-elements/prompt-input";
import { Suggestion, Suggestions } from "@/components/ai-elements/suggestion";
import { AdminPart } from "@/components/chat/admin-parts";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
  type ChatBoot,
  useChatBoot,
  useResumableChat,
} from "@/hooks/use-resumable-chat";

const STORAGE_KEY = "ship-shop:admin-chat";
const API = "/api/admin/chat";

const SUGGESTIONS = [
  "Show me low-stock items",
  "Which top sellers are low on stock?",
  "Which products have the highest return rate?",
  "Summarize this week's revenue",
  "Show open urgent support tickets",
];

export function AdminAgentChat() {
  const boot = useChatBoot(STORAGE_KEY);
  if (!boot) {
    return (
      <div className="flex h-full flex-col justify-end gap-3 p-4" aria-busy="true">
        <Skeleton className="h-9 w-2/3" />
        <Skeleton className="h-20 w-full" />
      </div>
    );
  }
  return <AdminChat boot={boot} />;
}

function AdminChat({ boot }: { boot: ChatBoot }) {
  const [input, setInput] = useState("");
  const { messages, sendMessage, status, stop, error, regenerate, reset } =
    useResumableChat({ api: API, storageKey: STORAGE_KEY, boot });

  const busy = status === "submitted" || status === "streaming";

  const ask = (text: string) => {
    const trimmed = text.trim();
    if (!trimmed || busy) return;
    void sendMessage({ text: trimmed });
  };

  const handleSubmit = (message: PromptInputMessage) => {
    const text = message.text?.trim();
    if (!text) return;
    ask(text);
    setInput("");
  };

  return (
    <div className="flex h-full min-h-0 flex-col">
      {messages.length > 0 && (
        <div className="flex justify-end border-b px-3 py-1.5">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-7 gap-1.5 text-xs text-muted-foreground"
            onClick={reset}
          >
            <SquarePen aria-hidden="true" className="size-3.5" />
            New conversation
          </Button>
        </div>
      )}

      <Conversation className="flex-1" aria-label="Store admin conversation">
        <ConversationContent>
          {messages.length === 0 ? (
            <ConversationEmptyState>
              <div className="flex flex-col items-center gap-2 text-center">
                <ShieldCheck aria-hidden="true" className="size-8 text-muted-foreground" />
                <h3 className="text-sm font-medium">Store admin assistant</h3>
                <p className="max-w-sm text-sm text-muted-foreground">
                  Ask about support tickets, returns, inventory, and sales. I read store
                  data, calculate in an isolated sandbox, and remember preferences you ask
                  me to keep.
                </p>
              </div>
            </ConversationEmptyState>
          ) : (
            messages.map((message) => (
              <Message key={message.id} from={message.role}>
                <MessageContent className={message.role === "assistant" ? "w-full" : undefined}>
                  {message.parts.map((part, i) =>
                    message.role === "user" ? (
                      part.type === "text" ? (
                        <p key={`${message.id}-${i}`} className="whitespace-pre-wrap">
                          {part.text}
                        </p>
                      ) : null
                    ) : (
                      <AdminPart key={`${message.id}-${i}`} part={part} />
                    ),
                  )}
                </MessageContent>
              </Message>
            ))
          )}

          {status === "submitted" && (
            <div role="status" aria-live="polite" className="text-sm text-muted-foreground">
              Thinking…
            </div>
          )}
        </ConversationContent>
        <ConversationScrollButton />
      </Conversation>

      <div className="flex flex-col gap-3 border-t p-3">
        {error && (
          <Alert variant="destructive">
            <AlertCircle aria-hidden="true" />
            <AlertDescription className="flex items-center justify-between gap-3">
              <span>
                {error.message.includes("401") || error.message.includes("sign-in")
                  ? "Your admin session expired. Reload the page to sign in again."
                  : "Something went wrong reaching the admin assistant."}
              </span>
              <Button type="button" size="sm" variant="outline" onClick={() => void regenerate()}>
                Retry
              </Button>
            </AlertDescription>
          </Alert>
        )}
        {!busy && (
          <Suggestions aria-label="Suggested questions">
            {SUGGESTIONS.map((s) => (
              <Suggestion key={s} suggestion={s} onClick={ask} />
            ))}
          </Suggestions>
        )}
        <PromptInput onSubmit={handleSubmit}>
          <PromptInputBody>
            <PromptInputTextarea
              value={input}
              onChange={(e) => setInput(e.currentTarget.value)}
              placeholder="Ask the admin agent…"
              aria-label="Message the admin assistant"
            />
          </PromptInputBody>
          <PromptInputFooter>
            <PromptInputTools />
            <PromptInputSubmit
              status={status}
              onStop={stop}
              disabled={!busy && !input.trim()}
            />
          </PromptInputFooter>
        </PromptInput>
      </div>
    </div>
  );
}
