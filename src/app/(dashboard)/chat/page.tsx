"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Plus, Star, MessageSquare, Bot } from "lucide-react";

type SessionItem = {
  id: string;
  title?: string;
  agentId: string;
  updatedAt: string;
};

type AgentItem = {
  id: string;
  name: string;
  description?: string | null;
  model: string;
  isDefault?: boolean;
};

function timeAgo(dateStr: string): string {
  const now = Date.now();
  const then = new Date(dateStr).getTime();
  const diff = now - then;
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `${days}d ago`;
  const months = Math.floor(days / 30);
  return `${months}mo ago`;
}

export default function WorkspacePage() {
  const [sessions, setSessions] = useState<SessionItem[]>([]);
  const [agents, setAgents] = useState<AgentItem[]>([]);
  const [loading, setLoading] = useState(true);
  const router = useRouter();

  useEffect(() => {
    Promise.all([
      fetch("/api/sessions").then((r) => r.json()),
      fetch("/api/agents").then((r) => r.json()),
    ])
      .then(([s, a]) => {
        setSessions(s ?? []);
        setAgents(a ?? []);
      })
      .finally(() => setLoading(false));
  }, []);

  async function createNewChat(agentId?: string) {
    let aid = agentId;
    if (!aid) {
      const defaultAgent = agents.find((a) => a.isDefault) ?? agents[0];
      aid = defaultAgent?.id;
    }
    if (!aid) return;
    const res = await fetch("/api/sessions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ agentId: aid }),
    });
    if (res.ok) {
      const session = await res.json();
      router.push(`/chat/${session.id}`);
    }
  }

  if (loading) {
    return (
      <div className="flex h-full items-center justify-center">
        <p className="text-sm text-muted-foreground">Loading...</p>
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col overflow-y-auto overflow-x-hidden rounded-none md:rounded-2xl bg-background shadow-panel">
      <div className="min-w-0 px-4 py-6 md:px-10 md:py-8">
        {/* Header */}
        <div className="flex items-center justify-between">
          <h1 className="text-2xl font-medium">Workspace</h1>
          <button
            onClick={() => createNewChat()}
            className="inline-flex h-8 items-center gap-1.5 rounded-full border border-border px-4 text-sm transition-colors hover:bg-muted"
          >
            <Plus className="h-4 w-4" />
            New Work
          </button>
        </div>

        {/* Recent Sessions — horizontal scroll */}
        {sessions.length > 0 && (
          <section className="mt-8">
            <h2 className="mb-4 text-sm font-medium text-muted-foreground">
              Recent
            </h2>
            <div className="relative">
              <div className="flex gap-3 overflow-x-auto pb-2">
                {sessions.slice(0, 20).map((s) => (
                  <div
                    key={s.id}
                    onClick={() => router.push(`/chat/${s.id}`)}
                    className="flex w-[140px] shrink-0 cursor-pointer flex-col justify-between rounded-2xl border border-border/50 bg-muted/30 p-3 transition-all hover:bg-muted/50 hover:shadow-sm"
                    style={{ height: 160 }}
                  >
                    <div>
                      <p className="line-clamp-4 text-sm font-medium leading-snug text-foreground">
                        {s.title || "New Work"}
                      </p>
                    </div>
                    <div className="mt-auto pt-2">
                      <span className="text-[10px] text-muted-foreground">
                        {timeAgo(s.updatedAt)}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
              {/* Fade edge */}
              {sessions.length > 5 && (
                <div className="pointer-events-none absolute right-0 top-0 z-[5] h-full w-10 bg-gradient-to-l from-background to-transparent" />
              )}
            </div>
          </section>
        )}

        {/* Agents */}
        {agents.length > 0 && (
          <section className="mt-10">
            <h2 className="mb-4 text-sm font-medium text-muted-foreground">
              Agents
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-4">
              {agents.map((agent) => (
                <div
                  key={agent.id}
                  onClick={() => createNewChat(agent.id)}
                  className="group relative flex cursor-pointer flex-col rounded-2xl border border-border/50 bg-muted/30 p-5 transition-all hover:bg-muted/50 hover:shadow-sm"
                  style={{ minHeight: 180 }}
                >
                  {/* Icon */}
                  <div className="flex items-center justify-between">
                    <div className="flex h-8 w-8 items-center justify-center rounded-xl text-foreground">
                      <Bot className="h-6 w-6" />
                    </div>
                    {agent.isDefault && (
                      <Star className="h-3.5 w-3.5 fill-yellow-400 text-yellow-400" />
                    )}
                  </div>
                  {/* Name */}
                  <div className="mt-4 flex items-center gap-1">
                    <span className="min-w-0 truncate text-base font-semibold">
                      {agent.name}
                    </span>
                  </div>
                  {/* Description */}
                  <p className="mt-1 line-clamp-2 text-xs text-muted-foreground">
                    {agent.description || agent.model}
                  </p>
                  {/* Chat shortcut hint */}
                  <div className="mt-auto flex items-center gap-1 pt-3 text-xs text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100">
                    <MessageSquare className="h-3 w-3" />
                    Start chat
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Empty state */}
        {sessions.length === 0 && agents.length === 0 && (
          <div className="mt-20 text-center">
            <p className="text-muted-foreground">
              No agents yet. Create one in the Agents page to start chatting.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
