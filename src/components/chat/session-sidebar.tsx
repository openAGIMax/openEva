"use client";

import { useEffect, useState } from "react";
import { useRouter, usePathname } from "next/navigation";
import { cn } from "@/lib/utils";
import { Plus, MessageSquare } from "lucide-react";

type SessionItem = {
  id: string;
  title?: string | null;
  agentId: string;
  updatedAt?: string | null;
};

type Props = {
  defaultAgentId?: string;
};

export function SessionSidebar({ defaultAgentId }: Props) {
  const [sessions, setSessions] = useState<SessionItem[]>([]);
  const router = useRouter();
  const pathname = usePathname();

  const currentSessionId = pathname.startsWith("/chat/")
    ? pathname.split("/chat/")[1]
    : null;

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
    router.push(`/chat/${session.id}`);
  }

  return (
    <div className="flex h-full w-56 flex-col border-r bg-muted/30">
      <div className="flex items-center justify-between p-3">
        <span className="text-sm font-semibold">Chats</span>
        <button
          onClick={createNewChat}
          className="rounded p-1 hover:bg-muted"
          title="New Work"
        >
          <Plus className="h-4 w-4" />
        </button>
      </div>
      <div className="flex-1 overflow-y-auto">
        {sessions.length === 0 ? (
          <p className="px-3 py-2 text-xs text-muted-foreground">
            No chats yet
          </p>
        ) : (
          <div className="space-y-0.5 px-1">
            {sessions.map((s) => (
              <button
                key={s.id}
                onClick={() => router.push(`/chat/${s.id}`)}
                className={cn(
                  "flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm transition-colors hover:bg-muted",
                  currentSessionId === s.id && "bg-muted font-medium",
                )}
              >
                <MessageSquare className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                <span className="truncate">
                  {s.title || "New Work"}
                </span>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
