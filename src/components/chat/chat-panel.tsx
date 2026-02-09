"use client";

import { useEffect, useRef, useState, useMemo, useCallback } from "react";
import { useChatStream, type ToolCall } from "@/hooks/use-chat-stream";
import { MessageBubble } from "./message-bubble";
import { InputArea } from "./input-area";
import { BrowserIndicator } from "./browser-indicator";
import { SandboxIndicator } from "./sandbox-indicator";
import { SkillsPanel } from "./skills-panel";
import { SkillFormArea } from "./skill-form-area";
import type { SkillInputField } from "@/lib/skills/types";

const EVA_GREETINGS = [
  "Good morning, sir. Shall I review your schedule?",
  "I've prepared the report, sir.",
  "Would you like me to handle this task, sir?",
  "At your service, sir. How may I assist you today?",
  "Good day, sir. Everything is in order.",
  "Standing by, sir. Just say the word.",
];

type SkillInfo = {
  name: string;
  description: string;
  metadata: { emoji?: string; tags?: string[] };
  inputs?: SkillInputField[];
};

type Props = {
  sessionId: string;
  agentId: string;
  defaultAgentId?: string;
  title?: string;
  initialMessages?: {
    id: string;
    role: "user" | "assistant";
    content: string;
    createdAt: string;
  }[];
};

type BrowserState = {
  sessionId: string;
  url: string;
  title: string;
  screenshot: string;
};

function parseBrowserResult(tc: ToolCall): BrowserState | null {
  if (tc.name !== "browser" || !tc.result) return null;
  try {
    const resultStr =
      typeof tc.result === "string" ? tc.result : JSON.stringify(tc.result);
    const content = JSON.parse(resultStr);
    if (!Array.isArray(content)) return null;
    const textPart = content.find(
      (c: { type: string }) => c.type === "text",
    );
    const imagePart = content.find(
      (c: { type: string }) => c.type === "image",
    );
    if (!imagePart?.data) return null;
    const text = textPart?.text ?? "";
    const urlMatch = text.match(/\[Browser\]\s*(.+)/);
    const titleMatch = text.match(/Title:\s*(.+)/);
    const sessionMatch = text.match(/Session:\s*(\S+)/);
    return {
      sessionId: sessionMatch?.[1] ?? "unknown",
      url: urlMatch?.[1]?.trim() ?? "",
      title: titleMatch?.[1]?.trim() ?? "",
      screenshot: imagePart.data,
    };
  } catch {
    return null;
  }
}

