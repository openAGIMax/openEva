"use client";

import { useState, useCallback, useRef } from "react";

export type ToolCall = {
  id: string;
  name: string;
  args: unknown;
  result?: unknown;
  status: "running" | "completed" | "error";
};

export type StepProgress = {
  currentStep: number;
  type?: string;
};

export type ChatMessage = {
  id: string;
  role: "user" | "assistant";
  content: string;
  toolCalls?: ToolCall[];
  thinking?: string;
  stepProgress?: StepProgress;
  statusMessage?: string;
  errorMessage?: string;
  createdAt: Date;
};

export function useChatStream(sessionId: string, agentId: string) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [isStreaming, setIsStreaming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [recommendedSkills, setRecommendedSkills] = useState<string[]>([]);
  const [sessionTitle, setSessionTitle] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const sendMessage = useCallback(
    async (content: string, options?: { activeSkill?: string }) => {
      const userMsg: ChatMessage = {
        id: crypto.randomUUID(),
        role: "user",
        content,
        createdAt: new Date(),
      };
      const assistantId = crypto.randomUUID();
      const assistantMsg: ChatMessage = {
        id: assistantId,
        role: "assistant",
        content: "",
        toolCalls: [],
        createdAt: new Date(),
      };

      setMessages((prev) => [...prev, userMsg, assistantMsg]);
      setIsStreaming(true);
      setError(null);
      abortRef.current = new AbortController();

      try {
        const res = await fetch("/api/chat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            sessionId,
            agentId,
            message: content,
            activeSkill: options?.activeSkill,
          }),
          signal: abortRef.current.signal,
        });

        if (!res.ok) {
          let errMsg = `Request failed (${res.status})`;
          try {
            const body = await res.text();
            const parsed = JSON.parse(body);
            errMsg = parsed.error ?? errMsg;
          } catch {
            // plain text or unparseable response
          }
          console.error("[chat] API error:", res.status, errMsg);
          setError(errMsg);
          setIsStreaming(false);
          return;
        }

        if (!res.body) {
          console.error("[chat] No response body");
          setError("No response body from server");
          setIsStreaming(false);
          return;
        }

        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";
        let eventType = "";

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;

          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split("\n");
          buffer = lines.pop() ?? "";
          for (const line of lines) {
            if (line.startsWith("event: ")) {
              eventType = line.slice(7);
            } else if (line.startsWith("data: ") && eventType) {
              const data = JSON.parse(line.slice(6));
              const currentEvent = eventType;

              if (currentEvent === "title-updated") {
                setSessionTitle(data.title);
                window.dispatchEvent(
                  new CustomEvent("session-title-updated", { detail: data }),
                );
                eventType = "";
                continue;
              }

              if (currentEvent === "skill-recommendations") {
                setRecommendedSkills(data.skills ?? []);
                eventType = "";
                continue;
              }

              if (currentEvent === "error") {
                const errMsg = data.message ?? "Unknown error";
                setError(errMsg);
                setMessages((prev) =>
                  prev.map((msg) =>
                    msg.id === assistantId
                      ? { ...msg, statusMessage: undefined, errorMessage: errMsg }
                      : msg,
                  ),
                );
                eventType = "";
                continue;
              }

              setMessages((prev) =>
                prev.map((msg) => {
                  if (msg.id !== assistantId) return msg;
                  switch (currentEvent) {
                    case "text-delta":
                      return { ...msg, content: msg.content + data.delta };
                    case "tool-call-start":
                      return {
                        ...msg,
                        toolCalls: [
                          ...(msg.toolCalls ?? []),
                          { ...data, status: "running" as const },
                        ],
                      };
                    case "tool-call-result":
                      return {
                        ...msg,
                        toolCalls: msg.toolCalls?.map((tc) =>
                          tc.id === data.id
                            ? {
                                ...tc,
                                result: data.result,
                                status: data.isError
                                  ? ("error" as const)
                                  : ("completed" as const),
                              }
                            : tc,
                        ),
                      };
                    case "thinking":
                      return {
                        ...msg,
                        thinking: (msg.thinking ?? "") + data.text,
                      };
                    case "step-start":
                      return {
                        ...msg,
                        stepProgress: {
                          currentStep: data.step,
                          type: data.type,
                        },
                      };
                    case "step-end":
                      return {
                        ...msg,
                        stepProgress: {
                          currentStep: data.step,
                          type: "completed",
                        },
                      };
                    case "status":
                      return { ...msg, statusMessage: data.message };
                    case "retry":
                      // Server is retrying after context overflow — reset content
                      return {
                        ...msg,
                        content: "",
                        toolCalls: [],
                        stepProgress: {
                          currentStep: 0,
                          type: "compaction",
                        },
                      };
                    default:
                      return msg;
                  }
                }),
              );
              eventType = "";
            }
          }
        }
      } catch (err) {
        if ((err as Error).name !== "AbortError") {
          const msg = err instanceof Error ? err.message : "Connection failed";
          console.error("[chat] Stream error:", msg, err);
          setError(msg);
        }
      } finally {
        setIsStreaming(false);
        abortRef.current = null;
      }
    },
    [sessionId, agentId],
  );

  const abort = useCallback(() => abortRef.current?.abort(), []);

  const clearError = useCallback(() => setError(null), []);

  return {
    messages,
    isStreaming,
    error,
    sendMessage,
    abort,
    setMessages,
    clearError,
    recommendedSkills,
    sessionTitle,
  };
}
