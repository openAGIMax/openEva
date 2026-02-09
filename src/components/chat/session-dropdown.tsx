"use client";

import { useEffect, useState, useRef } from "react";
import { useRouter, usePathname } from "next/navigation";
import { cn } from "@/lib/utils";
import { ChevronDown, Plus, MessageSquare } from "lucide-react";
import { Button } from "@/components/ui/button";

type SessionItem = {
  id: string;
  title?: string | null;
  agentId: string;
  updatedAt?: string | null;
};

type Props = {
  defaultAgentId?: string;
};

export function SessionDropdown({ defaultAgentId }: Props) {
  const [sessions, setSessions] = useState<SessionItem[]>([]);
  const [open, setOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const router = useRouter();
  const pathname = usePathname();
  const currentSessionId = pathname.startsWith("/chat/")
    ? pathname.split("/chat/")[1]
    : null;

  const currentSession = sessions.find((s) => s.id === currentSessionId);

  useEffect(() => {
    fetch("/api/sessions")
      .then((r) => r.json())
      .then((data) => setSessions(data ?? []));
  }, []);

  useEffect(() => {
    function handleTitleUpdate(e: Event) {
      const { sessionId, title } = (e as CustomEvent).detail;
      setSessions((prev) =>
        prev.map((s) => (s.id === sessionId ? { ...s, title } : s)),
      );
    }
    window.addEventListener("session-title-updated", handleTitleUpdate);
    return () =>
      window.removeEventListener("session-title-updated", handleTitleUpdate);
  }, []);

  // Close dropdown when clicking outside
  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (
        dropdownRef.current &&
        !dropdownRef.current.contains(e.target as Node)
      ) {
        setOpen(false);
      }
    }
    if (open) document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [open]);

  async function createNewChat() {
    if (!defaultAgentId) {
      router.push("/chat");
      return;
    }
    const res = await fetch("/api/sessions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ agentId: defaultAgentId }),
    });
    const session = await res.json();
    setSessions((prev) => [session, ...prev]);
    setOpen(false);
    router.push(`/chat/${session.id}`);
  }

  return (
    <div className="relative" ref={dropdownRef}>
      <Button
        variant="outline"
        size="sm"
        className="gap-1.5"
        onClick={() => setOpen(!open)}
      >
        <MessageSquare className="h-3.5 w-3.5" />
        <span className="max-w-[160px] truncate text-sm">
          {currentSession?.title || "New Work"}
        </span>
        <ChevronDown
          className={cn("h-3 w-3 transition-transform", open && "rotate-180")}
        />
      </Button>

      {open && (
        <div className="absolute left-0 top-full z-50 mt-1 w-64 rounded-md border bg-popover shadow-md">
          <button
            onClick={createNewChat}
            className="flex w-full items-center gap-2 border-b px-3 py-2 text-sm hover:bg-muted"
          >
            <Plus className="h-3.5 w-3.5" />
            New Work
          </button>
          <div className="max-h-[300px] overflow-y-auto">
            {sessions.length === 0 ? (
              <p className="px-3 py-2 text-xs text-muted-foreground">
                No chats yet
              </p>
            ) : (
              sessions.map((s) => (
                <button
                  key={s.id}
                  onClick={() => {
                    setOpen(false);
                    router.push(`/chat/${s.id}`);
                  }}
                  className={cn(
                    "flex w-full items-center gap-2 px-3 py-2 text-left text-sm transition-colors hover:bg-muted",
                    currentSessionId === s.id && "bg-muted font-medium",
                  )}
                >
                  <MessageSquare className="h-3 w-3 shrink-0 text-muted-foreground" />
                  <span className="truncate">{s.title || "New Work"}</span>
                </button>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