export function ChatPanel({
  sessionId,
  agentId,
  defaultAgentId,
  title,
  initialMessages,
}: Props) {
  const {
    messages,
    isStreaming,
    error,
    sendMessage,
    abort,
    setMessages,
    clearError,
    recommendedSkills,
    sessionTitle,
  } = useChatStream(sessionId, agentId);

  const scrollRef = useRef<HTMLDivElement>(null);
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const pendingSentRef = useRef(false);
  // Stable random greeting per mount
  const greeting = useMemo(
    () => EVA_GREETINGS[Math.floor(Math.random() * EVA_GREETINGS.length)],
    [],
  );
  const [browserState, setBrowserState] = useState<BrowserState | null>(null);
  const [showBrowser, setShowBrowser] = useState(false);
  const [activeSkill, setActiveSkill] = useState<SkillInfo | null>(null);

  useEffect(() => {
    if (initialMessages?.length) {
      setMessages(
        initialMessages.map((m) => ({
          ...m,
          role: m.role as "user" | "assistant",
          createdAt: new Date(m.createdAt),
        })),
      );
    }
  }, [initialMessages, setMessages]);

  // Send pending message from sessionStorage
  useEffect(() => {
    if (pendingSentRef.current) return;
    const key = `pending-message-${sessionId}`;
    const pending = sessionStorage.getItem(key);
    if (pending) {
      pendingSentRef.current = true;
      sessionStorage.removeItem(key);
      sendMessage(pending);
    }
  }, [sessionId, sendMessage]);

  // Auto-scroll: during streaming use instant scroll to keep up with text deltas,
  // after streaming finishes use smooth scroll for a polished feel.
  const wasStreamingRef = useRef(false);
  useEffect(() => {
    const container = scrollContainerRef.current;
    if (!container) return;

    if (isStreaming) {
      // During streaming, jump to bottom instantly so we don't fall behind
      container.scrollTop = container.scrollHeight;
      wasStreamingRef.current = true;
    } else if (wasStreamingRef.current) {
      // Streaming just ended — smooth scroll to final position
      wasStreamingRef.current = false;
      scrollRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [messages, isStreaming]);

  // Also smooth-scroll when new user messages are added (non-streaming)
  useEffect(() => {
    if (!isStreaming) {
      scrollRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [messages.length, isStreaming]);

  // Detect browser tool calls
  const latestBrowserCall = useMemo(() => {
    for (let i = messages.length - 1; i >= 0; i--) {
      const msg = messages[i];
      if (!msg.toolCalls) continue;
      for (let j = msg.toolCalls.length - 1; j >= 0; j--) {
        const tc = msg.toolCalls[j];
        if (tc.name === "browser" && tc.result) return tc;
      }
    }
    return null;
  }, [messages]);

  useEffect(() => {
    if (!latestBrowserCall) return;
    const state = parseBrowserResult(latestBrowserCall);
    if (state) {
      setBrowserState(state);
      setShowBrowser(true);
    }
    if (
      typeof latestBrowserCall.result === "string" &&
      latestBrowserCall.result.includes("closed")
    ) {
      setShowBrowser(false);
    }
  }, [latestBrowserCall]);

  const handleSkillSelect = useCallback((skill: SkillInfo) => {
    setActiveSkill(skill);
  }, []);

  const handleSkillFormSubmit = useCallback(
    (formattedMessage: string, skillName: string) => {
      sendMessage(formattedMessage, { activeSkill: skillName });
      setActiveSkill(null);
    },
    [sendMessage],
  );

  const handleSendWithSkill = useCallback(
    (content: string) => {
      if (activeSkill) {
        sendMessage(content, { activeSkill: activeSkill.name });
      } else {
        sendMessage(content);
      }
    },
    [sendMessage, activeSkill],
  );

  return (
    <div className="flex h-full gap-0 md:gap-3">
      {/* Main chat area */}
      <div className="relative flex flex-1 flex-col overflow-hidden rounded-none md:rounded-2xl bg-background shadow-panel">
        {/* Header bar */}
        <div className="flex items-center gap-2 px-3 md:gap-3 md:px-5 border-b border-border/40 py-2.5">
          <span className="max-w-[160px] md:max-w-[240px] truncate text-sm font-medium">
            {sessionTitle || title || "New Work"}
          </span>
          <div className="ml-auto flex items-center gap-1">
            <BrowserIndicator
              browserState={browserState}
              showBrowser={showBrowser}
              onToggle={() => setShowBrowser(!showBrowser)}
            />
            <SandboxIndicator />
          </div>
        </div>

        {messages.length === 0 ? (
          /* Empty state — greeting + input vertically centered */
          <div className="flex flex-1 flex-col justify-center">
            <p className="mb-8 max-w-md self-center text-center text-lg font-semibold text-foreground">
              {greeting}
            </p>
            {activeSkill?.inputs && activeSkill.inputs.length > 0 ? (
              <SkillFormArea
                skill={activeSkill}
                onSubmit={handleSkillFormSubmit}
                onCancel={() => setActiveSkill(null)}
              />
            ) : (
              <InputArea
                onSend={handleSendWithSkill}
                onAbort={abort}
                isStreaming={isStreaming}
                activeSkill={activeSkill}
                onClearSkill={() => setActiveSkill(null)}
              />
            )}
          </div>
        ) : (
          /* Has messages — scrollable list + fixed input at bottom */
          <>
            <div ref={scrollContainerRef} className="flex-1 overflow-y-auto">
              <div className="space-y-1 py-4 pb-36">
                {messages.map((msg) => (
                  <MessageBubble key={msg.id} message={msg} />
                ))}
                <div ref={scrollRef} />
              </div>
            </div>

            {/* Error banner */}
            {error && (
              <div className="absolute bottom-20 left-1/2 z-10 w-full max-w-3xl -translate-x-1/2 px-4">
                <div className="flex items-center justify-between rounded-xl border border-destructive/50 bg-destructive/10 px-4 py-2 text-sm text-destructive shadow-md backdrop-blur-sm">
                  <span>{error}</span>
                  <button
                    onClick={clearError}
                    className="ml-2 text-xs underline hover:no-underline"
                  >
                    Dismiss
                  </button>
                </div>
              </div>
            )}

            {/* Input at bottom */}
            <div className="absolute inset-x-0 bottom-0 z-10">
              {activeSkill?.inputs && activeSkill.inputs.length > 0 ? (
                <SkillFormArea
                  skill={activeSkill}
                  onSubmit={handleSkillFormSubmit}
                  onCancel={() => setActiveSkill(null)}
                />
              ) : (
                <InputArea
                  onSend={handleSendWithSkill}
                  onAbort={abort}
                  isStreaming={isStreaming}
                  activeSkill={activeSkill}
                  onClearSkill={() => setActiveSkill(null)}
                />
              )}
            </div>
          </>
        )}
      </div>

      {/* Right side panel — always SkillsPanel; browser preview is in header popup */}
      <div className="hidden md:block">
        <SkillsPanel
          onSelectSkill={handleSkillSelect}
          activeSkillName={activeSkill?.name}
          recommendedSkillIds={recommendedSkills}
        />
      </div>
    </div>
  );
}
