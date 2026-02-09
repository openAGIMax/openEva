"use client";

import { useState, useRef, useEffect, useCallback } from "react";
import { ArrowUp, Square, X, Plus } from "lucide-react";

type ActiveSkillInfo = {
  name: string;
  metadata: { emoji?: string };
} | null;

type Props = {
  onSend: (message: string) => void;
  onAbort: () => void;
  isStreaming: boolean;
  agentId?: string;
  activeSkill?: ActiveSkillInfo;
  onClearSkill?: () => void;
  onFilesSelected?: (files: File[]) => void;
};

export function InputArea({
  onSend,
  onAbort,
  isStreaming,
  activeSkill,
  onClearSkill,
  onFilesSelected,
}: Props) {
  const [input, setInput] = useState("");
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const autoResize = useCallback(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    const minH = 44;
    const maxH = 220;
    el.style.height = `${Math.min(Math.max(el.scrollHeight, minH), maxH)}px`;
  }, []);

  useEffect(() => {
    autoResize();
  }, [input, autoResize]);

  function handleSubmit() {
    const trimmed = input.trim();
    if (!trimmed || isStreaming) return;
    onSend(trimmed);
    setInput("");
    textareaRef.current?.focus();
  }

  function handleKeyDown(e: React.KeyboardEvent) {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSubmit();
    }
  }

  const canSend = input.trim().length > 0;

  return (
    <div className="mx-auto w-full max-w-full px-2 pb-3 md:max-w-[712px] md:px-4 md:pb-5">
      <div className="relative rounded-3xl border border-border/60 bg-background px-3 py-3 shadow-sm transition-all">
        {/* Active skill badge */}
        {activeSkill && (
          <div className="mb-2 flex items-center gap-1.5 px-1">
            <span className="inline-flex items-center gap-1 rounded-full border border-primary/30 bg-primary/5 px-2.5 py-0.5 text-xs font-medium text-primary">
              <span>{activeSkill.metadata.emoji || "🔧"}</span>
              {activeSkill.name}
              <button
                onClick={onClearSkill}
                className="ml-0.5 rounded-full p-0.5 hover:bg-primary/10"
              >
                <X className="h-2.5 w-2.5" />
              </button>
            </span>
            <span className="text-xs text-muted-foreground">
              Skill activated
            </span>
          </div>
        )}

        {/* Textarea */}
        <textarea
          ref={textareaRef}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder={
            activeSkill
              ? `Ask ${activeSkill.name} anything...`
              : "Type a message... (Enter to send, Shift+Enter for newline)"
          }
          className="w-full resize-none bg-transparent px-1 text-sm leading-relaxed outline-none placeholder:text-muted-foreground/50"
          rows={1}
          style={{ minHeight: 44, maxHeight: 220 }}
        />

        {/* Bottom toolbar */}
        <div className="flex items-center justify-between pt-1">
          {/* Left: action buttons */}
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-border/80 text-foreground transition-colors hover:bg-muted hover:text-accent-foreground"
              title="Upload file"
            >
              <Plus className="h-4 w-4" />
            </button>
            <input
              ref={fileInputRef}
              type="file"
              className="hidden"
              multiple
              onChange={(e) => {
                const files = Array.from(e.target.files ?? []);
                if (files.length > 0) onFilesSelected?.(files);
                e.target.value = "";
              }}
            />
          </div>

          {/* Right: send / stop */}
          <div className="flex items-center gap-2">
            {isStreaming ? (
              <button
                type="button"
                onClick={onAbort}
                className="flex h-8 w-8 items-center justify-center rounded-full bg-destructive text-destructive-foreground transition-colors hover:bg-destructive/90"
              >
                <Square className="h-3.5 w-3.5" />
              </button>
            ) : (
              <button
                type="button"
                onClick={handleSubmit}
                disabled={!canSend}
                className={`flex h-8 w-8 items-center justify-center rounded-full transition-colors ${
                  canSend
                    ? "bg-foreground text-background hover:bg-foreground/90 cursor-pointer"
                    : "bg-muted text-muted-foreground cursor-not-allowed"
                }`}
              >
                <ArrowUp className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
