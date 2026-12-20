"use client";

/** Storefront shopping-assistant chat panel (talks to /api/chat). */
import { useState } from "react";
import { AlertCircle, Bot, SquarePen } from "lucide-react";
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
import { ShopPart } from "@/components/chat/shop-parts";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
  type ChatBoot,
  useChatBoot,
  useResumableChat,
} from "@/hooks/use-resumable-chat";

const STORAGE_KEY = "ship-shop:shopping-chat";
const API = "/api/chat";

const SUGGESTIONS = [
  "What’s popular right now?",
  "What categories do you have?",
  "Show me hoodies",
  "I’d like to return an order",
];

export function AgentChat() {
  const boot = useChatBoot(STORAGE_KEY);
  if (!boot) {
    return (
      <div className="flex h-full flex-col justify-end gap-3 p-4" aria-busy="true">
        <Skeleton className="h-9 w-2/3" />
        <Skeleton className="h-20 w-full" />
      </div>
    );
  }
  return <ShoppingChat boot={boot} />;
}

function ShoppingChat({ boot }: { boot: ChatBoot }) {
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
            New chat
          </Button>
        </div>
      )}

      <Conversation className="flex-1" aria-label="Shopping assistant conversation">
        <ConversationContent>
          {messages.length === 0 ? (
            <ConversationEmptyState>
              <div className="flex flex-col items-center gap-4">
                <div className="flex flex-col items-center gap-2 text-center">
                  <Bot aria-hidden="true" className="size-8 text-muted-foreground" />
                  <h3 className="text-sm font-medium">Ship It Shop assistant</h3>
                  <p className="max-w-xs text-sm text-muted-foreground">
                    I can help you find products, check out an item in detail, or start a
                    return.
                  </p>
                </div>
                <div className="flex flex-wrap justify-center gap-2">
                  {SUGGESTIONS.map((s) => (
                    <Suggestion key={s} suggestion={s} onClick={ask} />
                  ))}
                </div>
              </div>
            </ConversationEmptyState>
          ) : (
            messages.map((message) => (
              <Message key={message.id} from={message.role}>
                <MessageContent className={message.role === "assistant" ? "w-full" : undefined}>
                  {message.parts.map((part, i) => (
                    <ShopPart
                      key={`${message.id}-${i}`}
                      part={part}
                      role={message.role}
                      onAsk={ask}
                    />
                  ))}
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

      <div className="space-y-2 border-t p-3">
        {error && (
          <Alert variant="destructive">
            <AlertCircle aria-hidden="true" />
            <AlertDescription className="flex items-center justify-between gap-3">
              <span>Something went wrong reaching the assistant.</span>
              <Button type="button" size="sm" variant="outline" onClick={() => void regenerate()}>
                Retry
              </Button>
            </AlertDescription>
          </Alert>
        )}
        {messages.length > 0 && !busy && messages.length < 3 && (
          <Suggestions>
            {SUGGESTIONS.slice(0, 3).map((s) => (
              <Suggestion key={s} suggestion={s} onClick={ask} />
            ))}
          </Suggestions>
        )}
        <PromptInput onSubmit={handleSubmit}>
          <PromptInputBody>
            <PromptInputTextarea
              value={input}
              onChange={(e) => setInput(e.currentTarget.value)}
              placeholder="Ask about products or returns"
              aria-label="Message the shopping assistant"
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
