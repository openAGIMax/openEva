"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

type McpServer = {
  id: string;
  name: string;
  transport: string;
  command?: string;
  url?: string;
  status: "connected" | "disconnected" | "error";
  lastError?: string;
};

export default function McpPage() {
  const [servers, setServers] = useState<McpServer[]>([]);
  const [showForm, setShowForm] = useState(false);
  const [loading, setLoading] = useState(true);

  async function refresh() {
    try {
      const list = await fetch("/api/mcp").then((r) => r.json());
      setServers(list);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    refresh();
  }, []);

  async function handleConnect(id: string) {
    await fetch(`/api/mcp/${id}/connect`, { method: "POST" });
    refresh();
  }

  async function handleDisconnect(id: string) {
    await fetch(`/api/mcp/${id}/disconnect`, { method: "POST" });
    refresh();
  }

  return (
    <div className="h-full overflow-auto rounded-none md:rounded-2xl bg-background p-4 md:p-6 shadow-panel">
      <div className="mb-4 flex items-center justify-between">
        <h1 className="text-xl font-bold">MCP Servers</h1>
        <Button size="sm" onClick={() => setShowForm(!showForm)}>
          {showForm ? "Cancel" : "Add Server"}
        </Button>
      </div>

      {showForm && (
        <AddServerForm
          onAdded={() => {
            setShowForm(false);
            refresh();
          }}
        />
      )}

      {loading ? (
        <div className="flex items-center justify-center py-12 text-muted-foreground">
          Loading servers...
        </div>
      ) : (
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {servers.map((server) => (
          <Card key={server.id}>
            <CardHeader className="pb-2">
              <div className="flex items-center justify-between">
                <CardTitle className="text-base">{server.name}</CardTitle>
                <StatusDot status={server.status} />
              </div>
            </CardHeader>
            <CardContent>
              <p className="mb-2 text-xs text-muted-foreground">
                {server.transport}
                {server.transport === "stdio" && server.command
                  ? `: ${server.command}`
                  : ""}
                {server.transport !== "stdio" && server.url
                  ? `: ${server.url}`
                  : ""}
              </p>
              {server.lastError && (
                <p className="mb-2 text-xs text-destructive">
                  {server.lastError}
                </p>
              )}
              <div className="flex gap-2">
                {server.status === "connected" ? (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => handleDisconnect(server.id)}
                  >
                    Disconnect
                  </Button>
                ) : (
                  <Button
                    size="sm"
                    onClick={() => handleConnect(server.id)}
                  >
                    Connect
                  </Button>
                )}
              </div>
            </CardContent>
          </Card>
        ))}
        {servers.length === 0 && !showForm && (
          <p className="text-sm text-muted-foreground col-span-full">
            No MCP servers configured. Click &quot;Add Server&quot; to get
            started.
          </p>
        )}
      </div>
      )}
    </div>
  );
}

function StatusDot({ status }: { status: string }) {
  return (
    <span
      className={cn(
        "inline-block h-2 w-2 rounded-full",
        status === "connected" && "bg-green-500",
        status === "disconnected" && "bg-gray-400",
        status === "error" && "bg-red-500",
      )}
    />
  );
}

function AddServerForm({ onAdded }: { onAdded: () => void }) {
  const [name, setName] = useState("");
  const [transport, setTransport] = useState<
    "stdio" | "sse" | "streamable-http"
  >("stdio");
  const [command, setCommand] = useState("");
  const [url, setUrl] = useState("");

  async function handleAdd() {
    await fetch("/api/mcp", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name,
        transport,
        ...(transport === "stdio" ? { command, args: [] } : { url }),
      }),
    });
    setName("");
    setCommand("");
    setUrl("");
    onAdded();
  }

  return (
    <Card className="mb-4">
      <CardContent className="pt-4">
        <div className="space-y-3">
          <Input
            placeholder="Server name"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
          <select
            className="w-full rounded-md border bg-background px-3 py-2 text-sm"
            value={transport}
            onChange={(e) =>
              setTransport(e.target.value as typeof transport)
            }
          >
            <option value="stdio">stdio (local process)</option>
            <option value="sse">SSE (remote)</option>
            <option value="streamable-http">Streamable HTTP (remote)</option>
          </select>
          {transport === "stdio" ? (
            <Input
              placeholder="Command (e.g. npx @mcp/server-filesystem)"
              value={command}
              onChange={(e) => setCommand(e.target.value)}
            />
          ) : (
            <Input
              placeholder="URL (e.g. https://mcp.example.com/sse)"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
            />
          )}
          <Button onClick={handleAdd} className="w-full">
            Add Server
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
