"use client";

import { cn } from "@/lib/utils";
import type { ChatMessage } from "@/hooks/use-chat-stream";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { ToolCallCard } from "./tool-call-card";
import { ThinkingBlock } from "./thinking-block";

/** Strip hidden markup tags (session_title, skill_suggestions) from display text */
function stripHiddenTags(text: string): string {
  return text
    .replace(/<session_title>[\s\S]*?<\/session_title>/g, "")
    .replace(/<skill_suggestions>[\s\S]*?<\/skill_suggestions>/g, "")
    .trim();
}

export function MessageBubble({ message }: { message: ChatMessage }) {
  const isUser = message.role === "user";
  const displayContent = !isUser && message.content
    ? stripHiddenTags(message.content)
    : message.content;

  return (
    <div className={cn("flex gap-2 px-3 py-2 md:gap-3 md:px-4 md:py-3", isUser && "flex-row-reverse")}>
      <div
        className={cn(
          "flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-sm font-medium",
          isUser ? "bg-primary text-primary-foreground" : "bg-muted",
        )}
      >
        {isUser ? "U" : "A"}
      </div>
      <div
        className={cn(
          "max-w-[85%] md:max-w-[70%] rounded-lg px-4 py-2",
          isUser ? "bg-primary text-primary-foreground" : "bg-muted",
        )}
      >
        {/* Thinking */}
        {!isUser && message.thinking ? (
          <div className="mb-2">
            <ThinkingBlock text={message.thinking} />
          </div>
        ) : null}

        {/* Tool calls */}
        {!isUser && message.toolCalls?.length ? (
          <div className="space-y-2 mb-2">
            {message.toolCalls.map((tc) => (
              <ToolCallCard key={tc.id} toolCall={tc} />
            ))}
          </div>
        ) : null}

        {/* Content */}
        {isUser ? (
          <p className="whitespace-pre-wrap">{message.content}</p>
        ) : displayContent ? (
          <div className="prose prose-sm dark:prose-invert max-w-none">
            <ReactMarkdown remarkPlugins={[remarkGfm]}>
              {displayContent}
            </ReactMarkdown>
          </div>
        ) : message.errorMessage ? (
          <div className="text-sm text-destructive">
            {message.errorMessage}
          </div>
        ) : message.statusMessage ? (
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <span className="inline-block h-3 w-3 animate-spin rounded-full border-2 border-current border-t-transparent" />
            {message.statusMessage}
          </div>
        ) : (
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <span className="inline-block h-3 w-3 animate-spin rounded-full border-2 border-current border-t-transparent" />
            ...
          </div>
        )}
      </div>
    </div>
  );
}
