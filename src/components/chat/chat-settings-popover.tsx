"use client";

import { useEffect, useState, useRef } from "react";
import { SlidersHorizontal, X } from "lucide-react";

type SkillItem = { name: string; description: string; metadata?: { always?: boolean } };
type McpServerItem = { id: string; name: string; status?: string; enabled?: boolean };
type AgentConfig = {
  skillIds?: string[] | null;
  mcpServerIds?: string[] | null;
};

type Props = {
  agentId: string;
};

export function ChatSettingsPopover({ agentId }: Props) {
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<"skills" | "mcp">("skills");
  const [skills, setSkills] = useState<SkillItem[]>([]);
  const [mcpServers, setMcpServers] = useState<McpServerItem[]>([]);
  const [agent, setAgent] = useState<AgentConfig | null>(null);
  const [saving, setSaving] = useState(false);
  const popoverRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    fetch("/api/skills")
      .then((r) => r.json())
      .then((data) => setSkills(data ?? []));
    fetch("/api/mcp")
      .then((r) => r.json())
      .then((data) => setMcpServers(data.servers ?? data ?? []));
    fetch(`/api/agents/${agentId}`)
      .then((r) => r.json())
      .then((data) =>
        setAgent({
          skillIds: data.skillIds,
          mcpServerIds: data.mcpServerIds,
        }),
      );
  }, [open, agentId]);

  // Close on click outside
  useEffect(() => {
    if (!open) return;
    function handleClick(e: MouseEvent) {
      if (popoverRef.current && !popoverRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClick);
    return () => document.removeEventListener("mousedown", handleClick);
  }, [open]);

  function toggleSkill(name: string) {
    if (!agent) return;
    const current = agent.skillIds ?? [];
    const updated = current.includes(name)
      ? current.filter((s) => s !== name)
      : [...current, name];
    const newAgent = { ...agent, skillIds: updated };
    setAgent(newAgent);
    save(newAgent);
  }

  function toggleMcp(id: string) {
    if (!agent) return;
    const current = agent.mcpServerIds ?? [];
    const updated = current.includes(id)
      ? current.filter((s) => s !== id)
      : [...current, id];
    const newAgent = { ...agent, mcpServerIds: updated };
    setAgent(newAgent);
    save(newAgent);
  }

  async function save(config: AgentConfig) {
    setSaving(true);
    await fetch(`/api/agents/${agentId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(config),
    });
    setSaving(false);
  }

  return (
    <div className="relative" ref={popoverRef}>
      <button
        onClick={() => setOpen(!open)}
        className="rounded p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
        title="Chat settings"
      >
        <SlidersHorizontal className="h-4 w-4" />
      </button>

      {open && (
        <div className="absolute bottom-full left-0 mb-2 w-72 rounded-lg border bg-background shadow-lg">
          {/* Header */}
          <div className="flex items-center justify-between border-b px-3 py-2">
            <div className="flex gap-1">
              <button
                onClick={() => setTab("skills")}
                className={`rounded px-2 py-1 text-xs font-medium transition-colors ${
                  tab === "skills"
                    ? "bg-primary/10 text-primary"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                Skills
              </button>
              <button
                onClick={() => setTab("mcp")}
                className={`rounded px-2 py-1 text-xs font-medium transition-colors ${
                  tab === "mcp"
                    ? "bg-primary/10 text-primary"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                MCP
              </button>
            </div>
            <button
              onClick={() => setOpen(false)}
              className="rounded p-0.5 hover:bg-muted"
            >
              <X className="h-3.5 w-3.5 text-muted-foreground" />
            </button>
          </div>

          {/* Content */}
          <div className="max-h-64 overflow-y-auto p-2">
            {tab === "skills" && (
              <div className="space-y-0.5">
                {skills.length === 0 ? (
                  <p className="px-2 py-3 text-center text-xs text-muted-foreground">
                    No skills available
                  </p>
                ) : (
                  skills.map((skill) => (
                    <label
                      key={skill.name}
                      className="flex items-center gap-2 rounded px-2 py-1.5 hover:bg-muted cursor-pointer"
                    >
                      <input
                        type="checkbox"
                        checked={
                          skill.metadata?.always ||
                          (agent?.skillIds?.includes(skill.name) ?? false)
                        }
                        disabled={skill.metadata?.always}
                        onChange={() => toggleSkill(skill.name)}
                        className="rounded"
                      />
                      <span className="text-sm">{skill.name}</span>
                      {skill.metadata?.always && (
                        <span className="rounded bg-blue-100 px-1 py-0.5 text-[10px] text-blue-700 dark:bg-blue-900/30 dark:text-blue-400">
                          always
                        </span>
                      )}
                    </label>
                  ))
                )}
              </div>
            )}

            {tab === "mcp" && (
              <div className="space-y-0.5">
                {mcpServers.length === 0 ? (
                  <p className="px-2 py-3 text-center text-xs text-muted-foreground">
                    No MCP servers configured
                  </p>
                ) : (
                  mcpServers.map((server) => (
                    <label
                      key={server.id}
                      className="flex items-center gap-2 rounded px-2 py-1.5 hover:bg-muted cursor-pointer"
                    >
                      <input
                        type="checkbox"
                        checked={
                          agent?.mcpServerIds?.includes(server.id) ?? false
                        }
                        onChange={() => toggleMcp(server.id)}
                        className="rounded"
                      />
                      <span className="text-sm">{server.name}</span>
                      {server.status && (
                        <span
                          className={`ml-auto h-2 w-2 rounded-full ${
                            server.status === "connected"
                              ? "bg-green-500"
                              : server.status === "error"
                                ? "bg-red-500"
                                : "bg-gray-400"
                          }`}
                          title={server.status}
                        />
                      )}
                    </label>
                  ))
                )}
              </div>
            )}
          </div>

          {/* Footer */}
          {saving && (
            <div className="border-t px-3 py-1.5 text-center text-xs text-muted-foreground">
              Saving...
            </div>
          )}
        </div>
      )}
    </div>
  );
}
