"use client";

import { useEffect, useState } from "react";
import { useRouter, useParams } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

type AgentConfig = {
  id: string;
  name: string;
  description?: string | null;
  model: string;
  systemPrompt?: string | null;
  temperature: number;
  maxTokens: number;
  skillIds?: string[] | null;
  mcpServerIds?: string[] | null;
  memoryConfig?: { enabled: boolean } | null;
  subagentConfig?: { allowAgents?: string[] } | null;
};

type SkillItem = { name: string; description: string };
type McpServerItem = { id: string; name: string };
type AgentItem = { id: string; name: string };

export default function AgentConfigPage() {
  const { agentId } = useParams<{ agentId: string }>();
  const [agent, setAgent] = useState<AgentConfig | null>(null);
  const [saved, setSaved] = useState(false);
  const router = useRouter();

  // Available options
  const [allSkills, setAllSkills] = useState<SkillItem[]>([]);
  const [allMcpServers, setAllMcpServers] = useState<McpServerItem[]>([]);
  const [allAgents, setAllAgents] = useState<AgentItem[]>([]);

  useEffect(() => {
    fetch(`/api/agents/${agentId}`)
      .then((r) => r.json())
      .then(setAgent);
    fetch("/api/skills")
      .then((r) => r.json())
      .then((data) => setAllSkills(data ?? []));
    fetch("/api/mcp")
      .then((r) => r.json())
      .then((data) => setAllMcpServers(data.servers ?? data ?? []));
    fetch("/api/agents")
      .then((r) => r.json())
      .then((data) => {
        const agents = data.agents ?? data ?? [];
        setAllAgents(agents.filter((a: AgentItem) => a.id !== agentId));
      });
  }, [agentId]);

  async function handleSave() {
    if (!agent) return;
    await fetch(`/api/agents/${agentId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(agent),
    });
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
  }

  function toggleArrayItem(
    arr: string[] | null | undefined,
    item: string,
  ): string[] {
    const current = arr ?? [];
    return current.includes(item)
      ? current.filter((i) => i !== item)
      : [...current, item];
  }

  if (!agent) return <div className="h-full overflow-auto rounded-2xl bg-background p-6 shadow-panel">Loading...</div>;

  return (
    <div className="h-full overflow-auto rounded-2xl bg-background p-6 shadow-panel">
      <div className="mx-auto max-w-2xl">
      <div className="mb-4 flex items-center justify-between">
        <h1 className="text-xl font-bold">Edit Agent</h1>
        <Button
          variant="outline"
          size="sm"
          onClick={() => router.push("/agents")}
        >
          Back
        </Button>
      </div>

      <div className="space-y-6">
        {/* Basic Info */}
        <section className="space-y-4">
          <h2 className="text-sm font-semibold text-muted-foreground uppercase tracking-wide">
            Basic
          </h2>
          <div>
            <label className="mb-1 block text-sm font-medium">Name</label>
            <Input
              value={agent.name}
              onChange={(e) => setAgent({ ...agent, name: e.target.value })}
            />
          </div>
          <div>
            <label className="mb-1 block text-sm font-medium">
              Description
            </label>
            <Input
              value={agent.description ?? ""}
              onChange={(e) =>
                setAgent({ ...agent, description: e.target.value })
              }
            />
          </div>
          <div>
            <label className="mb-1 block text-sm font-medium">
              System Prompt
            </label>
            <textarea
              className="min-h-[120px] w-full rounded-md border bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-ring"
              value={agent.systemPrompt ?? ""}
              onChange={(e) =>
                setAgent({ ...agent, systemPrompt: e.target.value })
              }
            />
          </div>
        </section>

        {/* Model Settings */}
        <section className="space-y-4">
          <h2 className="text-sm font-semibold text-muted-foreground uppercase tracking-wide">
            Model
          </h2>
          <div>
            <label className="mb-1 block text-sm font-medium">Model</label>
            <select
              className="w-full rounded-md border bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-ring"
              value={agent.model}
              onChange={(e) => setAgent({ ...agent, model: e.target.value })}
            >
              <option value="kimi-for-coding">kimi-for-coding</option>
            </select>
          </div>
          <div>
            <label className="mb-1 block text-sm font-medium">
              Temperature ({(agent.temperature / 10).toFixed(1)})
            </label>
            <input
              type="range"
              min={0}
              max={10}
              value={agent.temperature}
              onChange={(e) =>
                setAgent({ ...agent, temperature: Number(e.target.value) })
              }
              className="w-full"
            />
          </div>
          <div>
            <label className="mb-1 block text-sm font-medium">
              Max Tokens
            </label>
            <Input
              type="number"
              value={agent.maxTokens}
              onChange={(e) =>
                setAgent({ ...agent, maxTokens: Number(e.target.value) })
              }
            />
          </div>
        </section>

        {/* Skills */}
        <section className="space-y-3">
          <h2 className="text-sm font-semibold text-muted-foreground uppercase tracking-wide">
            Skills
          </h2>
          {allSkills.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No skills available. Create skills first.
            </p>
          ) : (
            <div className="space-y-1">
              {allSkills.map((skill) => (
                <label
                  key={skill.name}
                  className="flex items-center gap-2 rounded px-2 py-1.5 hover:bg-muted cursor-pointer"
                >
                  <input
                    type="checkbox"
                    checked={agent.skillIds?.includes(skill.name) ?? false}
                    onChange={() =>
                      setAgent({
                        ...agent,
                        skillIds: toggleArrayItem(agent.skillIds, skill.name),
                      })
                    }
                    className="rounded"
                  />
                  <span className="text-sm font-medium">{skill.name}</span>
                  <span className="text-xs text-muted-foreground">
                    {skill.description}
                  </span>
                </label>
              ))}
            </div>
          )}
        </section>

        {/* MCP Servers */}
        <section className="space-y-3">
          <h2 className="text-sm font-semibold text-muted-foreground uppercase tracking-wide">
            MCP Servers
          </h2>
          {allMcpServers.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No MCP servers configured. Add servers first.
            </p>
          ) : (
            <div className="space-y-1">
              {allMcpServers.map((server) => (
                <label
                  key={server.id}
                  className="flex items-center gap-2 rounded px-2 py-1.5 hover:bg-muted cursor-pointer"
                >
                  <input
                    type="checkbox"
                    checked={
                      agent.mcpServerIds?.includes(server.id) ?? false
                    }
                    onChange={() =>
                      setAgent({
                        ...agent,
                        mcpServerIds: toggleArrayItem(
                          agent.mcpServerIds,
                          server.id,
                        ),
                      })
                    }
                    className="rounded"
                  />
                  <span className="text-sm font-medium">{server.name}</span>
                </label>
              ))}
            </div>
          )}
        </section>

        {/* Memory */}
        <section className="space-y-3">
          <h2 className="text-sm font-semibold text-muted-foreground uppercase tracking-wide">
            Memory
          </h2>
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={agent.memoryConfig?.enabled !== false}
              onChange={(e) =>
                setAgent({
                  ...agent,
                  memoryConfig: {
                    ...(agent.memoryConfig ?? {}),
                    enabled: e.target.checked,
                  },
                })
              }
              className="rounded"
            />
            <span className="text-sm font-medium">
              Enable knowledge base search
            </span>
          </label>
        </section>

        {/* Subagent */}
        <section className="space-y-3">
          <h2 className="text-sm font-semibold text-muted-foreground uppercase tracking-wide">
            Subagent Delegation
          </h2>
          {allAgents.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No other agents to delegate to.
            </p>
          ) : (
            <div className="space-y-1">
              {allAgents.map((a) => (
                <label
                  key={a.id}
                  className="flex items-center gap-2 rounded px-2 py-1.5 hover:bg-muted cursor-pointer"
                >
                  <input
                    type="checkbox"
                    checked={
                      agent.subagentConfig?.allowAgents?.includes(a.id) ??
                      false
                    }
                    onChange={() =>
                      setAgent({
                        ...agent,
                        subagentConfig: {
                          ...agent.subagentConfig,
                          allowAgents: toggleArrayItem(
                            agent.subagentConfig?.allowAgents,
                            a.id,
                          ),
                        },
                      })
                    }
                    className="rounded"
                  />
                  <span className="text-sm font-medium">{a.name}</span>
                </label>
              ))}
            </div>
          )}
        </section>

        <Button onClick={handleSave} className="w-full">
          {saved ? "Saved!" : "Save"}
        </Button>
      </div>
      </div>
    </div>
  );
}
