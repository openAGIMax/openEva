"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Plus, Settings, Trash2, Star, MessageSquare } from "lucide-react";

type Agent = {
  id: string;
  name: string;
  description?: string | null;
  model: string;
  isDefault?: boolean;
};

export default function AgentsPage() {
  const [agents, setAgents] = useState<Agent[]>([]);
  const [newName, setNewName] = useState("");
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const router = useRouter();

  const refresh = () =>
    fetch("/api/agents")
      .then((r) => r.json())
      .then(setAgents)
      .finally(() => setLoading(false));

  useEffect(() => {
    refresh();
  }, []);

  async function createAgent() {
    if (!newName.trim()) return;
    setCreating(true);
    try {
      const res = await fetch("/api/agents", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: newName }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        console.error("Create agent failed:", data);
      }
      setNewName("");
      refresh();
    } catch (err) {
      console.error("Create agent error:", err);
    } finally {
      setCreating(false);
    }
  }

  async function deleteAgent(id: string) {
    await fetch(`/api/agents/${id}`, { method: "DELETE" });
    refresh();
  }

  async function startChat(agentId: string) {
    const res = await fetch("/api/sessions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ agentId }),
    });
    if (res.ok) {
      const session = await res.json();
      router.push(`/chat/${session.id}`);
    }
  }

  return (
    <div className="h-full overflow-auto rounded-none md:rounded-2xl bg-background p-4 md:p-6 shadow-panel">
      <h1 className="mb-4 text-xl font-bold">Agents</h1>

      <div className="mb-6 flex gap-2">
        <Input
          placeholder="Agent name"
          value={newName}
          onChange={(e) => setNewName(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && createAgent()}
        />
        <Button onClick={createAgent} disabled={creating || !newName.trim()}>
          <Plus className="mr-1 h-4 w-4" />
          {creating ? "Creating..." : "Create"}
        </Button>
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-12 text-muted-foreground">
          Loading agents...
        </div>
      ) : (
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {agents.map((agent) => (
          <Card key={agent.id}>
            <CardHeader className="pb-2">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <CardTitle className="text-base">{agent.name}</CardTitle>
                  {agent.isDefault && (
                    <Star className="h-3.5 w-3.5 fill-yellow-400 text-yellow-400" />
                  )}
                </div>
                <div className="flex gap-1">
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => startChat(agent.id)}
                    title="Chat with this agent"
                  >
                    <MessageSquare className="h-3 w-3" />
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => router.push(`/agents/${agent.id}`)}
                  >
                    <Settings className="h-3 w-3" />
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => deleteAgent(agent.id)}
                  >
                    <Trash2 className="h-3 w-3" />
                  </Button>
                </div>
              </div>
            </CardHeader>
            <CardContent>
              <CardDescription>
                {agent.description ?? "No description"}
              </CardDescription>
              <p className="mt-1 text-xs text-muted-foreground">
                Model: {agent.model}
              </p>
            </CardContent>
          </Card>
        ))}
      </div>
      )}
    </div>
  );
}
